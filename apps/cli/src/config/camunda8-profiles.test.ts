/**
 * Camunda 8 profiles in a file the CLI reads: the file loads, a command reaches the cluster of one
 * without auth, with Basic auth, a person's login, a bearer token or client credentials and fails
 * with the CLI's way out on one with a process engine or without a token endpoint
 * (profile-problems.ts); `config set` and `config unset` edit the settings of client credentials
 * one by one, never with a login's, and set up a person's login, the MCP server's passthrough (it
 * holds no setting) and a type no client knows stay repairable, no edit gives a profile an auth
 * type its flavor does not take (passthrough on camunda8), and the client credentials of a flavor
 * no client knows stay as uneditable as before (edit.ts, auth-edit.ts, oauth-edit.ts).
 */

import { describe, expect, it } from "vitest"
import { failure } from "../../test/support/failure.js"
import { setProfile, unsetProfileKeys } from "./edit.js"
import { parseConfigFile } from "./file.js"
import { mergeProject, parseProjectFile } from "./project.js"
import { resolveConfig } from "./resolve.js"
import type { ConfigFile } from "./types.js"

const C8_URL = "https://c8.example.com/v2"
const TOKEN_ENDPOINT = "https://login.example.com/oauth/token"

const CLIENT = {
  type: "clientCredentials",
  tokenEndpoint: TOKEN_ENDPOINT,
  clientId: "pulse",
  audience: "zeebe-api",
}

/** The user's file: a cluster's profile of client credentials, an MCP server's, a broken one. */
const FILE: ConfigFile = parseConfigFile(
  JSON.stringify({
    profiles: {
      c8: { url: C8_URL, flavor: "camunda8", auth: CLIENT },
      open: { url: C8_URL, flavor: "camunda8" },
      gateway: { url: "http://engine:8080/engine-rest", auth: { type: "passthrough" } },
      typo: { url: "http://localhost:8080/engine-rest", auth: { type: "kerberos" } },
    },
  }),
  "/home/me/.config/pulse-cli/config.json",
)

describe("config set and unset on client credentials", () => {
  it.each([
    [{ oauthAudience: "other" }, { ...CLIENT, audience: "other" }],
    [{ oauthClientSecretEnv: "C8_SECRET" }, { ...CLIENT, clientSecretEnv: "C8_SECRET" }],
    [{ oauthScopes: "read, write" }, { ...CLIENT, scopes: ["read", "write"] }],
    [
      { oauthTokenEndpoint: "https://other.example.com/token" },
      { ...CLIENT, tokenEndpoint: "https://other.example.com/token" },
    ],
  ])("changes one setting and keeps the grant: %j", (changes, auth) => {
    expect(setProfile(FILE, "c8", changes).profiles.c8?.auth).toEqual(auth)
  })

  it("sets up a camunda8 profile with client credentials, the token endpoint alone", () => {
    const changes = {
      auth: "clientCredentials",
      oauthTokenEndpoint: TOKEN_ENDPOINT,
      oauthClientId: "pulse",
      oauthClientSecretEnv: "C8_SECRET",
    }
    expect(setProfile(FILE, "open", changes).profiles.open?.auth).toEqual({
      type: "clientCredentials",
      tokenEndpoint: TOKEN_ENDPOINT,
      clientId: "pulse",
      clientSecretEnv: "C8_SECRET",
    })
  })

  it.each([
    [{ oauthIssuer: "https://login.example.com" }, "--oauth-issuer"],
    [{ oauthRedirectPort: "8765" }, "--oauth-redirect-port"],
    [
      { oauthAuthorizationEndpoint: "https://a.example.com", oauthTokenEndpoint: TOKEN_ENDPOINT },
      "--oauth-authorization-endpoint",
    ],
  ])("refuses a login's setting on client credentials: %j", (changes, option) => {
    const error = failure(() => setProfile(FILE, "c8", changes))
    expect(error.code).toBe("CONFIG")
    expect(error.message).toBe(
      `${option} is a setting of a person's login, which client credentials do not take`,
    )
  })

  it("replaces the grant with Basic auth, its settings dropped", () => {
    expect(setProfile(FILE, "c8", { auth: "basic", authUser: "demo" }).profiles.c8?.auth).toEqual({
      type: "basic",
      username: "demo",
    })
  })

  it.each([
    ["tokenEndpoint", { type: "clientCredentials", clientId: "pulse", audience: "zeebe-api" }],
    ["audience", { type: "clientCredentials", tokenEndpoint: TOKEN_ENDPOINT, clientId: "pulse" }],
    [
      "auth.clientId",
      { type: "clientCredentials", tokenEndpoint: TOKEN_ENDPOINT, audience: "zeebe-api" },
    ],
  ])("removes the single setting %s with config unset", (key, auth) => {
    expect(unsetProfileKeys(FILE, "c8", [key]).profiles.c8?.auth).toEqual(auth)
  })

  it("still removes the whole auth object with config unset auth", () => {
    expect(unsetProfileKeys(FILE, "c8", ["auth"]).profiles.c8).toEqual({
      url: C8_URL,
      flavor: "camunda8",
    })
    expect(unsetProfileKeys(FILE, "gateway", ["auth"]).profiles.gateway).toEqual({
      url: "http://engine:8080/engine-rest",
    })
  })

  it("lets an auth option replace the MCP server's passthrough, which holds no setting", () => {
    expect(setProfile(FILE, "gateway", { auth: "bearer" }).profiles.gateway).toEqual({
      url: "http://engine:8080/engine-rest",
      auth: { type: "bearer" },
    })
  })

  it("leaves an auth type no client knows to an auth option, which repairs it", () => {
    expect(setProfile(FILE, "typo", { auth: "basic", authUser: "demo" }).profiles.typo).toEqual({
      url: "http://localhost:8080/engine-rest",
      auth: { type: "basic", username: "demo" },
    })
  })
})

