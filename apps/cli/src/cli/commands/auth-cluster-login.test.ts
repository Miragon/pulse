/**
 * A person's login on a Camunda 8 cluster through `run()`, as on an engine of the Camunda 7 REST
 * API: `pulse auth login` with a camunda8 profile on the fake identity provider, then `pulse ping`
 * and `pulse status` send its token to the in-process cluster, `auth status` shows it without
 * network access and `auth logout` revokes and removes it; the variables log in the same way, a
 * login a cluster's profile shares names the cluster's default root, and a cluster's refusal of
 * the token names what the cluster must accept, or the user's missing authorization.
 */

import { describe, expect, it } from "vitest"
import {
  CLUSTER_LOGIN,
  clusterFile,
  clusterLogin,
  errorOf,
  sentAuthorizations,
} from "../../../test/support/cluster-login.js"
import { run } from "../run.js"
import { ISSUER } from "../../../test/support/fake-idp.js"
import { CONFIG_PATH } from "../../../test/support/fake-runtime.js"
import { loginFile, loginKey } from "../../../test/support/oauth.js"

const TOKEN_FILE = loginFile(loginKey({ audience: "orchestration-api" }))

describe("pulse auth login on a cluster", () => {
  it("logs a person in, whose token ping and status then send to the cluster", async () => {
    const { idp, cluster, cli } = clusterLogin(run)
    const login = await cli(["auth", "login"])
    expect(login.code, login.stderr).toBe(0)
    expect(JSON.parse(login.stdout)).toMatchObject({
      profile: "cluster",
      issuer: ISSUER,
      user: "alice",
      tokenCache: TOKEN_FILE,
    })
    expect(login.stderr).toContain('Logged in as alice (profile "cluster").')
    const ping = await cli(["ping", "-o", "json"])
    expect(ping.code, ping.stderr).toBe(0)
    expect(JSON.parse(ping.stdout)).toMatchObject({ reachable: true, auth: "oauth" })
    const status = await cli(["status", "-o", "json"])
    expect(status.code, status.stderr).toBe(0)
    expect(cluster.requests.length).toBeGreaterThan(1)
    expect(idp.accessTokens).toHaveLength(1)
    expect(new Set(sentAuthorizations(cluster))).toEqual(new Set([`Bearer ${idp.accessTokens[0]}`]))
  })

  it("logs in with the variables of a run without a profile", async () => {
    const env = {
      PULSE_CLI_FLAVOR: "camunda8",
      PULSE_CLI_AUTH: "oauth",
      PULSE_CLI_OAUTH_ISSUER: ISSUER,
      PULSE_CLI_OAUTH_CLIENT_ID: "pulse-cli",
    }
    const { idp, cluster, cli } = clusterLogin(run, { env, files: {} })
    expect((await cli(["auth", "login"])).code).toBe(0)
    expect((await cli(["ping"])).code).toBe(0)
    expect(sentAuthorizations(cluster)).toEqual([`Bearer ${idp.accessTokens[0]}`])
  })

  it("names the cluster's default root for a profile that shares the login", async () => {
    const engine = { url: "https://engine.example.com/engine-rest", auth: CLUSTER_LOGIN }
    const files = { [CONFIG_PATH]: clusterFile({ engine }) }
    const { cli } = clusterLogin(run, { files })
    const login = await cli(["auth", "login", "--profile", "engine"])
    expect(login.code, login.stderr).toBe(0)
    expect(login.stderr).toContain(
      "The login also serves another profile with the same issuer, client, audience and scopes:\n  cluster  http://localhost:8080/v2\n",
    )
    expect(JSON.parse(login.stdout)).toMatchObject({ profiles: ["cluster", "engine"] })
  })
})

describe("pulse auth status and logout on a cluster", () => {
  it("shows the cluster's login without network access, then revokes and removes it", async () => {
    const { idp, cluster, cli } = clusterLogin(run)
    await cli(["auth", "login"])
    const status = await cli(["auth", "status", "-o", "json"])
    expect(status.code, status.stderr).toBe(0)
    expect(JSON.parse(status.stdout)).toMatchObject({
      profile: "cluster",
      user: "alice",
      accessTokenValid: true,
      tokenCache: TOKEN_FILE,
    })
    expect(cluster.requests).toEqual([])
    const logout = await cli(["auth", "logout", "-o", "json"])
    expect(logout.code, logout.stderr).toBe(0)
    expect(JSON.parse(logout.stdout)).toMatchObject({ removed: true, revoked: true })
    expect(idp.revoked).toEqual(idp.refreshTokens)
    const ping = await cli(["ping"])
    expect(ping.code).toBe(4)
    expect(errorOf(ping.stderr)).toMatchObject({ code: "LOGIN_REQUIRED" })
    expect(cluster.requests).toEqual([])
  })
})

describe("a cluster that refuses the login's token", () => {
  it("names the issuer and the audience the cluster must accept on a 401", async () => {
    const { cli } = clusterLogin(run, { answer: () => ({ status: 401, raw: "" }) })
    await cli(["auth", "login"])
    const ping = await cli(["ping"])
    expect(ping.code).toBe(4)
    expect(errorOf(ping.stderr).hint).toBe(
      `The cluster rejected the OAuth access token of alice (profile "cluster"). The authorization server issued it, but it is not accepted here: the cluster must accept the tokens of exactly the issuer pulse logged in with (auth.issuer: ${ISSUER}; localhost and 127.0.0.1 are different issuers) for one of its audiences (an audience mapper of the client, or auth.audience where the identity provider takes it), and its clock must agree; \`pulse auth status --profile cluster\` shows scopes and expiry. If the login was revoked, run \`pulse auth login --profile cluster\` in a terminal.`,
    )
  })

  it("names the user's missing authorization on a 403", async () => {
    const { cli } = clusterLogin(run, { answer: () => ({ status: 403, raw: "" }) })
    await cli(["auth", "login"])
    const ping = await cli(["ping"])
    expect(ping.code).toBe(4)
    expect(errorOf(ping.stderr)).toMatchObject({
      code: "FORBIDDEN",
      hint: "The cluster refused this read to the login of alice (profile \"cluster\"): grant the user the read of the cluster's resources, and check that the cluster takes the token as the user's, not the client's. `pulse guide auth` says how.",
    })
  })
})
