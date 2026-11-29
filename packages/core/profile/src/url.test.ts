import { describe, expect, it } from "vitest"
import {
  credentialsInClearText,
  isLoopbackHost,
  LOOPBACK_HOSTS,
  normalizeCockpitUrl,
  normalizeUrl,
  reachesThisMachine,
  tokenEndpointUrlProblem,
  urlProblem,
} from "./url.js"

describe("urlProblem", () => {
  it.each([
    ["http://localhost:8080/engine-rest", undefined],
    ["  https://engine.example.com/engine-rest/  ", undefined],
    ["not a url", "url-invalid"],
    ["", "url-invalid"],
    ["https://demo:demo@shop.example.com/engine-rest", "url-credentials"],
    ["https://demo@shop.example.com/engine-rest", "url-credentials"],
    ["https://:demo@shop.example.com/engine-rest", "url-credentials"],
    ["ftp://demo:demo@shop.example.com/", "url-credentials"],
    ["ftp://localhost/engine-rest", "url-not-http"],
    ["localhost:8080/engine-rest", "url-not-http"],
    ["file:///etc/passwd", "url-not-http"],
    ["http://localhost:8080/engine-rest?tenant=acme", "url-query-or-fragment"],
    ["http://localhost:8080/engine-rest?", "url-query-or-fragment"],
    ["http://localhost:8080/engine-rest#top", "url-query-or-fragment"],
  ])("%j: %s", (url, problem) => {
    expect(urlProblem(url)).toBe(problem)
  })

  it("is true beyond the three loopback hosts: the rest of 127.0.0.0/8, a name under .localhost", () => {
    for (const url of ["http://127.0.0.2:8080/engine-rest", "http://kc.localhost/realms/pulse"]) {
      expect(credentialsInClearText(url, "basic"), url).toBe(true)
    }
  })

  it("trims a no-break space around a URL, which the URL parser keeps", () => {
    expect(urlProblem("\u00a0https://engine.example.com/engine-rest\u00a0")).toBeUndefined()
  })
})

describe("tokenEndpointUrlProblem", () => {
  it.each([
    ["https://login.example.com/oauth/token", undefined],
    ["  http://localhost:18089/realms/pulse/protocol/openid-connect/token  ", undefined],
    ["https://login.example.com/token?tenant=acme", undefined],
    ["https://login.example.com/token?", undefined],
    ["login.example.com/token", "url-invalid"],
    ["", "url-invalid"],
    ["https://pulse:s3cret@login.example.com/token", "url-credentials"],
    ["https://pulse@login.example.com/token", "url-credentials"],
    ["https://:s3cret@login.example.com/token", "url-credentials"],
    ["ftp://pulse@login.example.com/token", "url-credentials"],
    ["ftp://login.example.com/token", "url-not-http"],
    ["file:///etc/token", "url-not-http"],
    ["https://login.example.com/token#top", "url-fragment"],
    ["https://login.example.com/token?p=1#", "url-fragment"],
    ["https://login.example.com/token#", "url-fragment"],
  ])("%j: %s", (url, problem) => {
    expect(tokenEndpointUrlProblem(url)).toBe(problem)
  })

  it("trims a no-break space around a URL, which the URL parser keeps", () => {
    expect(tokenEndpointUrlProblem("\u00a0https://login.example.com/token\u00a0")).toBeUndefined()
  })
})

