import { AUTH_TYPES, PROBLEM_CODES } from "@miragon/pulse-profile"
import { describe, expect, test } from "vitest"
import { ProfileSource } from "../../src/host-kit/connections/profile-source.js"
import { TargetPolicy } from "../../src/host-kit/connections/target-policy.js"
import { TargetsParser } from "../../src/host-kit/connections/targets-parser.js"

const FILE = "/work/.pulse.json"
const URL = "http://localhost:8080/engine-rest"
const SET_TYPE = "Set auth.type to none, basic, or clientCredentials"
const KEEP_FOR_THE_CLI =
  "Keep this profile for the CLI, and add a profile with auth.type none, basic, or clientCredentials for this client."
const AUTH_KEYS_WAY_OUT =
  "This client connects with auth.type none, basic, or clientCredentials, and with none alone over plain http beyond this machine: use one of them."
const HEADERS =
  "This client does not apply headers, so it refuses the profile rather than ignore it."
const KEEP_HEADERLESS =
  "Keep this profile for the CLI, and add a profile without headers for this client."
const PLAIN = "http://engine.example.com/engine-rest"
const NOT_SERVED = "This client cannot authenticate with this auth.type."
const MISMATCH =
  'auth.type does not fit the other auth keys: OAuth keys need "oauth", or "clientCredentials" without issuer, authorizationEndpoint and redirectPort; a stored token "bearer"; Basic auth keys "basic" or no type; "passthrough" takes none; and "none" switches them off.'
const MIXED =
  "auth mixes the keys of two kinds of credentials (Basic auth, OAuth, a bearer token): keep one."
const UNKNOWN_TYPE =
  "auth.type must be one of none, basic, bearer, oauth, clientCredentials, passthrough (the value is not shown)."
const C8 = { url: "https://c8.example.com/v2", flavor: "camunda8" }
const GRANT = { type: "clientCredentials", tokenEndpoint: "https://login.example.com/token" }
const NOT_IN_DIALECT =
  "auth.type does not fit the API of the flavor (camunda7, cibseven, operaton: none, basic, bearer, oauth, clientCredentials, passthrough; camunda8: none, basic, bearer, oauth, clientCredentials)."
const READER_CODES = PROBLEM_CODES.slice(PROBLEM_CODES.indexOf("auth-type-not-served"))
const REFUSED_BY_THIS_CLIENT: Record<string, readonly [Record<string, unknown>, string]> = {
  "auth-type-not-served": [
    { url: URL, auth: { type: "bearer" } },
    `${NOT_SERVED} ${KEEP_FOR_THE_CLI}`,
  ],
  "url-missing": [
    {},
    "url is missing: this client needs the REST API root, a URL such as http://localhost:8080/engine-rest.",
  ],
  "process-engine-not-served": [
    { url: URL, engine: "orders" },
    'engine names a process engine this client does not reach: it reaches only "default".',
  ],
  "key-not-served": [
    { url: URL, headers: { "X-Tenant-Id": "acme" } },
    `${HEADERS} ${KEEP_HEADERLESS}`,
  ],
}

const OAUTH_KEYS = {
  issuer: "https://idp.example.com/realms/pulse",
  clientId: "pulse-cli",
  scopes: ["openid"],
  audience: "engine",
}

function refusalOnConnecting(
  auth: Record<string, unknown>,
  profile: Record<string, unknown> = { url: URL },
  root: Record<string, unknown> = {},
) {
  const [target] = new TargetsParser(FILE).parse(
    JSON.stringify({ ...root, profiles: { p: { ...profile, auth } } }),
  ).targets
  return target === undefined ? "no target" : TargetPolicy.refusal(target, { kind: "none" })
}

function problemsOf(profiles: Record<string, unknown>, root: Record<string, unknown> = {}) {
  const parsed = new TargetsParser(FILE).parse(JSON.stringify({ ...root, profiles }))
  return {
    targets: parsed.targets.map((target) => target.name),
    problems: parsed.problems.map((problem) => [problem.message, problem.severity]),
  }
}

