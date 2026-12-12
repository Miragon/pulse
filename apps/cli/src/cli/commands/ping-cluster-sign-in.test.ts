/**
 * What `pulse ping` on a Camunda 8 cluster says of a sign-in it was not given in full, as on an
 * engine of the Camunda 7 REST API: an OAuth login without its settings names what it misses
 * before anything is sent; a login's variables beside no auth type are named with the type that
 * selects them, those of client credentials with both types they may belong to; and `default`,
 * the engine every run reads without one, passes.
 */

import { describe, expect, it } from "vitest"
import { unauthorizedWithoutLogin } from "../../../test/support/error-cases-c8.js"
import { fakeCluster } from "../../../test/support/fake-cluster.js"
import { execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import type { EngineAnswer } from "../../../test/support/c8-loopback.js"
import { run } from "../run.js"

interface CliError {
  readonly code: string
  readonly message: string
  readonly hint?: string
}

async function ping(args: readonly string[], env: Record<string, string>, answer?: EngineAnswer) {
  const cluster = fakeCluster(answer)
  const runtime = fakeRuntime({
    fetch: cluster.fetch,
    env: { PULSE_CLI_FLAVOR: "camunda8", ...env },
  })
  const outcome = await execute(run, ["ping", ...args], runtime)
  const error =
    outcome.stderr === "" ? undefined : (JSON.parse(outcome.stderr) as { error: CliError }).error
  return { code: outcome.code, error, requests: cluster.requests }
}

describe("a sign-in a cluster was not given in full", () => {
  it("names the OAuth settings --auth oauth misses before anything is sent", async () => {
    const result = await ping(["--auth", "oauth"], {})
    expect(result.code).toBe(3)
    expect(result.error).toMatchObject({
      code: "CONFIG",
      message: "OAuth is selected but the issuer and the client id are missing",
    })
    expect(result.requests).toEqual([])
  })

  it("names a login's variable with the type that selects it", async () => {
    const env = { PULSE_CLI_OAUTH_ISSUER: "https://idp.example.com" }
    const result = await ping([], env, unauthorizedWithoutLogin)
    expect(result.code).toBe(4)
    expect(result.error?.hint).toBe(
      "The cluster requires authentication and pulse sent no credentials: OAuth settings are set (from PULSE_CLI_OAUTH_ISSUER), but no auth type selects OAuth; set PULSE_CLI_AUTH=oauth or --auth oauth. Sign in with Basic auth (--auth basic --auth-user <name> with the password piped into --auth-password-stdin, or PULSE_CLI_USERNAME and PULSE_CLI_PASSWORD), with a person's login (PULSE_CLI_AUTH=oauth with PULSE_CLI_OAUTH_ISSUER and PULSE_CLI_OAUTH_CLIENT_ID, after `pulse auth login` in a terminal), with a token of the cluster's identity provider (--auth bearer with PULSE_CLI_TOKEN, PULSE_CLI_TOKEN_COMMAND or --auth-token-stdin), or with the client credentials of an API client (--auth clientCredentials with PULSE_CLI_OAUTH_TOKEN_ENDPOINT, PULSE_CLI_OAUTH_CLIENT_ID and PULSE_CLI_OAUTH_CLIENT_SECRET).",
    )
  })

  it("names both types a client's variable may belong to, as on an engine of the Camunda 7 REST API", async () => {
    const env = { PULSE_CLI_OAUTH_CLIENT_ID: "pulse-reader" }
    const said =
      "OAuth settings are set (from PULSE_CLI_OAUTH_CLIENT_ID), but no auth type selects OAuth or client credentials; set PULSE_CLI_AUTH=oauth or PULSE_CLI_AUTH=clientCredentials, or --auth with one of them."
    const cluster = await ping([], env, unauthorizedWithoutLogin)
    expect(cluster.error?.hint).toContain(said)
    const engine = await ping([], { ...env, PULSE_CLI_FLAVOR: "camunda7" }, () => ({
      status: 401,
      raw: "",
    }))
    expect(engine.code).toBe(4)
    expect(engine.error?.hint).toContain(said)
  })

  it("reads the cluster with the engine default, which every run reads without one", async () => {
    const byFlag = await ping(["--engine", "default"], {})
    const byEnv = await ping([], { PULSE_CLI_ENGINE: "default" })
    expect([byFlag.code, byEnv.code]).toEqual([0, 0])
    expect(byFlag.requests).toEqual([{ method: "GET", target: "/v2/topology" }])
  })
})
