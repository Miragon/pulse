import { describe, expect, test } from "vitest"
import type { OAuthLogin } from "../../../src/host-kit/connections/engine-target.js"
import { SignInSettings } from "../../../src/host-kit/connections/sign-in/sign-in-settings.js"

const ISSUER = "https://login.example.com/realms/ops"
const LOGIN: OAuthLogin = { issuer: ISSUER, clientId: "pulse", namesClientSecret: false }
const ENGINE = "https://engine.example.com/engine-rest"

function settingsOf(login: OAuthLogin, endpoint = ENGINE) {
  return SignInSettings.of("sso", login, endpoint)
}

describe("what a profile's OAuth keys sign a person in with", () => {
  test("the CLI's defaults: openid and offline_access, any free port", () => {
    expect(settingsOf(LOGIN)).toEqual({
      clientId: "pulse",
      issuer: ISSUER,
      scopes: ["openid", "offline_access"],
      redirectPort: 0,
      identity: JSON.stringify([{ issuer: ISSUER }, "pulse", ["offline_access", "openid"], null]),
    })
  })

  test("the endpoints, scopes, audience and port a profile names", () => {
    const login: OAuthLogin = {
      authorizationEndpoint: " https://login.example.com/authorize ",
      tokenEndpoint: "https://login.example.com/token",
      clientId: "pulse",
      scopes: ["api://engine/.default"],
      audience: "engine-rest",
      redirectPort: 8765,
      namesClientSecret: false,
    }
    expect(settingsOf(login)).toMatchObject({
      authorizationEndpoint: "https://login.example.com/authorize",
      tokenEndpoint: "https://login.example.com/token",
      scopes: ["api://engine/.default"],
      audience: "engine-rest",
      redirectPort: 8765,
    })
  })

  test("a sign-in of another client, scope or audience is another sign-in", () => {
    const identity = (login: OAuthLogin) => {
      const settings = settingsOf(login)
      return "identity" in settings ? settings.identity : settings.refused
    }
    const identities = [
      identity(LOGIN),
      identity({ ...LOGIN, clientId: "other" }),
      identity({ ...LOGIN, scopes: ["openid"] }),
      identity({ ...LOGIN, audience: "engine-rest" }),
    ]
    expect(new Set(identities).size).toBe(4)
    expect(identity({ ...LOGIN, scopes: ["offline_access", "openid"] })).toBe(identities[0])
  })

  test.each<[string, OAuthLogin, string]>([
    [
      "a client secret",
      { ...LOGIN, namesClientSecret: true },
      'Profile "sso" names a client secret, and Pulse signs in as a public client with PKCE alone. Keep this profile for the CLI, and add a profile without the client secret for this client.',
    ],
    [
      "no client",
      { issuer: ISSUER, namesClientSecret: false },
      'Profile "sso" names no auth.clientId, the client Pulse signs you in as.',
    ],
    [
      "no issuer and no endpoints",
      { clientId: "pulse", namesClientSecret: false },
      'Profile "sso" names neither auth.issuer nor auth.authorizationEndpoint and auth.tokenEndpoint, where Pulse signs you in.',
    ],
    [
      "an issuer on plain http beyond this machine",
      { ...LOGIN, issuer: "http://login.example.com/realms/ops" },
      'auth.issuer of profile "sso" must start with https:// beyond this machine.',
    ],
    [
      "a token endpoint with a user",
      {
        authorizationEndpoint: "https://login.example.com/authorize",
        tokenEndpoint: "https://u:p@login.example.com/token",
        clientId: "pulse",
        namesClientSecret: false,
      },
      'auth.tokenEndpoint of profile "sso" must not contain credentials.',
    ],
  ])("refuses %s, saying why", (_case, login, refused) => {
    expect(settingsOf(login)).toEqual({ refused })
  })

  test("keeps a profile with a client secret for the CLI, and its way out follows plain http", () => {
    const secret = { ...LOGIN, namesClientSecret: true }
    const why = `Profile "sso" names a client secret, and Pulse signs in as a public client with PKCE alone.`
    const keep = "keep this profile for the CLI, and add a profile"
    expect(settingsOf(secret, "http://engine.example.com/engine-rest")).toEqual({
      refused: `${why} K${keep.slice(1)} with auth.type none for this client.`,
    })
    expect(settingsOf(secret, "http://localhost:8080/engine-rest")).toEqual({
      refused: `${why} K${keep.slice(1)} without the client secret for this client.`,
    })
    expect(settingsOf({ ...secret, issuer: "http://login.example.com/realms/ops" })).toEqual({
      refused: `${why} Use https in auth.issuer, ${keep} without the client secret for this client.`,
    })
  })

  test("takes an issuer on this machine over plain http, as a mock issuer runs", () => {
    expect(settingsOf({ ...LOGIN, issuer: "http://localhost:8099/default" })).toMatchObject({
      issuer: "http://localhost:8099/default",
    })
  })
})
