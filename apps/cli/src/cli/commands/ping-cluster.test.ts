/**
 * `pulse ping` on a Camunda 8 cluster through `run()`: GET /v2/topology behind c8-core's version
 * floor, printed as Camunda 7's ping prints where it has a meaning (url, version, latency, the
 * sign-in), its preview, and the failures of a cluster: below 8.9, a root without /v2, and what a
 * cluster cannot take (a process engine, an OAuth login) before anything is sent.
 */

import { describe, expect, it } from "vitest"
import { belowTheFloor, outsideV2 } from "../../../test/support/error-cases-c8.js"
import { CLUSTER_URL, fakeCluster } from "../../../test/support/fake-cluster.js"
import { CONFIG_PATH, execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import type { EngineAnswer } from "../../../test/support/c8-loopback.js"
import { run } from "../run.js"

const C8 = ["--flavor", "camunda8"]

async function ping(
  args: readonly string[],
  options: {
    answer?: EngineAnswer
    env?: Record<string, string>
    files?: Record<string, string>
  } = {},
) {
  const cluster = fakeCluster(options.answer)
  let clock = 0
  const runtime = fakeRuntime({
    fetch: cluster.fetch,
    now: () => (clock += 5),
    env: options.env ?? {},
    files: options.files ?? {},
  })
  const outcome = await execute(run, ["ping", ...args], runtime)
  const error =
    outcome.stderr === "" ? undefined : (JSON.parse(outcome.stderr) as { error: object })
  return { ...outcome, error: error?.error, requests: cluster.requests }
}

describe("pulse ping on a cluster", () => {
  it("reads the topology at the default root and prints url, version, latency and auth", async () => {
    const result = await ping(C8)
    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(JSON.parse(result.stdout)).toEqual({
      url: CLUSTER_URL,
      reachable: true,
      version: "8.9.28",
      latencyMs: 10,
      auth: "none",
    })
    expect(result.requests).toEqual([{ method: "GET", target: "/v2/topology" }])
  })

  it("signs in with a camunda8 profile's Basic auth and names its user", async () => {
    const profiles = {
      c8: { url: "https://cluster.example.com/v2", flavor: "camunda8", auth: { username: "demo" } },
    }
    const result = await ping(["--profile", "c8"], {
      env: { PULSE_CLI_PASSWORD: "demo-secret" },
      files: { [CONFIG_PATH]: JSON.stringify({ profiles }) },
    })
    expect(result.code, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ auth: "basic", user: "demo" })
    expect(result.requests[0]?.authorization).toBe("Basic ZGVtbzpkZW1vLXNlY3JldA==")
  })

  it("sends a bearer token from elsewhere and the extra headers", async () => {
    const result = await ping([...C8, "-H", "X-Tenant: acme"], {
      env: { PULSE_CLI_AUTH: "bearer", PULSE_CLI_TOKEN: "tok-c8" },
    })
    expect(result.code, result.stderr).toBe(0)
    expect(result.requests[0]?.authorization).toBe("Bearer tok-c8")
  })

  it("previews the topology read with --dry-run and sends nothing", async () => {
    const result = await ping([...C8, "--dry-run"])
    expect(result.code).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({
      method: "GET",
      url: `${CLUSTER_URL}/topology`,
    })
    expect(result.requests).toEqual([])
  })

  it("fails as CONFIG on a cluster below 8.9", async () => {
    const result = await ping(C8, { answer: belowTheFloor })
    expect(result.code).toBe(3)
    expect(result.error).toMatchObject({
      code: "CONFIG",
      message: "Pulse reads Camunda 8.9 or newer. This cluster runs 8.8.12.",
    })
  })

  it("fails as NOT_FOUND with the /v2 hint at a root without it", async () => {
    const cluster = fakeCluster(outsideV2)
    const runtime = fakeRuntime({ fetch: cluster.fetch })
    const result = await execute(run, ["ping", ...C8, "--url", "http://localhost:8080"], runtime)
    expect(result.code).toBe(5)
    expect(JSON.parse(result.stderr)).toMatchObject({
      error: {
        code: "NOT_FOUND",
        message: "HTTP 404 Not Found: No message available",
        hint: "The profile's url must be the REST root of the cluster and end in /v2.",
      },
    })
  })

  it("refuses a process engine before sending anything", async () => {
    const result = await ping([...C8, "--engine", "other"])
    expect(result.code).toBe(3)
    expect(result.error).toMatchObject({
      code: "CONFIG",
      message: 'A Camunda 8 cluster has no process engine "other" (from --engine)',
      hint: "A cluster names no process engine: remove --engine, PULSE_CLI_ENGINE or the profile's engine.",
    })
    expect(result.requests).toEqual([])
  })

  it("refuses an OAuth login from the environment as CONFIG", async () => {
    const result = await ping(C8, {
      env: {
        PULSE_CLI_AUTH: "oauth",
        PULSE_CLI_OAUTH_ISSUER: "https://login.example.com",
        PULSE_CLI_OAUTH_CLIENT_ID: "pulse",
      },
    })
    expect(result.code).toBe(3)
    expect(result.error).toMatchObject({
      code: "CONFIG",
      message: "A Camunda 8 cluster takes no oauth sign-in (from PULSE_CLI_AUTH)",
      hint: "On a cluster the CLI signs in with none, basic, bearer, clientCredentials: choose one with --auth or PULSE_CLI_AUTH, or another profile.",
    })
    expect(result.requests).toEqual([])
  })
})
