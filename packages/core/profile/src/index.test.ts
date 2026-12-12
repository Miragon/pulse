import { describe, expect, it } from "vitest"
import * as profile from "./index.js"
import * as testing from "./testing/index.js"

/** The published entries' lists: knip never reports what an entry exports, so they are held here. */
describe("the @miragon/pulse-profile entries", () => {
  // The single-value rules (isUsername, isTimeout, ...) are exported because a reader applies them
  // to what replaces a profile's value too: the CLI to its flags and its environment.
  it("export exactly the parser, the rules the readers share, the writer and the vocabulary", () => {
    expect(Object.keys(profile).sort()).toEqual(
      [
        "AUTH_KEYS",
        "AUTH_TYPES",
        "BASIC_AUTH_KEYS",
        "BEARER_AUTH_KEYS",
        "CLIENT_CREDENTIALS_AUTH_KEYS",
        "CREDENTIAL_POLICIES",
        "DEFAULT_FLAVOR",
        "DIALECT_AUTH_TYPES",
        "DIALECT_READ_ONLY",
        "ENVIRONMENT_ID",
        "ENV_NAME",
        "FLAVORS",
        "MAX_TIMEOUT_MS",
        "OAUTH_AUTH_KEYS",
        "OUTPUT_FORMATS",
        "PROBLEM_CODES",
        "PROFILE_KEYS",
        "PROFILE_NAME",
        "ROOT_KEYS",
        "SECRET_KEYS",
        "SECRET_VARIABLE_PREFIX",
        "VARIABLE_KEYS",
        "authTypeOf",
        "credentialsInClearText",
        "defaultProfileOf",
        "describeProblem",
        "dialectOf",
        "flavorsOf",
        "isConventionalVariable",
        "isEngineName",
        "isHeaderName",
        "isHeaderValue",
        "isLoopbackHost",
        "isReadOnly",
        "LOOPBACK_HOSTS",
        "isRedirectPort",
        "isScopeList",
        "isSecretHeader",
        "isTimeout",
        "isUsername",
        "jsonErrorPosition",
        "normalizeCockpitUrl",
        "normalizeUrl",
        "parseProfileFile",
        "profileFileText",
        "reachesThisMachine",
        "refusalsOn",
        "repeatedKey",
        "tokenEndpointUrlProblem",
        "urlProblem",
      ].sort(),
    )
  })

  it("export the fixtures, the form they compare in and the config locations from ./testing", () => {
    expect(Object.keys(testing).sort()).toEqual([
      "CLI_CONFIG_LOCATIONS",
      "PROFILE_FIXTURES",
      "outcomeOf",
      "problemLabel",
    ])
  })

  it("map each flavor to the dialect it speaks: Camunda 7 REST, and Camunda 8", () => {
    expect(profile.FLAVORS).toEqual({
      camunda7: "c7",
      camunda8: "c8",
      cibseven: "c7",
      operaton: "c7",
    })
  })

  it("give each dialect its auth types and the client credentials grant its keys", () => {
    expect(profile.AUTH_TYPES).toEqual([
      "none",
      "basic",
      "bearer",
      "oauth",
      "clientCredentials",
      "passthrough",
    ])
    expect(profile.DIALECT_AUTH_TYPES).toEqual({
      c7: ["none", "basic", "bearer", "oauth", "clientCredentials", "passthrough"],
      c8: ["none", "basic", "bearer", "oauth", "clientCredentials"],
    })
    expect(profile.CLIENT_CREDENTIALS_AUTH_KEYS).toEqual([
      "tokenEndpoint",
      "clientId",
      "clientSecretEnv",
      "clientSecret",
      "scopes",
      "audience",
    ])
  })
})
