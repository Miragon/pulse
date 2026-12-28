/**
 * The flags of the other auth types beside the client credentials grant: what would read stdin for
 * nothing is refused, as beside OAuth and bearer auth, a username is ignored as there.
 */

import { describe, expect, it } from "vitest"
import { failure } from "../../test/support/failure.js"
import { resolveAuth } from "./resolve-auth.js"
import type { SelectedProfile } from "./types.js"

const CLIENT: SelectedProfile = {
  name: "saas",
  profile: {
    auth: {
      type: "clientCredentials",
      tokenEndpoint: "https://login.example.com/oauth/token",
      clientId: "pulse",
      clientSecret: "s3cr3t",
    },
  },
}

describe("the flags of other auth types beside client credentials", () => {
  it("refuses --auth-password-stdin: stdin would be read for nothing", () => {
    const error = failure(() => resolveAuth({ authPassword: "pw" }, {}, CLIENT))
    expect(error.code).toBe("CONFIG")
    expect(error.message).toBe(
      '--auth-password-stdin reads a Basic auth password, but the client credentials grant is selected by the auth.type of profile "saas"',
    )
    expect(error.details.hint).toBe(
      "Drop --auth-password-stdin: the grant sends the client's secret (PULSE_CLI_OAUTH_CLIENT_SECRET or the profile's), no password.",
    )
  })

  it("refuses --auth-token-stdin: stdin would be read for nothing", () => {
    const flags = { auth: "clientCredentials", authToken: "tok" }
    const error = failure(() => resolveAuth(flags, {}, CLIENT))
    expect(error.code).toBe("CONFIG")
    expect(error.message).toBe(
      "--auth-token-stdin reads a bearer token, but the client credentials grant is selected by --auth clientCredentials",
    )
  })

  it("ignores a username and the password of the environment, which read no stdin", () => {
    const env = { PULSE_CLI_USERNAME: "demo", PULSE_CLI_PASSWORD: "pw" }
    expect(resolveAuth({ authUser: "u:x" }, env, CLIENT)).toEqual(resolveAuth({}, {}, CLIENT))
  })
})
