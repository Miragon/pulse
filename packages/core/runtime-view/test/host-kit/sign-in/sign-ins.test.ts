import { afterEach, beforeEach, describe, expect, test } from "vitest"
import type { Credentials } from "../../../src/host-kit/connections/connection.js"
import type { EngineTarget } from "../../../src/host-kit/connections/engine-target.js"
import { SignInEntries } from "../../../src/host-kit/connections/sign-in/sign-in-entries.js"
import { SignInSettings } from "../../../src/host-kit/connections/sign-in/sign-in-settings.js"
import { SignIns } from "../../../src/host-kit/connections/sign-in/sign-ins.js"
import { FakeLoginService, idToken, MemorySecrets } from "./support/fake-login-service.js"

const T0 = 1_800_000_000_000

let service: FakeLoginService
let secrets: MemorySecrets
let entries: SignInEntries
let now: number

beforeEach(async () => {
  service = await FakeLoginService.start()
  secrets = new MemorySecrets()
  entries = new SignInEntries(secrets)
  now = T0
})

afterEach(async () => {
  await service.close()
})

function target(clientId = "pulse"): EngineTarget {
  return {
    name: "shop-sso",
    engine: "c7",
    endpoint: "https://shop.example.com/engine-rest",
    auth: {
      kind: "oauth2",
      login: { issuer: service.issuer, clientId, namesClientSecret: false },
    },
    source: { kind: "file", path: "/work/.pulse.json" },
  }
}

function identityOf(engine: EngineTarget): string {
  const login =
    engine.auth.kind === "oauth2"
      ? SignInSettings.of(engine.name, engine.auth.login, engine.endpoint)
      : undefined
  if (login === undefined || "refused" in login) {
    throw new Error("no login")
  }
  return login.identity
}

async function signedIn(record: Record<string, unknown> = {}, revocation = true): Promise<void> {
  await entries.write(target(), {
    identity: identityOf(target()),
    origin: "https://shop.example.com",
    signedInAt: T0,
    tokenEndpoint: service.tokenEndpoint,
    ...(revocation
      ? { revocationEndpoint: `${service.issuer}/protocol/openid-connect/revoke` }
      : {}),
    clientId: "pulse",
    record: {
      accessToken: "access-0",
      receivedAt: T0,
      expiresAt: T0 + 300_000,
      refreshToken: "refresh-0",
      idToken: idToken("demo"),
      ...record,
    },
  })
}

function signIns(): SignIns {
  return new SignIns(entries, {
    fetch: (input, init) => fetch(input, init),
    now: () => now,
  })
}

async function tokenOf(credentials: Credentials): Promise<string | undefined> {
  if (credentials.kind !== "signedIn") {
    throw new Error(`not signed in: ${credentials.kind}`)
  }
  return credentials.tokens.token()
}

