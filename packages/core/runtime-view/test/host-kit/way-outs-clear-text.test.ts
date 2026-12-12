import { describe, expect, test } from "vitest"
import { TargetPolicy } from "../../src/host-kit/connections/target-policy.js"
import { TargetsParser } from "../../src/host-kit/connections/targets-parser.js"

const FILE = "/work/.pulse.json"
const HTTPS = "https://engine.example.com/engine-rest"
const PLAIN = "http://engine.example.com/engine-rest"
const HEADERS = { "X-Tenant-Id": "acme" }
const NO_HEADERS =
  "This client does not apply headers, so it refuses the profile rather than ignore it."
const KEEP = "keep this profile for the CLI,"
const WITHOUT_HEADERS = "and add a profile without headers for this client."

function problemsOf(profiles: Record<string, unknown>, root: Record<string, unknown> = {}) {
  return new TargetsParser(FILE)
    .parse(JSON.stringify({ ...root, profiles }))
    .problems.map((problem) => problem.message)
}

function refusalOnConnecting(profiles: Record<string, unknown>) {
  const [target] = new TargetsParser(FILE).parse(JSON.stringify({ profiles })).targets
  return target === undefined ? "no target" : TargetPolicy.refusal(target, { kind: "none" })
}

describe("a way out toward plain http beyond this machine", () => {
  test("names none alone where the format refuses the auth keys and the url is unknown", () => {
    expect(problemsOf({ p: { url: PLAIN, auth: { type: "kerberos" } } })).toEqual([
      'profile "p": auth.type must be one of none, basic, bearer, oauth, clientCredentials, passthrough (the value is not shown). This client connects with auth.type none, basic, or clientCredentials, and with none alone over plain http beyond this machine: use one of them.',
    ])
  })

  test("asks for https where an OAuth URL of a profile it keeps for the CLI is plain http", () => {
    const grant = { type: "clientCredentials", tokenEndpoint: "http://login.example.com/token" }
    const sso = {
      type: "oauth",
      authorizationEndpoint: "http://login.example.com/authorize",
      tokenEndpoint: "http://login.example.com/token",
      clientId: "pulse",
    }
    expect(
      problemsOf({
        grant: { url: HTTPS, auth: grant, headers: HEADERS },
        sso: { url: HTTPS, auth: sso, headers: HEADERS },
        local: {
          url: HTTPS,
          auth: { ...grant, tokenEndpoint: "http://localhost:8099/token" },
          headers: HEADERS,
        },
      }),
    ).toEqual([
      `profile "grant": ${NO_HEADERS} Use https in auth.tokenEndpoint, ${KEEP} ${WITHOUT_HEADERS}`,
      `profile "sso": ${NO_HEADERS} Use https in auth.authorizationEndpoint and auth.tokenEndpoint, ${KEEP} ${WITHOUT_HEADERS}`,
      `profile "local": ${NO_HEADERS} Keep this profile for the CLI, ${WITHOUT_HEADERS}`,
    ])
    expect(problemsOf({ grant: { url: HTTPS, auth: grant, headers: HEADERS } })).toEqual([
      `profile "grant": ${NO_HEADERS} Use https in auth.tokenEndpoint, ${KEEP} name it in defaultProfile, ${WITHOUT_HEADERS}`,
    ])
  })

  test("keeps an oauth profile with headers for the CLI and asks for one without them, none alone over plain http", () => {
    const sso = { type: "oauth", issuer: "https://login.example.com/realms/ops", clientId: "pulse" }
    expect(
      problemsOf({
        sso: { url: HTTPS, auth: sso, headers: HEADERS },
        plain: { url: PLAIN, auth: sso, headers: HEADERS },
      }),
    ).toEqual([
      `profile "sso": ${NO_HEADERS} Keep this profile for the CLI, ${WITHOUT_HEADERS}`,
      `profile "plain": ${NO_HEADERS} Keep this profile for the CLI, and add a profile without headers and with auth.type none for this client.`,
    ])
  })

  test("asks for https where a host that cannot sign in refuses an oauth profile with a plain http issuer", () => {
    const sso = { type: "oauth", issuer: "http://login.example.com/realms/ops", clientId: "pulse" }
    expect(refusalOnConnecting({ sso: { url: HTTPS, auth: sso } })).toBe(
      `Profile "sso" uses auth.type oauth, which this client cannot sign in with. Use https in auth.issuer, ${KEEP} name it in defaultProfile, and add a profile with auth.type none, basic, or clientCredentials for this client.`,
    )
  })
})
