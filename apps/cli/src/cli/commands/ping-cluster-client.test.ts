/**
 * `pulse ping` on a Camunda 8 cluster with client credentials through `run()`: the token request
 * in the form (client_secret_post) and the read with its token, from the variables or a profile;
 * one token request for runs that start together; `--dry-run` shows the token request with the
 * secret masked, or the stored token a held run still sends, `--verbose` traces it without the
 * secret also with `--show-secrets`; a token over plain http beyond loopback warns; and what the
 * grant cannot take fails before any request.
 */

import { describe, expect, it } from "vitest"
import {
  CLIENT_ENV,
  CLIENT_TOKEN_ENDPOINT,
  clientCluster,
  refusal,
  tokenReply,
} from "../../../test/support/client-credentials.js"
import { CONFIG_PATH, execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import { run } from "../run.js"

const SECRET = "reader-secret"
const NOW = 1_700_000_000_000

async function ping(
  args: readonly string[],
  env: Record<string, string> = CLIENT_ENV,
  files: Record<string, string> = {},
) {
  const world = clientCluster([tokenReply("tok-1"), tokenReply("tok-2")])
  const runtime = fakeRuntime({ fetch: world.fetch, env, files })
  const outcome = await execute(run, ["ping", ...args], runtime)
  return { ...outcome, ...world }
}

function errorOf(stderr: string): Record<string, unknown> {
  const line = stderr.trim().split("\n").at(-1) ?? ""
  return (JSON.parse(line) as { error: Record<string, unknown> }).error
}

describe("pulse ping on a cluster with client credentials", () => {
  it("asks the token endpoint with the secret in the form and reads the cluster with the token", async () => {
    const result = await ping(["-o", "json"])
    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(JSON.parse(result.stdout)).toMatchObject({ reachable: true, auth: "clientCredentials" })
    expect(result.forms.map((form) => Object.fromEntries(form))).toEqual([
      {
        grant_type: "client_credentials",
        audience: "zeebe-api",
        client_id: "pulse-reader",
        client_secret: SECRET,
      },
    ])
    expect(result.requests).toEqual([
      { method: "GET", target: "/v2/topology", authorization: "Bearer tok-1" },
    ])
  })

  it("signs in with a camunda8 profile's client and the variable that holds its secret", async () => {
    const auth = {
      type: "clientCredentials",
      tokenEndpoint: CLIENT_TOKEN_ENDPOINT,
      clientId: "pulse-reader",
      clientSecretEnv: "C8_SECRET",
      scopes: ["camunda-api"],
    }
    const profiles = { c8: { url: "http://localhost:8080/v2", flavor: "camunda8", auth } }
    const files = { [CONFIG_PATH]: JSON.stringify({ profiles }) }
    const result = await ping(["--profile", "c8"], { C8_SECRET: SECRET }, files)
    expect(result.code).toBe(0)
    expect(Object.fromEntries(result.forms[0]!)).toMatchObject({
      scope: "camunda-api",
      client_secret: SECRET,
    })
  })

  it("asks for one token when runs start together, and later runs take it", async () => {
    const world = clientCluster([tokenReply("tok-1"), tokenReply("tok-2")])
    const runtime = fakeRuntime({ fetch: world.fetch, env: CLIENT_ENV })
    const runs = await Promise.all(Array.from({ length: 6 }, () => execute(run, ["ping"], runtime)))
    expect(runs.map((outcome) => outcome.code)).toEqual(Array(6).fill(0))
    expect(await execute(run, ["ping"], runtime)).toMatchObject({ code: 0 })
    expect(world.forms).toHaveLength(1)
    expect(new Set(world.requests.map((request) => request.authorization))).toEqual(
      new Set(["Bearer tok-1"]),
    )
  })

  it("shows the token request in --dry-run, the secret masked, and sends nothing", async () => {
    const result = await ping(["--dry-run", "--show-secrets"])
    expect(result.code).toBe(0)
    expect(result.stderr).toBe(
      `Note: pulse first asks for a token: POST ${CLIENT_TOKEN_ENDPOINT} with the form grant_type=client_credentials&audience=zeebe-api&client_id=pulse-reader&client_secret=***.\n`,
    )
    expect(result.stdout).not.toContain(SECRET)
    expect([result.forms, result.requests]).toEqual([[], []])
  })

  it("shows a stored token in --dry-run as masked, without a token request", async () => {
    const world = clientCluster([tokenReply("tok-1")])
    const runtime = fakeRuntime({ fetch: world.fetch, env: CLIENT_ENV })
    await execute(run, ["ping"], runtime)
    runtime.stdout.chunks.length = 0
    const preview = await execute(run, ["ping", "--dry-run", "-o", "json"], runtime)
    expect(preview.stderr).toBe("")
    expect(JSON.parse(preview.stdout)).toMatchObject({
      headers: { Authorization: "Bearer ***" },
    })
    expect(world.forms).toHaveLength(1)
  })

  it("says in --dry-run that a held token request would fail, and asks nothing", async () => {
    const world = clientCluster([refusal(401, "invalid_client")])
    const runtime = fakeRuntime({ fetch: world.fetch, env: CLIENT_ENV, now: () => NOW })
    expect((await execute(run, ["ping"], runtime)).code).toBe(4)
    runtime.stderr.chunks.length = 0
    const preview = await execute(run, ["ping", "--dry-run"], runtime)
    expect(preview.code).toBe(0)
    expect(preview.stderr).toMatch(
      /^Note: The token endpoint refused client pulse-reader \(invalid_client: invalid_client said\), held since 2023-11-14T22:13:20\.000Z: nothing was sent; the request would fail with UNAUTHORIZED\. Check the client id/,
    )
    expect(world.forms).toHaveLength(1)
  })

  it("shows in --dry-run the stored token a run still sends while a rate limit holds", async () => {
    const limited = refusal(429, undefined, { "Retry-After": "30" })
    const world = clientCluster([tokenReply("tok-1"), limited])
    let now = NOW
    const runtime = fakeRuntime({ fetch: world.fetch, env: CLIENT_ENV, now: () => now })
    await execute(run, ["ping"], runtime)
    now += 280_000
    expect((await execute(run, ["ping"], runtime)).code).toBe(0)
    now += 1_000
    runtime.stdout.chunks.length = 0
    runtime.stderr.chunks.length = 0
    const preview = await execute(run, ["ping", "--dry-run", "-o", "json"], runtime)
    expect(preview.code).toBe(0)
    expect(JSON.parse(preview.stdout)).toMatchObject({
      headers: { Authorization: "Bearer ***" },
    })
    expect(preview.stderr).toBe(
      "Note: The authorization server limits the requests: HTTP 429 Too Many Requests, held since 2023-11-14T22:18:00.000Z: nothing was sent; the request goes out with the stored token, valid until 2023-11-14T22:18:20.000Z.\n",
    )
    expect(world.forms).toHaveLength(2)
  })

  it("traces the token request with --verbose, the secret never shown, also with --show-secrets", async () => {
    const result = await ping(["--verbose", "--show-secrets"])
    expect(result.code).toBe(0)
    expect(result.stderr).toContain(`POST ${CLIENT_TOKEN_ENDPOINT}`)
    expect(result.stderr).not.toContain(SECRET)
  })

  it("warns of the client's token over plain http beyond loopback, as on Camunda 7", async () => {
    const env = { ...CLIENT_ENV, PULSE_CLI_URL: "http://camunda.example.com/v2" }
    const result = await ping([], env)
    expect(result.code).toBe(0)
    expect(result.stderr).toBe(
      "Warning: pulse sends the client's access token over plain http to camunda.example.com; anyone on the network path can read and reuse it. Use https:// for the engine URL (RFC 6750 §5.3).\n",
    )
  })
})

describe("client credentials that cannot sign in", () => {
  it.each([
    [
      { PULSE_CLI_OAUTH_TOKEN_ENDPOINT: "http://login.example.com/oauth/token" },
      'The OAuth token endpoint (from PULSE_CLI_OAUTH_TOKEN_ENDPOINT) must use https:// (http:// only for localhost, 127.0.0.1 or [::1]), got "http://login.example.com/oauth/token"',
    ],
    [
      { PULSE_CLI_OAUTH_ISSUER: "https://login.example.com" },
      "Client credentials take no PULSE_CLI_OAUTH_ISSUER, which a person's login reads (client credentials are selected by PULSE_CLI_AUTH=clientCredentials)",
    ],
    [
      { PULSE_CLI_OAUTH_CLIENT_SECRET: "" },
      "Client credentials are selected but the client secret is missing",
    ],
  ])("fail with CONFIG before any request: %j", async (overrides, message) => {
    const result = await ping([], { ...CLIENT_ENV, ...overrides })
    expect(result.code).toBe(3)
    expect(errorOf(result.stderr)).toMatchObject({ code: "CONFIG", message })
    expect([result.forms, result.requests]).toEqual([[], []])
  })

  it("is refused on an engine of the Camunda 7 REST API", async () => {
    const result = await ping([], { ...CLIENT_ENV, PULSE_CLI_FLAVOR: "camunda7" })
    expect(result.code).toBe(3)
    expect(errorOf(result.stderr)).toMatchObject({
      message:
        "An engine of the Camunda 7 REST API takes no clientCredentials sign-in (from PULSE_CLI_AUTH)",
      hint: "On such an engine the CLI signs in with none, basic, oauth, bearer: choose one with --auth or PULSE_CLI_AUTH, or another profile.",
    })
  })
})