describe("the way out of a profile the extension refuses", () => {
  test("refuses headers and the MCP server's passthrough instead of ignoring them, and says what to do", () => {
    expect(
      problemsOf({
        tenant: { url: URL, headers: { "X-Tenant-Id": "acme" } },
        gateway: { url: URL, auth: { type: "passthrough" } },
      }),
    ).toEqual({
      targets: [],
      problems: [
        [`profile "tenant": ${HEADERS} ${KEEP_HEADERLESS}`, undefined],
        [
          `profile "gateway": ${NOT_SERVED} Keep this profile for the MCP server, and add a profile with auth.type none, basic, or clientCredentials for this client.`,
          undefined,
        ],
      ],
    })
  })

  test("names the auth types it connects with after an auth type it refuses or the format does not take", () => {
    expect(
      problemsOf({
        token: { url: URL, auth: { type: "bearer" } },
        kerberos: { url: URL, auth: { type: "kerberos" } },
        numbered: { url: URL, auth: { type: 7 } },
        mismatched: { url: URL, auth: { type: "basic", clientId: "pulse" } },
        mixed: { url: URL, auth: { username: "demo", clientId: "pulse" } },
      }),
    ).toEqual({
      targets: [],
      problems: [
        [`profile "token": ${NOT_SERVED} ${KEEP_FOR_THE_CLI}`, undefined],
        [`profile "kerberos": ${UNKNOWN_TYPE} ${AUTH_KEYS_WAY_OUT}`, undefined],
        [
          `profile "numbered": auth.type must be a string, one of none, basic, bearer, oauth, clientCredentials, passthrough. ${AUTH_KEYS_WAY_OUT}`,
          undefined,
        ],
        [`profile "mismatched": ${MISMATCH} ${AUTH_KEYS_WAY_OUT}`, undefined],
        [`profile "mixed": ${MIXED} ${AUTH_KEYS_WAY_OUT}`, undefined],
      ],
    })
  })

  test("names only the auth types a target of it then connects with, on reading and on connecting", () => {
    const grantOr = (type: string) => (type === "clientCredentials" ? GRANT : { type })
    const connecting = AUTH_TYPES.filter((type) => refusalOnConnecting(grantOr(type)) === undefined)
    const onCamunda8 = AUTH_TYPES.filter(
      (type) => refusalOnConnecting(grantOr(type), C8) === undefined,
    )
    expect(connecting).toEqual(["none", "basic", "clientCredentials"])
    expect(onCamunda8).toEqual(connecting)
    const listed = new Intl.ListFormat("en", { type: "disjunction" }).format(connecting)
    for (const profile of [{ url: URL }, C8]) {
      expect(
        problemsOf({ p: { ...profile, auth: { type: "bearer" } } }).problems[0]?.[0],
      ).toContain(`add a profile with auth.type ${listed} for this client.`)
    }
    expect(problemsOf({ p: { url: URL, auth: { type: "kerberos" } } }).problems[0]?.[0]).toContain(
      `connects with auth.type ${listed}, and with none alone over plain http`,
    )
    expect(problemsOf({ p: { url: URL, auth: { type: "oauth" } } })).toEqual({
      targets: ["p"],
      problems: [],
    })
    expect(refusalOnConnecting({ type: "oauth" })).toContain(`auth.type ${listed} for this client.`)
  })

  test("refuses an oauth profile on connecting and keeps it for the CLI, OAuth keys and all", () => {
    const oauth = { type: "oauth", ...OAUTH_KEYS }
    const refused = 'Profile "p" uses auth.type oauth, which this client cannot sign in with.'
    expect(refusalOnConnecting(oauth, { url: URL }, { defaultProfile: "p" })).toBe(
      `${refused} ${KEEP_FOR_THE_CLI}`,
    )
    expect(refusalOnConnecting(oauth)).toBe(
      `${refused} Keep this profile for the CLI, name it in defaultProfile, and add a profile with auth.type none, basic, or clientCredentials for this client.`,
    )
    expect(refusalOnConnecting(oauth, { url: PLAIN }, { defaultProfile: "prod" })).toBe(
      `${refused} Keep this profile for the CLI, and add a profile with auth.type none for this client.`,
    )
    expect(refusalOnConnecting({ type: "none", ...OAUTH_KEYS })).toBeUndefined()
    expect(refusalOnConnecting({ type: "basic" })).toBeUndefined()
    expect(refusalOnConnecting({ type: "basic", ...OAUTH_KEYS })).toBe("no target")
  })

  test("names the auth types of each dialect after an auth type the flavor does not take", () => {
    expect(
      problemsOf({
        "c7-grant": { url: URL, auth: GRANT },
        "c8-login": {
          ...C8,
          auth: { type: "oauth", issuer: "https://login.example.com/realms/c8" },
        },
        "c8-passthrough": { ...C8, auth: { type: "passthrough" } },
        "c8-token": { ...C8, auth: { type: "bearer" } },
      }),
    ).toEqual({
      targets: ["c7-grant", "c8-login"],
      problems: [
        [`profile "c8-passthrough": ${NOT_IN_DIALECT} ${AUTH_KEYS_WAY_OUT}`, undefined],
        [`profile "c8-token": ${NOT_SERVED} ${KEEP_FOR_THE_CLI}`, undefined],
      ],
    })
  })

  test("says the ways out after every sentence of the format, each once", () => {
    expect(
      problemsOf({
        both: { url: URL, auth: { type: "bearer" }, headers: { "X-Tenant-Id": "acme" } },
        twice: { url: URL, auth: { type: "kerberos", username: "demo", clientId: "pulse" } },
      }).problems,
    ).toEqual([
      [
        `profile "both": ${NOT_SERVED} ${HEADERS} Keep this profile for the CLI, and add a profile without headers and with auth.type none, basic, or clientCredentials for this client.`,
        undefined,
      ],
      [`profile "twice": ${UNKNOWN_TYPE} ${MIXED} ${AUTH_KEYS_WAY_OUT}`, undefined],
    ])
  })

  test("keeps a profile for the client that uses it as is, by its file's default too", () => {
    expect(problemsOf({ p: { url: URL, auth: { type: "bearer" } } }).problems[0]?.[0]).toBe(
      `profile "p": ${NOT_SERVED} Keep this profile for the CLI, name it in defaultProfile, and add a profile with auth.type none, basic, or clientCredentials for this client.`,
    )
    expect(
      problemsOf(
        { p: { url: URL, auth: { type: "bearer" } } },
        { defaultProfile: "prod" },
      ).problems.at(-1),
    ).toEqual([`profile "p": ${NOT_SERVED} ${KEEP_FOR_THE_CLI}`, undefined])
    expect(
      problemsOf({
        sso: { url: URL, auth: { type: "oauth", ...OAUTH_KEYS }, headers: { "X-Tenant-Id": "a" } },
        plain: { url: PLAIN, auth: { type: "bearer" } },
        clear: { url: PLAIN, auth: { username: "demo" }, headers: { "X-Tenant-Id": "a" } },
        named: { url: URL, engine: "orders", auth: { type: "passthrough" } },
        relay: { url: URL, auth: { type: "passthrough" }, headers: { "X-Tenant-Id": "a" } },
      }).problems.map(([message]) => message),
    ).toEqual([
      `profile "sso": ${HEADERS} ${KEEP_HEADERLESS}`,
      `profile "plain": ${NOT_SERVED} Keep this profile for the CLI, and add a profile with auth.type none for this client.`,
      `profile "clear": ${HEADERS} Keep this profile for the CLI, and add a profile without headers and with auth.type none for this client.`,
      `profile "named": ${NOT_SERVED} ${REFUSED_BY_THIS_CLIENT["process-engine-not-served"]?.[1] ?? ""} ${SET_TYPE}.`,
      `profile "relay": ${NOT_SERVED} ${HEADERS} Remove headers and set auth.type to none, basic, or clientCredentials.`,
    ])
  })

  test("follows each code it refuses a profile with by a way out, or by a sentence that names one", () => {
    expect(Object.keys(REFUSED_BY_THIS_CLIENT).sort()).toEqual([...READER_CODES].sort())
    for (const [profile, message] of Object.values(REFUSED_BY_THIS_CLIENT)) {
      expect(problemsOf({ p: profile }, { defaultProfile: "p" }).problems).toEqual([
        [`profile "p": ${message}`, undefined],
      ])
    }
  })
})