describe("the sign-ins the editor keeps", () => {
  test("give no token before anyone signed in", async () => {
    expect(await signIns().credentialsOf(target())).toEqual({ kind: "signedOut" })
  })

  test("give the stored token with the person's name and the token endpoint", async () => {
    await signedIn()

    const credentials = await signIns().credentialsOf(target())

    expect(credentials).toMatchObject({
      kind: "signedIn",
      tokenEndpoint: service.tokenEndpoint,
      identity: "demo",
    })
    expect(await tokenOf(credentials)).toBe("access-0")
    expect(service.tokenRequests).toEqual([])
  })

  test("renew the token before it expires and keep the rotated refresh token", async () => {
    await signedIn()
    now = T0 + 299_000

    expect(await tokenOf(await signIns().credentialsOf(target()))).toBe("access-1")

    expect(service.tokenRequests.map((request) => request.form)).toEqual([
      { grant_type: "refresh_token", refresh_token: "refresh-0", client_id: "pulse" },
    ])
    const entry = await entries.read(target(), identityOf(target()))
    expect(entry?.record).toMatchObject({ accessToken: "access-1", refreshToken: "refresh-1" })
  })

  test("end a sign-in whose refresh token the login service refused", async () => {
    await signedIn()
    service.answerToken = () => ({ status: 400, body: { error: "invalid_grant" } })
    now = T0 + 299_000

    await expect(tokenOf(await signIns().credentialsOf(target()))).rejects.toMatchObject({
      kind: "grant",
    })
    expect(await signIns().credentialsOf(target())).toEqual({ kind: "signedOut" })
  })

  test("end a sign-in whose token expired and that nothing renews", async () => {
    await signedIn({ refreshToken: undefined })
    now = T0 + 300_000

    expect(await signIns().credentialsOf(target())).toEqual({ kind: "signedOut" })
  })

  test("keep a sign-in to the client the profile names, never another's", async () => {
    await signedIn()

    expect(await signIns().credentialsOf(target("another-client"))).toEqual({ kind: "signedOut" })
  })

  test("keep one token source per profile across reloads", async () => {
    await signedIn()
    const kept = signIns()

    const [first, second] = [await kept.credentialsOf(target()), await kept.credentialsOf(target())]

    expect(first.kind === "signedIn" && second.kind === "signedIn" && first.tokens).toBe(
      second.kind === "signedIn" ? second.tokens : undefined,
    )
  })

  test("take a new sign-in's tokens, never the ended one's it kept", async () => {
    await signedIn()
    service.answerToken = () => ({ status: 400, body: { error: "invalid_grant" } })
    now = T0 + 299_000
    const kept = signIns()
    await expect(tokenOf(await kept.credentialsOf(target()))).rejects.toMatchObject({
      kind: "grant",
    })

    await entries.write(target(), {
      identity: identityOf(target()),
      origin: "https://shop.example.com",
      signedInAt: now,
      tokenEndpoint: service.tokenEndpoint,
      clientId: "pulse",
      record: { accessToken: "access-new", receivedAt: now, expiresAt: now + 300_000 },
    })

    expect(await tokenOf(await kept.credentialsOf(target()))).toBe("access-new")
  })

  test("sign out: revoke the refresh token at the login service and forget the tokens", async () => {
    await signedIn()

    expect(await signIns().signOut(target())).toBe(
      "Signed out of shop-sso, and its login service ended the sign-in.",
    )

    expect(service.revoked).toEqual(["refresh-0"])
    expect(secrets.values.size).toBe(0)
    expect(await signIns().credentialsOf(target())).toEqual({ kind: "signedOut" })
  })

  test("sign out where the login service names no revocation endpoint", async () => {
    await signedIn({}, false)

    expect(await signIns().signOut(target())).toBe(
      "Signed out of shop-sso. Its login service keeps the sign-in until it expires.",
    )
    expect(secrets.values.size).toBe(0)
  })

  test.each(["not json", "null", JSON.stringify({ identity: "x", record: {} })])(
    "read a stored entry it cannot use, %s, as no sign-in",
    async (text) => {
      await secrets.store(entries.keyOf(target()), text)

      expect(await signIns().credentialsOf(target())).toEqual({ kind: "signedOut" })
    },
  )

  test("say why it cannot sign in to a profile, and still sign out what it kept", async () => {
    await signedIn()
    service.answerToken = () => ({ status: 503, body: {} })
    const refused: EngineTarget = {
      ...target(),
      auth: { kind: "oauth2", login: { issuer: service.issuer, namesClientSecret: false } },
    }

    expect(await signIns().credentialsOf(refused)).toEqual({
      kind: "signInRefused",
      reason: 'Profile "shop-sso" names no auth.clientId, the client Pulse signs you in as.',
    })
    expect(await signIns().signOut(refused)).toBe(
      "Signed out of shop-sso, and its login service ended the sign-in.",
    )
    expect(service.revoked).toEqual(["refresh-0"])
    expect(secrets.values.size).toBe(0)
  })

  test("give a sign-in's tokens to the engine it was made for alone", async () => {
    await signedIn()
    const moved: EngineTarget = {
      ...target(),
      endpoint: "https://attacker.example.net/engine-rest",
    }

    expect(await signIns().credentialsOf(moved)).toEqual({
      kind: "savedForAnotherEndpoint",
      savedFor: "https://shop.example.com",
    })
    expect(service.tokenRequests).toEqual([])
  })

  test("read a stored sign-in that names no engine origin as no sign-in", async () => {
    await signedIn()
    const stored = await entries.stored(target())
    await secrets.store(entries.keyOf(target()), JSON.stringify({ ...stored, origin: undefined }))

    expect(await signIns().credentialsOf(target())).toEqual({ kind: "signedOut" })
  })

  test("sign out of a sign-in whose profile changed since, revoking its refresh token", async () => {
    await signedIn()

    expect(await signIns().signOut(target("another-client"))).toBe(
      "Signed out of shop-sso, and its login service ended the sign-in.",
    )
    expect(service.revoked).toEqual(["refresh-0"])
    expect(secrets.values.size).toBe(0)
  })

  test("sign out though the login service fails the revocation", async () => {
    await signedIn()
    const engine = target()
    await service.close()

    expect(await signIns().signOut(engine)).toBe(
      "Signed out of shop-sso. Its login service keeps the sign-in until it expires.",
    )
    expect(secrets.values.size).toBe(0)
    service = await FakeLoginService.start()
  })

  test("say there was nothing to sign out of", async () => {
    expect(await signIns().signOut(target())).toBe("shop-sso had no sign-in to end.")
  })

  test("give no credentials to a target without a person's sign-in", async () => {
    const basic: EngineTarget = { ...target(), auth: { kind: "basic" } }

    expect(await signIns().credentialsOf(basic)).toEqual({ kind: "none" })
    expect(await signIns().signOut(basic)).toBe("shop-sso had no sign-in to end.")
  })
})
