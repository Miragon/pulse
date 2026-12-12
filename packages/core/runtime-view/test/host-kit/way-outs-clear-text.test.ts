import { describe, expect, test } from "vitest"
import { TargetsParser } from "../../src/host-kit/connections/targets-parser.js"

const FILE = "/work/.pulse.json"
const PLAIN = "http://engine.example.com/engine-rest"

function problemsOf(profiles: Record<string, unknown>, root: Record<string, unknown> = {}) {
  return new TargetsParser(FILE)
    .parse(JSON.stringify({ ...root, profiles }))
    .problems.map((problem) => problem.message)
}

describe("a way out toward plain http beyond this machine", () => {
  test("names none alone where the format refuses the auth keys and the url is unknown", () => {
    expect(problemsOf({ p: { url: PLAIN, auth: { type: "kerberos" } } })).toEqual([
      'profile "p": auth.type must be one of none, basic, bearer, oauth, clientCredentials, passthrough (the value is not shown). This client connects with auth.type none, basic, or clientCredentials, and with none alone over plain http beyond this machine: use one of them.',
    ])
  })
})
