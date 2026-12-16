/**
 * A person on a cluster with OIDC (camunda8.it.test.ts): `pulse auth login` signs alice in with the
 * authorization code and PKCE, the test playing the browser over HTTP (support/keycloak.ts). Her
 * profile names Keycloak's endpoints at the mapped port and no issuer (suite.ts), so the CLI
 * discovers nothing and holds the callback's `iss`, Keycloak's frontend, to nothing; the browser
 * step posts the login form, which names that frontend too, to the mapped port. The login comes
 * first, so the reads run as her too (reads.ts), and her session after them: the cluster takes her
 * token as the user alice, not as a client; a login past its expiry renews by its refresh token;
 * `pulse auth logout` removes it, which no endpoint revokes, and a run then needs a new one.
 */

import { existsSync } from "node:fs"
import { expect, it } from "vitest"
import { expectError, expectSuccess } from "../support/expect.js"
import { claimsOf } from "../support/jwt.js"
import { keycloakLogin, refreshRequest } from "../support/keycloak.js"
import { startLogin } from "../support/login.js"
import { loginCacheFile, loginKeyOf, readCache, writeCache } from "../support/token-cache.js"
import { SENT_REQUEST, traceOf } from "../support/trace.js"
import type { LoginOutput, LogoutOutput } from "../support/types.js"
import { type C8Person, clientToken } from "./cluster.js"
import { type ClusterSuite, PERSON_PROFILE, personAuthOf, personOf } from "./suite.js"

const PERSON = ["--profile", PERSON_PROFILE]

/** The cache file of the person's login: the suite's config file and the profile's stored auth. */
function cacheFileOf(suite: ClusterSuite): string {
  const key = loginKeyOf(suite.configFile, personAuthOf(personOf(suite.cluster)))
  return loginCacheFile(suite.workdir, key)
}

/** The realm of the mapped Keycloak, as `refreshRequest` names a realm by its issuer. */
function realmOf(person: C8Person): string {
  return person.tokenEndpoint.replace(/\/protocol\/openid-connect\/token$/, "")
}

/** What `/v2/authentication/me` of the cluster answers for `token`. */
async function whoAmI(
  suite: ClusterSuite,
  token: string,
): Promise<Readonly<Record<string, unknown>>> {
  const answer = await fetch(`${suite.cluster.url}/authentication/me`, {
    headers: { authorization: `Bearer ${token}` },
  })
  expect(answer.status).toBe(200)
  return (await answer.json()) as Readonly<Record<string, unknown>>
}

/** Registers the person's `pulse auth login` through Keycloak's login page. */
export function registerPersonLogin(suite: () => ClusterSuite): void {
  it("pulse auth login signs alice in through Keycloak's login page, with no issuer to discover", async () => {
    const { start, ledger } = suite()
    const person = personOf(suite().cluster)
    const login = startLogin(start, ["auth", "login", ...PERSON, "--no-browser"])
    const url = await login.authorizationUrl()
    expect(`${new URL(url).origin}${new URL(url).pathname}`).toBe(person.authorizationEndpoint)
    const browser = await keycloakLogin(url, person, { frontend: person.frontend })
    ledger.add(browser.callback.get("code"))
    const result = await login.result()
    await ledger.expectHidden(result)
    expectSuccess(result)
    expect(browser.callback.get("iss")).toBe(`${person.frontend}/realms/pulse`)
    expect(browser.answer.status, result.diagnostics).toBe(200)
    expect(result.stderr).toContain(
      `Logging in to ${new URL(url).origin} as client ${person.clientId} (profile "${PERSON_PROFILE}").`,
    )
    expect(result.stderr).toContain(`Logged in as alice (profile "${PERSON_PROFILE}").`)
    expect(result.json<LoginOutput>()).toMatchObject({
      profile: PERSON_PROFILE,
      profiles: [PERSON_PROFILE],
      issuer: null,
      clientId: person.clientId,
      user: person.username,
      canRefresh: true,
      refreshedAt: null,
      tokenCache: cacheFileOf(suite()),
    })
  })
}

/** Registers what alice's session does on the cluster, then its end. */
export function registerPersonSession(suite: () => ClusterSuite): void {
  it("the cluster takes the login's token as the user alice, a client's as no user", async () => {
    const { cluster } = suite()
    const { accessToken } = await readCache(cacheFileOf(suite()))
    const claims = claimsOf(accessToken)
    expect(claims).toMatchObject({
      azp: personOf(suite().cluster).clientId,
      preferred_username: "alice",
    })
    expect(claims).not.toHaveProperty("client_id")
    expect(await whoAmI(suite(), accessToken)).toMatchObject({ username: "alice" })
    if (cluster.reader.type !== "clientCredentials") throw new Error("the reader is no client")
    const client = await clientToken(cluster.reader)
    expect(claimsOf(client)).toMatchObject({ client_id: cluster.reader.clientId })
    expect((await whoAmI(suite(), client)).username ?? null).toBeNull()
  })

  it("renews a login past its expiry by its refresh token and reads on as alice", async () => {
    const { cli, cluster } = suite()
    const file = cacheFileOf(suite())
    const expired = await writeCache(file, { expiresAt: Date.now() - 1_000 })
    const ping = await cli(["ping", ...PERSON, "--verbose"])
    expect(expectSuccess(ping).json()).toMatchObject({
      reachable: true,
      auth: "oauth",
      user: "alice",
    })
    const names = { token: personOf(suite().cluster).tokenEndpoint, cluster: cluster.url }
    expect(traceOf(ping.stderr, names)).toEqual([
      "> POST <token>",
      "< 200",
      "> GET <cluster>/topology",
      "< 200",
    ])
    const renewed = await readCache(file)
    expect(renewed.refreshedAt).toEqual(expect.any(Number))
    expect(renewed.accessToken).not.toBe(expired.accessToken)
    expect(renewed.expiresAt).toBeGreaterThan(Date.now())
    expect(claimsOf(renewed.accessToken)).toMatchObject({ preferred_username: "alice" })
  })

  it("pulse auth logout removes the login, which nothing revokes, and a run then needs a new one", async () => {
    const { cli } = suite()
    const person = personOf(suite().cluster)
    const file = cacheFileOf(suite())
    const { refreshToken } = await readCache(file)
    const logout = await cli(["auth", "logout", ...PERSON])
    expect(expectSuccess(logout).json<LogoutOutput>()).toEqual({
      profile: PERSON_PROFILE,
      profiles: [PERSON_PROFILE],
      tokenCache: file,
      removed: true,
      revoked: null,
    })
    expect(logout.stderr).toContain(
      `Warning: pulse knows no token revocation endpoint (RFC 7009) for ${new URL(person.tokenEndpoint).origin} (explicit endpoints, or none in its discovery document); the refresh token was not revoked`,
    )
    expect(existsSync(file)).toBe(false)
    // as the warning says: the refresh token stays valid at Keycloak
    const refresh = await refreshRequest(realmOf(person), person.clientId, refreshToken ?? "")
    expect(refresh.status).toBe(200)
    suite().ledger.add(String(refresh.body.access_token), String(refresh.body.refresh_token))

    const ping = await cli(["ping", ...PERSON, "--verbose"])
    const error = expectError(ping, "LOGIN_REQUIRED", 4)
    expect(error.message).toBe(`Not logged in: profile "${PERSON_PROFILE}" has no OAuth login`)
    expect(ping.stdout).toBe("")
    expect(ping.stderr).not.toMatch(SENT_REQUEST)
  })
}
