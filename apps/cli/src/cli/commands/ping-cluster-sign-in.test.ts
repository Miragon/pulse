/**
 * What `pulse ping` on a Camunda 8 cluster says of a sign-in the cluster does not take: an OAuth
 * login is refused before its settings are read, so no message sends the run to an OAuth setup
 * the cluster then refuses; a login's variables beside no auth type are named as settings a
 * cluster does not take, those of client credentials with the type that selects them; and
 * `default`, the engine every run reads without one, passes.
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

describe("a sign-in a cluster does not take", () => {
  it("refuses --auth oauth before it looks for the OAuth settings", async () => {
    const result = await ping(["--auth", "oauth"], {})
    expect(result.code).toBe(3)
    expect(result.error).toEqual({
      code: "CONFIG",
      message: "A Camunda 8 cluster takes no oauth sign-in (from --auth)",
      hint: "On a cluster the CLI signs in with none, basic, bearer, clientCredentials: choose one with --auth or PULSE_CLI_AUTH, or another profile.",
      exitCode: 3,
    })
    expect(result.requests).toEqual([])
  })

  it("names a login's variable as a setting a cluster does not take, never as a fix", async () => {
    const env = { PULSE_CLI_OAUTH_ISSUER: "https://idp.example.com" }
    const result = await ping([], env, unauthorizedWithoutLogin)
    expect(result.code).toBe(4)
    expect(result.error?.hint).toBe(
      "The cluster requires authentication and pulse sent no credentials: OAuth settings are set (from PULSE_CLI_OAUTH_ISSUER), but a Camunda 8 cluster takes no OAuth login. Sign in with Basic auth (--auth basic --auth-user <name> with the password piped into --auth-password-stdin, or PULSE_CLI_USERNAME and PULSE_CLI_PASSWORD), with a token of the cluster's identity provider (--auth bearer with PULSE_CLI_TOKEN, PULSE_CLI_TOKEN_COMMAND or --auth-token-stdin), or with the client credentials of an API client (--auth clientCredentials with PULSE_CLI_OAUTH_TOKEN_ENDPOINT, PULSE_CLI_OAUTH_CLIENT_ID and PULSE_CLI_OAUTH_CLIENT_SECRET).",
    )
  })

  it("names the type that selects client credentials for their variables", async () => {
    const env = { PULSE_CLI_OAUTH_CLIENT_ID: "pulse-reader" }
    const result = await ping([], env, unauthorizedWithoutLogin)
    expect(result.error?.hint).toContain(
      "OAuth settings are set (from PULSE_CLI_OAUTH_CLIENT_ID), but no auth type selects client credentials; set PULSE_CLI_AUTH=clientCredentials or --auth clientCredentials.",
    )
  })

  it("keeps the hint of an engine of the Camunda 7 REST API, which takes an OAuth login", async () => {
    const env = { PULSE_CLI_FLAVOR: "camunda7", PULSE_CLI_OAUTH_ISSUER: "https://idp.example.com" }
    const result = await ping([], env, () => ({ status: 401, raw: "" }))
    expect(result.code).toBe(4)
    expect(result.error?.hint).toContain(
      "OAuth settings are set (from PULSE_CLI_OAUTH_ISSUER), but no auth type selects OAuth; set PULSE_CLI_AUTH=oauth or --auth oauth.",
    )
  })

  it("reads the cluster with the engine default, which every run reads without one", async () => {
    const byFlag = await ping(["--engine", "default"], {})
    const byEnv = await ping([], { PULSE_CLI_ENGINE: "default" })
    expect([byFlag.code, byEnv.code]).toEqual([0, 0])
    expect(byFlag.requests).toEqual([{ method: "GET", target: "/v2/topology" }])
  })
})
