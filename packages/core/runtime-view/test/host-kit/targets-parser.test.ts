import { FLAVORS } from "@miragon/pulse-profile"
import { describe, expect, test } from "vitest"
import { ProfileSource } from "../../src/host-kit/connections/profile-source.js"
import { TargetPolicy } from "../../src/host-kit/connections/target-policy.js"
import { TargetsParser } from "../../src/host-kit/connections/targets-parser.js"

const FILE = "/work/.pulse.json"
const URL = "http://localhost:8080/engine-rest"
const C8 = { url: "https://c8.example.com/v2", flavor: "camunda8" }
const GRANT = { type: "clientCredentials", tokenEndpoint: "https://login.example.com/token" }

function problemsOf(profiles: Record<string, unknown>, root: Record<string, unknown> = {}) {
  const parsed = new TargetsParser(FILE).parse(JSON.stringify({ ...root, profiles }))
  return {
    targets: parsed.targets.map((target) => target.name),
    problems: parsed.problems.map((problem) => [problem.message, problem.severity]),
  }
}

describe("a project file the extension reads", () => {
  test("names no credential: a secret or the variable that holds it is a problem, never a target", () => {
    const shared =
      "is set, but a file others share names no credential, neither a secret nor the variable that holds one."
    expect(
      problemsOf({
        variable: { url: URL, auth: { type: "basic", username: "demo", passwordEnv: "PW" } },
        secret: { url: URL, auth: { type: "basic", username: "demo", password: "S3cret" } },
        sso: { url: URL, auth: { type: "oauth", clientId: "c", clientSecretEnv: "CS" } },
        ok: { url: URL, auth: { type: "basic", username: "demo" } },
      }),
    ).toEqual({
      targets: ["ok"],
      problems: [
        [`profile "variable": auth.passwordEnv ${shared}`, undefined],
        [`profile "secret": auth.password ${shared}`, undefined],
        [`profile "sso": auth.clientSecretEnv ${shared}`, undefined],
      ],
    })
  })

  test("reads a profile's timeout as its target's deadline, of either dialect", () => {
    const parsed = new TargetsParser(FILE).parse(
      JSON.stringify({
        profiles: {
          shop: { url: "http://localhost:8080/engine-rest", timeout: 5000 },
          cluster: { url: "http://localhost:8088/v2", flavor: "camunda8", timeout: 250 },
          plain: { url: "http://localhost:8081/engine-rest" },
        },
      }),
    )

    expect(parsed.problems).toEqual([])
    expect(parsed.targets.map((target) => [target.name, target.timeoutMs])).toEqual([
      ["shop", 5000],
      ["cluster", 250],
      ["plain", undefined],
    ])
    expect(parsed.targets[2]).not.toHaveProperty("timeoutMs")
  })

  test("reads a Camunda 8 profile as a read-only target of its dialect, with its client credentials", () => {
    const parsed = new TargetsParser(FILE).parse(
      JSON.stringify({
        profiles: {
          open: { url: "http://localhost:8088/v2", flavor: "camunda8" },
          cluster: {
            ...C8,
            cockpitUrl: "https://c8.example.com/operate",
            auth: { ...GRANT, clientId: "pulse", audience: "camunda", scopes: ["read"] },
          },
          padded: {
            ...C8,
            auth: { ...GRANT, tokenEndpoint: "  https://login.example.com/t?p=1  " },
          },
        },
      }),
    )

    expect(parsed.problems).toEqual([])
    expect(parsed.targets).toEqual([
      {
        name: "open",
        engine: "c8",
        endpoint: "http://localhost:8088/v2",
        auth: { kind: "none" },
        source: { kind: "file", path: FILE },
        readOnly: true,
      },
      {
        name: "cluster",
        engine: "c8",
        endpoint: "https://c8.example.com/v2",
        auth: {
          kind: "clientCredentials",
          tokenEndpoint: "https://login.example.com/token",
          clientId: "pulse",
          audience: "camunda",
          scopes: ["read"],
        },
        source: { kind: "file", path: FILE },
        webUiUrl: "https://c8.example.com/operate",
        readOnly: true,
      },
      {
        name: "padded",
        engine: "c8",
        endpoint: "https://c8.example.com/v2",
        auth: { kind: "clientCredentials", tokenEndpoint: "https://login.example.com/t?p=1" },
        source: { kind: "file", path: FILE },
        readOnly: true,
      },
    ])
  })

  test.each([
    [
      "no URL",
      "login.example.com/token",
      "is no URL: use a URL such as https://login.example.com/oauth/token.",
    ],
    ["another scheme", "ftp://login.example.com/token", "must start with http:// or https://."],
    [
      "credentials",
      "https://pulse:s3cret@login.example.com/token",
      "must not contain credentials (they are not shown): Pulse sends the client ID and secret itself.",
    ],
    [
      "a user name",
      "https://pulse@login.example.com/token",
      "must not contain credentials (they are not shown): Pulse sends the client ID and secret itself.",
    ],
    ["a fragment", "https://login.example.com/token#top", "must not contain a fragment."],
    ["an empty fragment", "https://login.example.com/token?p=1#", "must not contain a fragment."],
  ])("refuses a token endpoint with %s, where it would send the client secret", (_, url, rule) => {
    const parsed = new TargetsParser(FILE).parse(
      JSON.stringify({ profiles: { cluster: { ...C8, auth: { ...GRANT, tokenEndpoint: url } } } }),
    )

    expect(parsed.targets).toEqual([])
    expect(parsed.problems.map((problem) => problem.message)).toEqual([
      `profile "cluster": auth.tokenEndpoint ${rule}`,
    ])
    expect(JSON.stringify(parsed.problems)).not.toContain("s3cret")
  })

  test("takes the token endpoint on plain http of a cluster on this machine, as c8:up prints it", () => {
    const parsed = new TargetsParser(FILE).parse(
      JSON.stringify({
        profiles: {
          "c8-local": {
            url: "http://localhost:18088/v2",
            cockpitUrl: "http://localhost:18088/operate",
            flavor: "camunda8",
            auth: {
              type: "clientCredentials",
              tokenEndpoint: "http://localhost:18089/realms/pulse/protocol/openid-connect/token",
              clientId: "pulse-reader",
              audience: "camunda",
            },
          },
        },
      }),
    )

    expect(parsed.problems).toEqual([])
    const [target] = parsed.targets
    expect(target?.auth).toEqual({
      kind: "clientCredentials",
      tokenEndpoint: "http://localhost:18089/realms/pulse/protocol/openid-connect/token",
      clientId: "pulse-reader",
      audience: "camunda",
    })
    expect(
      target === undefined ? "no target" : TargetPolicy.refusal(target, { kind: "none" }),
    ).toBeUndefined()
  })

  test("serves every dialect of the format, so it refuses no profile for its flavor", () => {
    expect(new Set(Object.values(FLAVORS))).toEqual(new Set(["c7", "c8"]))
    expect(
      problemsOf(
        Object.fromEntries(Object.keys(FLAVORS).map((flavor) => [flavor, { ...C8, flavor }])),
      ),
    ).toEqual({ targets: Object.keys(FLAVORS), problems: [] })
  })

  test("shows what is off at the root as a warning, and names a profile of an invalid name by its position", () => {
    expect(
      problemsOf(
        { local: { url: URL }, "pa55 word": { url: URL } },
        { defaultProfile: "prod", default: "local" },
      ),
    ).toEqual({
      targets: ["local"],
      problems: [
        [
          "default is no key of a profile file, which holds $schema, defaultProfile and profiles.",
          "warning",
        ],
        ["defaultProfile names no profile of this file.", "warning"],
        [
          'profile 2: The profile\'s name is not valid (it is not shown): use letters, digits, ".", "_" and "-", starting with a letter or digit.',
          undefined,
        ],
      ],
    })
  })
})

describe("the CLI's user config the editors read", () => {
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

  test("takes the credentials it holds for the CLI, and connects without them", () => {
    expect(
      ownProblems({
        literal: { url: URL, auth: { type: "basic", username: "demo", password: "S3cret" } },
        variable: { url: URL, auth: { username: "demo", passwordEnv: "DEMO_PASSWORD" } },
      }),
    ).toEqual({
      targets: [
        ["literal", "basic"],
        ["variable", "basic"],
      ],
      problems: [],
    })
  })

  test("takes a client secret it holds for no one, and keeps the client ID of the profile", () => {
    expect(
      ownProblems({
        cluster: { ...C8, auth: { ...GRANT, clientId: "pulse", clientSecret: "S3cret" } },
      }),
    ).toEqual({ targets: [["cluster", "clientCredentials"]], problems: [] })
  })
})