describe("the way out of a profile of the CLI's user config the editors refuse", () => {
  const OWN = "/home/dev/.config/pulse-cli/config.json"

  function ownProblems(profiles: Record<string, unknown>) {
    const parsed = new TargetsParser(OWN, ProfileSource.USER_CONFIG).parse(
      JSON.stringify({ profiles }),
    )
    return {
      targets: parsed.targets.map((target) => [target.name, target.auth.kind]),
      problems: parsed.problems.map((problem) => problem.label()),
    }
  }

  test("keeps a Camunda 8 profile with headers for the CLI, which applies them on every dialect", () => {
    expect(ownProblems({ tenant: { ...C8, headers: { "X-Tenant-Id": "acme" } } }).problems).toEqual(
      [`CLI config: profile "tenant": ${HEADERS} ${KEEP_HEADERLESS}`],
    )
  })

  test("leaves a profile the CLI needs as it is: never asks to remove its headers or its type", () => {
    expect(
      ownProblems({
        tenant: { url: URL, headers: { "X-Tenant-Id": "acme" } },
        gateway: { url: URL, auth: { type: "passthrough" } },
        token: { url: URL, auth: { type: "bearer", tokenEnv: "CI_TOKEN" } },
      }),
    ).toEqual({
      targets: [],
      problems: [
        `CLI config: profile "tenant": ${HEADERS} Keep this profile for the CLI, and add a profile without headers for this client.`,
        `CLI config: profile "gateway": ${NOT_SERVED} ${SET_TYPE}.`,
        `CLI config: profile "token": ${NOT_SERVED} ${KEEP_FOR_THE_CLI}`,
      ],
    })
  })
})
