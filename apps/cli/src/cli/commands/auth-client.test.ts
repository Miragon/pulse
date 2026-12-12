/**
 * `pulse auth status|logout` on a Camunda 8 cluster through `run()`: status shows the client and
 * its stored token's receipt and expiry without network access and never the token, then fails
 * as the next run would while a failed token request holds (a run that still sends the stored
 * token exits 0); logout removes the token and the hold, so the next run asks at once, and fails
 * as the settings do when they do not resolve; and status names for any other type the sign-ins
 * it shows, as on an engine of the Camunda 7 REST API.
 */

import { describe, expect, it } from "vitest"
import {
  CLIENT_ENV,
  CLIENT_TOKEN_ENDPOINT,
  clientCluster,
  clientFiles,
  refusal,
  tokenReply,
} from "../../../test/support/client-credentials.js"
import {
  CONFIG_PATH,
  execute,
  fakeRuntime,
  type FakeRuntime,
} from "../../../test/support/fake-runtime.js"
import { run } from "../run.js"

const NOW = 1_700_000_000_000

function machine(
  replies: readonly (() => Response)[],
  env: Record<string, string> = CLIENT_ENV,
  files: Record<string, string> = {},
) {
  const world = clientCluster(replies)
  let now = NOW
  const runtime = fakeRuntime({ fetch: world.fetch, env, files, now: () => now })
  return {
    world,
    runtime,
    advance: (ms: number) => {
      now += ms
    },
  }
}

async function cli(runtime: FakeRuntime, args: readonly string[]) {
  runtime.stdout.chunks.length = 0
  runtime.stderr.chunks.length = 0
  return execute(run, [...args, "-o", "json"], runtime)
}

function errorOf(stderr: string): Record<string, unknown> {
  const line = stderr.trim().split("\n").at(-1) ?? ""
  return (JSON.parse(line) as { error: Record<string, unknown> }).error
}

describe("pulse auth status of a cluster's client", () => {
  it("shows the client and its stored token, never the token, sending nothing", async () => {
    const { world, runtime } = machine([tokenReply("tok-secret-1")])
    await cli(runtime, ["ping"])
    const status = await cli(runtime, ["auth", "status"])
    expect(status.code).toBe(0)
    expect(status.stdout).not.toContain("tok-secret-1")
    expect(JSON.parse(status.stdout)).toEqual({
      type: "clientCredentials",
      profile: null,
      tokenEndpoint: CLIENT_TOKEN_ENDPOINT,
      clientId: "pulse-reader",
      audience: "zeebe-api",
      scopes: [],
      receivedAt: "2023-11-14T22:13:20.000Z",
      expiresAt: "2023-11-14T22:18:20.000Z",
      valid: true,
      heldUntil: null,
      tokenCache: clientFiles(runtime)[0],
    })
    expect(world.forms).toHaveLength(1)
  })

  it("shows no token before the first run asked for one", async () => {
    const { runtime } = machine([])
    const status = await cli(runtime, ["auth", "status"])
    expect(status.code).toBe(0)
    expect(JSON.parse(status.stdout)).toMatchObject({ receivedAt: null, valid: false })
  })

  it("shows a held token request, then fails as the next run would", async () => {
    const { world, runtime } = machine([refusal(401, "unauthorized_client")])
    expect((await cli(runtime, ["ping"])).code).toBe(4)
    const status = await cli(runtime, ["auth", "status"])
    expect(status.code).toBe(4)
    expect(JSON.parse(status.stdout)).toMatchObject({ heldUntil: "2023-11-14T22:14:20.000Z" })
    expect(errorOf(status.stderr)).toMatchObject({ code: "UNAUTHORIZED" })
    expect(world.forms).toHaveLength(1)
  })

  it("exits 0 while runs still send the stored token after a rate limit, then fails as they do", async () => {
    const limited = refusal(429, undefined, { "Retry-After": "30" })
    const { world, runtime, advance } = machine([tokenReply("tok-1"), limited])
    await cli(runtime, ["ping"])
    advance(280_000)
    expect((await cli(runtime, ["ping"])).code).toBe(0)
    advance(1_000)
    const status = await cli(runtime, ["auth", "status"])
    expect([status.code, status.stderr]).toEqual([0, ""])
    expect(JSON.parse(status.stdout)).toMatchObject({
      valid: true,
      heldUntil: "2023-11-14T22:18:30.000Z",
    })
    expect((await cli(runtime, ["ping"])).code).toBe(0)
    advance(20_000)
    const expired = await cli(runtime, ["auth", "status"])
    expect(expired.code).toBe(8)
    expect(errorOf(expired.stderr)).toMatchObject({ code: "RETRY_LATER" })
    expect((await cli(runtime, ["ping"])).code).toBe(8)
    expect(world.forms).toHaveLength(2)
  })

  it("shows a lifetime past every date as the latest a date holds", async () => {
    const { runtime } = machine([tokenReply("tok-1", 99_999_999_999_999)])
    await cli(runtime, ["ping"])
    const status = await cli(runtime, ["auth", "status"])
    expect(status.code).toBe(0)
    expect(JSON.parse(status.stdout)).toMatchObject({
      expiresAt: "+275760-09-13T00:00:00.000Z",
      valid: true,
    })
  })

  it("reads a token of a time no date holds as none, and a hold past a day as a day's", async () => {
    const { runtime } = machine([tokenReply("tok-1")])
    await cli(runtime, ["ping"])
    const [file] = clientFiles(runtime)
    const token = { accessToken: "tok-1", receivedAt: 1e300 }
    const held = { since: NOW, until: 1e300, kind: "rate-limited", status: 429 }
    const text = JSON.stringify({ version: 1, token, held })
    runtime.files.set(file!, { data: new TextEncoder().encode(text), mode: 0o600 })
    const status = await cli(runtime, ["auth", "status"])
    expect(status.code).toBe(8)
    expect(JSON.parse(status.stdout)).toMatchObject({
      receivedAt: null,
      valid: false,
      heldUntil: "2023-11-15T22:13:20.000Z",
    })
  })

  it("names the sign-ins it shows for a configuration of another type, as on Camunda 7", async () => {
    const { runtime } = machine([], { PULSE_CLI_FLAVOR: "camunda8" })
    const status = await cli(runtime, ["auth", "status"])
    expect(status.code).toBe(3)
    const engine = await cli(machine([], {}).runtime, ["auth", "status"])
    expect(errorOf(status.stderr)).toEqual(errorOf(engine.stderr))
    expect(errorOf(status.stderr)).toMatchObject({
      code: "CONFIG",
      message:
        "pulse auth status needs OAuth, client credentials or a bearer token, but the configuration uses none",
    })
    expect(errorOf(status.stderr).hint).toContain(
      "For client credentials: `pulse config set <profile> --auth clientCredentials --oauth-token-endpoint <url> --oauth-client-id <id> --oauth-client-secret-env <VAR>`.",
    )
  })
})

