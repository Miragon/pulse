import { describe, expect, it } from "vitest"
import { loopbackHostOf } from "./docker-host.js"

/**
 * The Docker host the OAuth topology builds its http issuer on: one of the profile format's
 * loopback hosts, spelled as a URL's host, else a refusal that says why before a container waits.
 */
describe("loopbackHostOf", () => {
  it.each([
    ["localhost", "localhost"],
    ["127.0.0.1", "127.0.0.1"],
    ["::1", "[::1]"],
    ["[::1]", "[::1]"],
  ])("takes %j as %j, a host an http issuer may name", (host, shown) => {
    expect(loopbackHostOf(host)).toBe(shown)
    expect(URL.canParse(`http://${loopbackHostOf(host)}:8080/realms/pulse`)).toBe(true)
  })

  it.each(["127.0.0.2", "docker.example.com", "192.168.1.20", "::2"])(
    "refuses %j, which pulse reaches over https only",
    (host) => {
      expect(() => loopbackHostOf(host)).toThrow(
        `The Docker host is "${host}", not this machine: pulse accepts http issuers only on loopback hosts`,
      )
    },
  )
})
