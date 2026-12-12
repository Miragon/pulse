import { createServer } from "node:net"
import { once } from "node:events"
import { afterEach, beforeEach, describe, expect, test } from "vitest"
import type { EngineTarget, OAuthLogin } from "../../../src/host-kit/connections/engine-target.js"
import { EngineSignIn } from "../../../src/host-kit/connections/sign-in/engine-sign-in.js"
import { SignInEntries } from "../../../src/host-kit/connections/sign-in/sign-in-entries.js"
import { SignInSettings } from "../../../src/host-kit/connections/sign-in/sign-in-settings.js"
import { approve, FakeBrowser } from "./support/fake-browser.js"
import { FakeLoginService, MemorySecrets } from "./support/fake-login-service.js"

const PLATFORM = {
  fetch: (...request: Parameters<typeof fetch>) => fetch(...request),
  now: () => Date.now(),
}

let service: FakeLoginService
let secrets: MemorySecrets
let entries: SignInEntries

beforeEach(async () => {
  service = await FakeLoginService.start()
  secrets = new MemorySecrets()
  entries = new SignInEntries(secrets)
})

afterEach(async () => {
  await service.close()
})

function targetWith(login: Partial<OAuthLogin> = {}): EngineTarget {
  return {
    name: "shop-sso",
    engine: "c7",
    endpoint: "https://shop.example.com/engine-rest",
    auth: {
      kind: "oauth2",
      login: { issuer: service.issuer, clientId: "pulse", namesClientSecret: false, ...login },
    },
    source: { kind: "user-config", path: "/home/dev/.config/pulse-cli/config.json" },
  }
}

function signIn(browser = new FakeBrowser(service), target = targetWith(), signal?: AbortSignal) {
  return new EngineSignIn(entries, PLATFORM, browser).signIn(
    target,
    signal ?? new AbortController().signal,
  )
}