describe("pulse auth logout of a cluster's client", () => {
  it("removes the stored token and the hold, so the next run asks at once", async () => {
    const { world, runtime } = machine([refusal(401, "invalid_client"), tokenReply("tok-1")])
    expect((await cli(runtime, ["ping"])).code).toBe(4)
    expect((await cli(runtime, ["ping"])).code).toBe(4)
    expect(world.forms).toHaveLength(1)
    const [file] = clientFiles(runtime)
    const logout = await cli(runtime, ["auth", "logout"])
    expect(logout.code).toBe(0)
    expect(JSON.parse(logout.stdout)).toEqual({
      profile: null,
      tokenCache: file,
      removed: true,
      revoked: null,
    })
    expect(clientFiles(runtime)).toEqual([])
    expect((await cli(runtime, ["ping"])).code).toBe(0)
    expect(world.forms).toHaveLength(2)
  })

  it("fails as the settings do while the client's secret is unset, its file named by the secret", async () => {
    const auth = {
      type: "clientCredentials",
      tokenEndpoint: CLIENT_TOKEN_ENDPOINT,
      clientId: "pulse-reader",
      clientSecretEnv: "C8_SECRET",
    }
    const profiles = { c8: { url: "https://c8.example.com/v2", flavor: "camunda8", auth } }
    const files = { [CONFIG_PATH]: JSON.stringify({ profiles }) }
    const { runtime } = machine([], {}, files)
    const status = await cli(runtime, ["auth", "status", "--profile", "c8"])
    const logout = await cli(runtime, ["auth", "logout", "--profile", "c8"])
    expect([logout.code, logout.stdout]).toEqual([3, ""])
    expect(errorOf(logout.stderr)).toEqual(errorOf(status.stderr))
    expect(errorOf(logout.stderr)).toMatchObject({ code: "CONFIG" })
  })

  it("says so when there was nothing to remove", async () => {
    const { runtime } = machine([])
    const logout = await cli(runtime, ["auth", "logout"])
    expect(JSON.parse(logout.stdout)).toMatchObject({ removed: false, revoked: null })
  })
})
