import { describe, expect, it } from "vitest"
import { providerDiscovery } from "./oauth-discovery.js"

/**
 * Both halves of the provider's discovery refuse what a remote issuer names on this machine by
 * the profile format's wide rule (reachesThisMachine), never by the three loopback hosts plain
 * http may reach: the sign-in would send its client secret and codes there, the gate would fetch
 * its key set from the server's own host.
 */

const ISSUER = "https://idp.example.test/realms/a"

function discoveryOf(issuer: string, document: Readonly<Record<string, unknown>>) {
  const logged: string[] = []
  const discovery = providerDiscovery(
    issuer,
    {
      fetch: () =>
        Promise.resolve(
          new Response(JSON.stringify(document), {
            headers: { "content-type": "application/json" },
          }),
        ),
      now: () => 1_800_000_000_000,
    },
    (line) => logged.push(line),
  )
  return { discovery, logged }
}

const documentOn = (issuer: string, at: string) => ({
  issuer,
  authorization_endpoint: `${ISSUER}/auth`,
  token_endpoint: `${at}/token`,
  jwks_uri: `${at}/certs`,
})

describe("providerDiscovery and this machine beyond the loopback hosts", () => {
  it.each(["https://127.0.0.2:8443/realms/a", "https://idp.localhost/realms/a"])(
    "refuses the token endpoint and the key set a remote issuer names under %j",
    async (at) => {
      const { discovery, logged } = discoveryOf(ISSUER, documentOn(ISSUER, at))
      expect(await discovery.server()).toBeUndefined()
      expect(await discovery.keys()).toBeUndefined()
      expect(logged).toEqual([
        `Web sign-in: the discovery of ${ISSUER} failed: the document cannot be used (endpoint-loopback). Until it answers, a sign-in ends on the signed-out page.`,
        `OAuth: the discovery of ${ISSUER} failed: its jwks_uri is on this machine, and the issuer is not. Until it answers, /mcp answers 503 (temporarily_unavailable).`,
      ])
    },
  )

  it("takes them from an issuer on this machine itself", async () => {
    const issuer = "https://idp.localhost/realms/a"
    const at = "https://127.0.0.2:8443/realms/a"
    const { discovery, logged } = discoveryOf(issuer, {
      ...documentOn(issuer, at),
      authorization_endpoint: `${at}/auth`,
    })
    expect(await discovery.server()).toMatchObject({ tokenEndpoint: `${at}/token` })
    expect(await discovery.keys()).toEqual({ issuer, jwksUri: `${at}/certs` })
    expect(logged).toEqual([])
  })
})
