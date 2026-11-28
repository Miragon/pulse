/**
 * The two meanings of this machine in a discovery document: plain http only on a host the
 * caller's `isLoopback` trusts (narrow), and no endpoint or key set of a remote issuer on a host
 * the caller's `reachesThisMachine` names (wide), so a narrow trust never widens the guard. The
 * predicates mirror the profile format's isLoopbackHost and reachesThisMachine, which this leaf
 * cannot import.
 */
import { describe, expect, it } from "vitest"
import { keyMetadata, type MetadataNeeds, serverMetadata } from "../../src/oauth/index.js"

const ISSUER = "https://login.example.com/realms/camunda"
const NEEDS: MetadataNeeds = {
  confidential: true,
  isLoopback: (host) => ["localhost", "127.0.0.1", "[::1]"].includes(host),
  reachesThisMachine: (host) =>
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(host),
}
const DOCUMENT = {
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/auth`,
  token_endpoint: `${ISSUER}/token`,
  jwks_uri: `${ISSUER}/certs`,
}
const ON_THIS_MACHINE = ["https://127.0.0.2:8443/realms/a", "https://idp.localhost/realms/a"]

describe("a remote issuer's document naming this machine beyond the loopback hosts", () => {
  it.each(ON_THIS_MACHINE.flatMap((at) => [`${at}/auth`, `${at}/token`].map((url) => [url])))(
    "refuses the endpoint %j: the client's secret, a code or a token would go there",
    (url) => {
      const key = url.endsWith("/auth") ? "authorization_endpoint" : "token_endpoint"
      expect(serverMetadata({ ...DOCUMENT, [key]: url }, ISSUER, NEEDS)).toEqual({
        problem: "endpoint-loopback",
        key,
        url,
      })
    },
  )

  it.each(ON_THIS_MACHINE)("refuses the key set under %j", (at) => {
    const url = `${at}/certs`
    expect(keyMetadata({ ...DOCUMENT, jwks_uri: url }, ISSUER, NEEDS)).toEqual({
      problem: "jwks-loopback",
      url,
    })
  })

  it.each(ON_THIS_MACHINE)("leaves out a revocation or end session endpoint under %j", (at) => {
    const document = {
      ...DOCUMENT,
      revocation_endpoint: `${at}/revoke`,
      end_session_endpoint: `${at}/logout`,
    }
    const metadata = serverMetadata(document, ISSUER, NEEDS)
    expect(metadata).toMatchObject({ tokenEndpoint: `${ISSUER}/token` })
    expect(metadata).not.toHaveProperty("revocationEndpoint")
    expect(metadata).not.toHaveProperty("endSessionEndpoint")
  })
})

describe("an issuer on this machine", () => {
  it("takes its endpoints and key set on this machine, by the wide meaning on both sides", () => {
    const issuer = "https://idp.localhost/realms/a"
    const at = "https://127.0.0.2:8443/realms/a"
    const document = {
      issuer,
      authorization_endpoint: `${at}/auth`,
      token_endpoint: `${at}/token`,
      jwks_uri: `${at}/certs`,
    }
    expect(serverMetadata(document, issuer, NEEDS)).toMatchObject({
      authorizationEndpoint: `${at}/auth`,
      tokenEndpoint: `${at}/token`,
    })
    expect(keyMetadata(document, issuer, NEEDS)).toEqual({ issuer, jwksUri: `${at}/certs` })
  })

  it("still reaches plain http only on a loopback host: the guard's meaning grants no trust", () => {
    const issuer = "https://127.0.0.2:8443/realms/a"
    const url = "http://127.0.0.2:8080/realms/a/token"
    expect(serverMetadata({ ...DOCUMENT, issuer, token_endpoint: url }, issuer, NEEDS)).toEqual({
      problem: "endpoint-url",
      key: "token_endpoint",
      url,
      urlProblem: "insecure",
    })
  })
})