describe("an auth type the flavor of a profile does not take", () => {
  it("sets up a person's login on a camunda8 profile, which its flavor takes", () => {
    const changes = { oauthIssuer: "https://login.example.com", oauthClientId: "p" }
    expect(setProfile(FILE, "open", changes).profiles.open?.auth).toEqual({
      type: "oauth",
      issuer: "https://login.example.com",
      clientId: "p",
    })
  })

  it("refuses config set --flavor camunda8 on the MCP server's passthrough", () => {
    const error = failure(() => setProfile(FILE, "gateway", { flavor: "camunda8" }))
    expect(error.code).toBe("CONFIG")
    expect(error.message).toBe(
      'Profile "gateway" would sign in with passthrough, which its flavor camunda8 does not take',
    )
    expect(error.details.hint).toBe(
      "On flavor camunda8 pulse signs in with none, basic, oauth, bearer, clientCredentials: choose one of them with --auth, or remove all auth settings with `pulse config unset gateway auth` first.",
    )
  })

  it.each([
    ["config set --flavor", () => setProfile(FILE, "c8", { flavor: "operaton" }), "operaton"],
    ["config unset flavor", () => unsetProfileKeys(FILE, "c8", ["flavor"]), undefined],
  ])(
    "keeps client credentials when %s turns the profile to Camunda 7 (#929)",
    (_, edit, flavor) => {
      const edited = edit().profiles.c8
      expect(edited?.flavor).toBe(flavor)
      expect(edited?.auth?.type).toBe("clientCredentials")
    },
  )

  it.each([["no client knows", { flavor: "zeebe" }]])(
    "edits no client credentials of a flavor %s, as before, and stores a header",
    (_, flavor) => {
      const url = "http://localhost:8080/engine-rest"
      const file = parseConfigFile(
        JSON.stringify({ profiles: { p: { url, ...flavor, auth: CLIENT } } }),
        "/home/me/config.json",
      )
      for (const edit of [
        () => setProfile(file, "p", { oauthClientId: "other" }),
        () => setProfile(file, "p", { oauthTokenEndpoint: "https://other.example.com/token" }),
        () => setProfile(file, "p", { oauthIssuer: "https://login.example.com" }),
        () => setProfile(file, "p", { auth: "basic", authUser: "demo" }),
        () => setProfile(file, "p", { auth: "clientCredentials" }),
        () => unsetProfileKeys(file, "p", ["clientId"]),
        () => unsetProfileKeys(file, "p", ["auth.audience"]),
      ]) {
        const error = failure(edit)
        expect([error.code, error.message, error.details.hint]).toEqual([
          "CONFIG",
          'Profile "p" signs in with clientCredentials, which the CLI does not edit',
          "Edit its auth in the file, or remove all its auth settings with `pulse config unset p auth`.",
        ])
      }
      const header = setProfile(file, "p", { headers: ["Authorization: Basic eA=="] })
      expect(header.profiles.p).toEqual({
        url,
        ...flavor,
        auth: CLIENT,
        headers: { Authorization: "Basic eA==" },
      })
      expect(unsetProfileKeys(file, "p", ["auth"]).profiles.p).toEqual({ url, ...flavor })
      expect(setProfile(file, "p", { flavor: "camunda8" }).profiles.p?.auth).toEqual(CLIENT)
    },
  )

  it("keeps a profile the file holds that way editable", () => {
    const file = parseConfigFile(
      JSON.stringify({ profiles: { p: { flavor: "camunda8", auth: { type: "passthrough" } } } }),
      "/home/me/config.json",
    )
    expect(setProfile(file, "p", { url: C8_URL }).profiles.p).toEqual({
      url: C8_URL,
      flavor: "camunda8",
      auth: { type: "passthrough" },
    })
  })
})