describe("normalizing", () => {
  it("trims a REST root and drops its trailing slashes", () => {
    expect(normalizeUrl("  http://a:8080/engine-rest///  ")).toBe("http://a:8080/engine-rest")
    expect(normalizeUrl("http://a:8080/engine-rest#")).toBe("http://a:8080/engine-rest#")
    expect(normalizeUrl(" /// ")).toBe("")
    expect(normalizeCockpitUrl("#/#/")).toBe("")
  })

  it("also drops the start route of a web app, never a route inside it", () => {
    expect(normalizeCockpitUrl(" http://a/app/cockpit/default/#/ ")).toBe(
      "http://a/app/cockpit/default",
    )
    expect(normalizeCockpitUrl("http://a/app/#/dashboard")).toBe("http://a/app/#/dashboard")
    expect(urlProblem(normalizeCockpitUrl("http://a/app/#/dashboard"))).toBe(
      "url-query-or-fragment",
    )
  })

  it("stays linear on a long run of slashes or hashes that something else follows", () => {
    const run = (chars: string) => `http://a/${chars.repeat(50_000)}x`
    const started = Date.now()
    expect(normalizeUrl(run("/"))).toBe(run("/"))
    expect(normalizeCockpitUrl(run("#/"))).toBe(run("#/"))
    expect(normalizeUrl(`http://a/x${"/".repeat(100_000)}`)).toBe("http://a/x")
    expect(normalizeCockpitUrl(`http://a/x${"#/".repeat(50_000)}`)).toBe("http://a/x")
    // The four calls take 5 ms alone, up to 16 ms with coverage, and up to 30 times that while
    // `pnpm test` runs every package's suite at once on the CI runner's four cores; the patterns
    // the loop replaced, replace(/\/+$/) and replace(/[/#]+$/), take 1.7 s on the first value
    // and 9 to 11 s on the second alone, so 1 s still tells the two apart.
    expect(Date.now() - started).toBeLessThan(1_000)
  })
})

describe("isLoopbackHost", () => {
  it.each([
    ["localhost", true],
    ["LOCALHOST", true],
    ["[::1]", true],
    ["127.0.0.1", true],
    ["127.0.0.2", false],
    ["127.255.255.254", false],
    ["::1", false],
    ["keycloak.localhost", false],
    ["localhost.", false],
    ["128.0.0.1", false],
    ["localhost.example.com", false],
    ["127.0.0.1.example.com", false],
    ["1127.0.0.1", false],
    ["0.0.0.0", false],
    ["engine", false],
  ])("%s: %s", (host, loopback) => {
    expect(isLoopbackHost(host)).toBe(loopback)
  })
})

describe("reachesThisMachine", () => {
  it.each([
    ["localhost", true],
    ["LOCALHOST", true],
    ["localhost.", true],
    ["idp.localhost", true],
    ["IDP.LocalHost.", true],
    ["a.b.localhost", true],
    ["127.0.0.1", true],
    ["127.0.0.2", true],
    ["127.10.200.3", true],
    ["127.255.255.254", true],
    ["[::1]", true],
    ["[::]", true],
    ["0.0.0.0", true],
    ["[::ffff:7f00:2]", true],
    ["[::FFFF:7FFF:FFFF]", true],
    ["engine", false],
    ["xlocalhost", false],
    ["localhost.example.com", false],
    ["127.0.0.1.example.com", false],
    ["1127.0.0.1", false],
    ["128.0.0.1", false],
    ["0.0.0.1", false],
    ["::1", false],
    ["[::2]", false],
    ["[::ffff:8000:1]", false],
    ["[::ffff:a00:1]", false],
    ["", false],
  ])("%j: %s", (host, here) => {
    expect(reachesThisMachine(host)).toBe(here)
  })

  it("holds every loopback host, so it is wider than isLoopbackHost and never narrower", () => {
    for (const host of LOOPBACK_HOSTS) expect(reachesThisMachine(host), host).toBe(true)
  })
})

describe("credentialsInClearText", () => {
  it("is true for credentials over http beyond the loopback interface", () => {
    for (const type of ["basic", "bearer", "oauth", "passthrough"] as const) {
      expect(credentialsInClearText("http://engine:8080/engine-rest", type), type).toBe(true)
    }
  })

  it("trims a no-break space around a URL, which the URL parser keeps", () => {
    expect(credentialsInClearText("\u00a0http://engine:8080/engine-rest\u00a0", "basic")).toBe(true)
  })

  it("is false without credentials, over https, on loopback or for no URL", () => {
    expect(credentialsInClearText("http://engine:8080/engine-rest", "none")).toBe(false)
    expect(credentialsInClearText("https://engine/engine-rest", "basic")).toBe(false)
    expect(credentialsInClearText(" http://127.0.0.1:8080/engine-rest", "basic")).toBe(false)
    expect(credentialsInClearText("http://[::1]:8080/engine-rest", "bearer")).toBe(false)
    expect(credentialsInClearText("http://LocalHost:8080/engine-rest", "basic")).toBe(false)
    expect(credentialsInClearText("not a url", "basic")).toBe(false)
  })
})