describe("a person's sign-in from the editor", () => {
  test("opens the login page with PKCE, takes the code on 127.0.0.1 and keeps the tokens", async () => {
    const browser = new FakeBrowser(service)

    expect(await signIn(browser)).toEqual({ signedIn: "Signed in to shop-sso as demo." })

    const authorization = firstAuthorization()
    expect(`${authorization.origin}${authorization.pathname}`).toBe(service.authorizationEndpoint)
    expect(Object.fromEntries(authorization.searchParams)).toMatchObject({
      response_type: "code",
      client_id: "pulse",
      scope: "openid offline_access",
      code_challenge_method: "S256",
    })
    expect(authorization.searchParams.get("redirect_uri")).toMatch(
      /^http:\/\/127\.0\.0\.1:\d+\/callback$/,
    )
    expect(await browser.pages[0]).toEqual({
      status: 200,
      text: "Pulse received your sign-in. Close this tab and return to your editor.\n",
    })
  })

  test("redeems the code as a public client and keeps the tokens in the secret storage", async () => {
    await signIn()

    expect(service.tokenRequests.map((request) => request.form)).toEqual([
      expect.objectContaining({
        grant_type: "authorization_code",
        code: "code-1",
        client_id: "pulse",
        scope: "openid offline_access",
      }),
    ])
    expect(service.tokenRequests[0]?.form).not.toHaveProperty("client_secret")
    const entry = await entries.read(targetWith(), identityOf(targetWith()))
    expect(entry?.record.accessToken).toBe("access-1")
    expect(entry?.origin).toBe("https://shop.example.com")
    expect(entry?.revocationEndpoint).toBe(`${service.issuer}/protocol/openid-connect/revoke`)
  })

  test("asks the profile's audience and scopes, on the port it names", async () => {
    const port = await freePort()
    const target = targetWith({
      audience: "engine-rest",
      scopes: ["api://engine/.default"],
      redirectPort: port,
    })

    await signIn(new FakeBrowser(service), target)

    const authorization = service.authorizations[0]
    expect(authorization?.searchParams.get("audience")).toBe("engine-rest")
    expect(authorization?.searchParams.get("scope")).toBe("api://engine/.default")
    expect(authorization?.searchParams.get("redirect_uri")).toBe(
      `http://127.0.0.1:${String(port)}/callback`,
    )
  })

  test("ignores a callback of another sign-in, and takes the right one", async () => {
    const browser = new FakeBrowser(service, (authorization) => [
      { code: "stolen", state: "another" },
      ...approve(authorization),
    ])

    expect(await signIn(browser)).toEqual({ signedIn: "Signed in to shop-sso as demo." })

    const pages = await Promise.all(browser.pages)
    expect(pages.map((page) => page.status).sort()).toEqual([200, 400])
    expect(service.tokenRequests.map((request) => request.form.code)).toEqual(["code-1"])
  })

  test.each([
    [{ error: "access_denied" }, "The login service denied the sign-in (access_denied)."],
    [
      { error: "invalid_scope" },
      "The login service refused the sign-in (invalid_scope). Check the client ID, the redirect URI http://127.0.0.1/callback registered for it, PKCE and the scopes.",
    ],
    [{}, "The sign-in answer carried no authorization code. Sign in again."],
  ])("says why a callback with %j signs no one in", async (answer, failed) => {
    const browser = new FakeBrowser(service, (authorization) => [
      { ...answer, state: authorization.searchParams.get("state") ?? "" },
    ])

    expect(await signIn(browser)).toEqual({ failed })

    expect((await browser.pages[0])?.status).toBe(400)
    expect(service.tokenRequests).toEqual([])
    expect(secrets.values.size).toBe(0)
  })

  test("stops at the person's cancel, keeping nothing", async () => {
    const controller = new AbortController()
    const browser = new FakeBrowser(service, () => {
      controller.abort()
      return []
    })

    expect(await signIn(browser, targetWith(), controller.signal)).toEqual({ cancelled: true })
    expect(secrets.values.size).toBe(0)
  })

  test("refuses a sign-in toward plain http beyond this machine before it opens the browser", async () => {
    const browser = new FakeBrowser(service)
    const target = { ...targetWith(), endpoint: "http://shop.example.com/engine-rest" }

    expect(await signIn(browser, target)).toEqual({
      failed: "shop-sso would send its tokens over plain HTTP. Use an https endpoint.",
    })
    expect(service.authorizations).toEqual([])
  })

  test("says when the browser does not open", async () => {
    expect(await signIn(new FakeBrowser(service, () => [], false))).toEqual({
      failed: "Pulse could not open your browser at the login page.",
    })
  })

  test("says why the login service refuses the code", async () => {
    service.answerToken = () => ({ status: 400, body: { error: "invalid_grant" } })

    expect(await signIn()).toEqual({
      failed: "The login service refused the authorization code (invalid_grant). Sign in again.",
    })
  })

  test("says why it found no login service at the issuer", async () => {
    service.discovery = () => ({ status: 404, body: {} })

    expect(await signIn()).toEqual({
      failed: `${service.issuer} serves no OpenID Connect or OAuth discovery document (HTTP 404): check auth.issuer.`,
    })
  })

  test("says when the issuer's document offers no PKCE", async () => {
    service.discovery = (issuer) => ({
      body: {
        issuer,
        authorization_endpoint: `${issuer}/a`,
        token_endpoint: `${issuer}/t`,
        code_challenge_methods_supported: ["plain"],
      },
    })

    expect(await signIn()).toEqual({
      failed: `The discovery document of ${service.issuer} offers no PKCE with S256, which Pulse signs in with.`,
    })
  })

  test("signs in at the endpoints a profile names without an issuer", async () => {
    const target: EngineTarget = {
      ...targetWith(),
      auth: {
        kind: "oauth2",
        login: {
          authorizationEndpoint: service.authorizationEndpoint,
          tokenEndpoint: service.tokenEndpoint,
          clientId: "pulse",
          namesClientSecret: false,
        },
      },
    }

    expect(await signIn(new FakeBrowser(service), target)).toEqual({
      signedIn: "Signed in to shop-sso as demo.",
    })
  })

  test("says when the port of its callback is taken", async () => {
    const taken = createServer()
    taken.listen(0, "127.0.0.1")
    await once(taken, "listening")
    const { port } = taken.address() as { port: number }
    try {
      expect(await signIn(new FakeBrowser(service), targetWith({ redirectPort: port }))).toEqual({
        failed:
          "The port of the sign-in's callback is in use: free it, or set auth.redirectPort to another port the client may redirect to.",
      })
    } finally {
      taken.close()
    }
  })

  test("signs in no target without a person's login, and stops at a cancel that came first", async () => {
    const basic: EngineTarget = { ...targetWith(), auth: { kind: "basic" } }
    expect(await signIn(new FakeBrowser(service), basic)).toEqual({
      failed: "shop-sso signs in with no login of a person.",
    })

    const controller = new AbortController()
    controller.abort()
    expect(
      await signIn(new FakeBrowser(service, () => []), targetWith(), controller.signal),
    ).toEqual({ cancelled: true })
  })

  test("refuses a profile it cannot sign in with before anything is sent", async () => {
    const target: EngineTarget = {
      ...targetWith(),
      auth: { kind: "oauth2", login: { issuer: service.issuer, namesClientSecret: false } },
    }
    expect(await signIn(new FakeBrowser(service), target)).toEqual({
      failed: 'Profile "shop-sso" names no auth.clientId, the client Pulse signs you in as.',
    })
    expect(service.authorizations).toEqual([])
  })
})

async function freePort(): Promise<number> {
  const server = createServer()
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const { port } = server.address() as { port: number }
  await new Promise<void>((resolve) => {
    server.close(() => {
      resolve()
    })
  })
  return port
}

function firstAuthorization(): URL {
  const [authorization] = service.authorizations
  if (authorization === undefined) {
    throw new Error("no authorization request")
  }
  return authorization
}

function identityOf(target: EngineTarget): string {
  if (target.auth.kind !== "oauth2") {
    throw new Error("no login")
  }
  const login = SignInSettings.of(target.name, target.auth.login, target.endpoint)
  if ("refused" in login) {
    throw new Error(login.refused)
  }
  return login.identity
}