/** The error of a command that uses profile `name` of the user's file holding `profiles`. */
function useError(profiles: Readonly<Record<string, unknown>>, name: string) {
  const file = parseConfigFile(JSON.stringify({ profiles }), "/home/me/config.json")
  return failure(() => resolveConfig({ profile: name }, {}, file))
}

describe("a command that uses a Camunda 8 profile", () => {
  it("reaches the cluster without auth, with Basic auth, a login, a bearer token or client credentials", () => {
    const profiles = {
      open: { url: C8_URL, flavor: "camunda8" },
      basic: { url: C8_URL, flavor: "camunda8", auth: { username: "demo", password: "pw" } },
      login: {
        url: C8_URL,
        flavor: "camunda8",
        auth: { type: "oauth", issuer: "https://login.example.com", clientId: "pulse" },
      },
      token: { url: C8_URL, flavor: "camunda8", auth: { type: "bearer", tokenEnv: "C8_TOKEN" } },
      client: {
        url: C8_URL,
        flavor: "camunda8",
        auth: { ...CLIENT, clientSecretEnv: "C8_SECRET" },
      },
    }
    const file = parseConfigFile(JSON.stringify({ profiles }), "/home/me/config.json")
    const env = { C8_TOKEN: "tok-c8", C8_SECRET: "s3cret" }
    for (const [name, type] of [
      ["open", "none"],
      ["basic", "basic"],
      ["login", "oauth"],
      ["token", "bearer"],
      ["client", "clientCredentials"],
    ] as const) {
      const config = resolveConfig({ profile: name }, env, file)
      expect(config).toMatchObject({ url: C8_URL, flavor: "camunda8", auth: { type } })
    }
  })

  it("refuses a process engine on a cluster, with the way to remove it", () => {
    const error = useError({ c8: { url: C8_URL, flavor: "camunda8", engine: "other" } }, "c8")
    expect(error.message).toBe(
      'Profile "c8" of your config file cannot be used: engine names a process engine this client does not reach: it reaches only "default".',
    )
    expect(error.details.hint).toBe(
      "A Camunda 8 cluster names no process engine: remove it with `pulse config unset c8 engine`.",
    )
  })

  it("names the way out of an auth type the flavor does not take, in the project file too", () => {
    const profiles = { p: { flavor: "camunda8", auth: { type: "passthrough" } } }
    expect(useError(profiles, "p").details.hint).toBe(
      "Fix auth.type or flavor in the file, or remove all auth settings with `pulse config unset p auth`.",
    )
    const project = parseProjectFile(JSON.stringify({ profiles }), "/repo/.pulse.json")
    const loaded = mergeProject(undefined, {
      source: { path: "/repo/.pulse.json", directory: "/repo" },
      file: project,
    })
    expect(failure(() => resolveConfig({ profile: "p" }, {}, loaded)).details.hint).toBe(
      "Fix auth.type or flavor in the file, or remove all auth settings with `pulse config unset p auth --project`.",
    )
  })

  it("names the command that sets a missing token endpoint", () => {
    const profiles = {
      c8: { url: C8_URL, flavor: "camunda8", auth: { type: "clientCredentials" } },
    }
    const error = useError(profiles, "c8")
    expect(error.message).toContain("auth.tokenEndpoint is missing")
    expect(error.details.hint).toBe(
      "Set it with `pulse config set c8 --oauth-token-endpoint <url>`, or fix it in the file.",
    )
  })

  it("names the auth types of a cluster for an unknown type of a cluster's profile", () => {
    const profiles = { c8: { url: C8_URL, flavor: "camunda8", auth: { type: "kerberos" } } }
    expect(useError(profiles, "c8").details.hint).toBe(
      "The CLI authenticates with none, basic, oauth, bearer, clientCredentials: `pulse config set c8 --auth <type>`. A bearer token itself goes into PULSE_CLI_TOKEN or --auth-token-stdin.",
    )
  })
})
