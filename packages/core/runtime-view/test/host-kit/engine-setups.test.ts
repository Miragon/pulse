import { describe, expect, test } from "vitest"
import type { EngineSetup, SetupValues } from "../../src/host-kit/connections/engine-setup.js"
import { EngineSetups } from "../../src/host-kit/connections/setup/engine-setups.js"
import { SaasSetup } from "../../src/host-kit/connections/setup/saas-setup.js"
import { SelfManagedSetup } from "../../src/host-kit/connections/setup/self-managed-setup.js"
import { SetupForm } from "../../src/host-kit/connections/setup-form.js"

const CLUSTER = "12345678-90ab-cdef-1234-567890abcdef"
const TAKEN = new Set(["shop-dev"])
const TOKENS = "http://localhost:18089/realms/pulse/protocol/openid-connect/token"
const SAAS: SetupValues = {
  region: "bru-2",
  clusterId: CLUSTER.toUpperCase(),
  clientId: "client-id",
  clientSecret: " s3cret ",
  audience: "zeebe.camunda.io",
  name: "saas-bru-2",
  environment: "test",
}
const OIDC: SetupValues = {
  url: "http://localhost:18088/v2/",
  operateUrl: "",
  login: "oidc",
  tokenEndpoint: TOKENS,
  audience: "camunda",
  scopes: "openid  profile",
  clientId: "pulse-reader",
  clientSecret: "reader-secret",
  name: "c8-localhost",
  environment: "",
}

function fieldOf(setup: EngineSetup, key: string) {
  const field = setup.fields.find((each) => each.key === key)
  if (field === undefined) {
    throw new Error(`no field ${key}`)
  }
  return field
}

function problemOf(setup: EngineSetup, key: string, value: string, values: SetupValues = {}) {
  return new SetupForm(setup).problemOf(fieldOf(setup, key), value, values)
}

describe("the kinds of engine Add Engine offers", () => {
  test("are Camunda 8 SaaS, Self-Managed and the Camunda 7 family, which has no setup", () => {
    expect(EngineSetups.kinds().map((kind) => kind.label)).toEqual([
      "Camunda 8 SaaS",
      "Camunda 8 Self-Managed",
      "Camunda 7, Operaton or CIB seven",
    ])
    expect(EngineSetups.of("saas", TAKEN)).toBeInstanceOf(SaasSetup)
    expect(EngineSetups.of("selfManaged", TAKEN)).toBeInstanceOf(SelfManagedSetup)
    expect(EngineSetups.of("profile", TAKEN)).toBeUndefined()
    expect(EngineSetups.of("toString", TAKEN)).toBeUndefined()
  })
})

describe("the Camunda 8 SaaS setup", () => {
  const setup = new SaasSetup(TAKEN)

  test("asks region, cluster, client ID, secret, audience, name and environment, the secret hidden", () => {
    expect(setup.fields.map((field) => field.title)).toEqual([
      "Region",
      "Cluster ID",
      "Client ID",
      "Client secret",
      "Audience",
      "Name",
      "Environment",
    ])
    expect(fieldOf(setup, "clientSecret").secret).toBe(true)
  })

  test("writes the cluster's REST root, its Operate on the unified host and Camunda's login", () => {
    expect(setup.profileOf(SAAS)).toEqual({
      url: `https://bru-2.api.camunda.io/${CLUSTER}/v2`,
      cockpitUrl: `https://bru-2.api.camunda.io/${CLUSTER}/operate`,
      flavor: "camunda8",
      auth: {
        type: "clientCredentials",
        tokenEndpoint: "https://login.cloud.camunda.io/oauth/token",
        audience: "zeebe.camunda.io",
      },
    })
    expect(setup.loginOf(SAAS)).toEqual({ identity: "client-id", secret: " s3cret " })
  })

  test("suggests the audience and a name, and says where Camunda Hub shows each value", () => {
    const form = new SetupForm(setup)

    expect(form.initialOf(fieldOf(setup, "audience"), {})).toBe("zeebe.camunda.io")
    expect(form.initialOf(fieldOf(setup, "name"), { region: "jfk-1" })).toBe("saas-jfk-1")
    expect(fieldOf(setup, "region").prompt).toBe(
      "The cluster's region, such as bru-2. Camunda Hub shows it as Region ID in an API client's connection information and as CAMUNDA_CLUSTER_REGION in its client credentials.",
    )
    expect(fieldOf(setup, "clusterId").prompt).toBe(
      "Camunda Hub shows it as Cluster ID in an API client's connection information and as CAMUNDA_CLUSTER_ID in its client credentials.",
    )
    expect(fieldOf(setup, "clientId").prompt).toBe(
      "The ID of an API client of the cluster, ZEEBE_CLIENT_ID in the client credentials Camunda Hub gives you when it creates the API client.",
    )
    expect(fieldOf(setup, "clientSecret").prompt).toBe(
      "ZEEBE_CLIENT_SECRET in the client credentials Camunda Hub gives you when it creates the API client, the one time it shows the secret. Pulse keeps it in your editor's secret storage and sends it to login.cloud.camunda.io only.",
    )
    expect(fieldOf(setup, "audience").prompt).toBe(
      "The audience of the client's tokens, ZEEBE_TOKEN_AUDIENCE in the client credentials Camunda Hub gives you when it creates the API client. Keep zeebe.camunda.io unless they name another.",
    )
  })

  test.each([
    ["region", "BRU 2", "Enter the region in lowercase letters and digits, such as bru-2."],
    ["region", "", "Enter the region in lowercase letters and digits, such as bru-2."],
    ["clusterId", "my-cluster", `Enter the cluster ID, a UUID such as ${CLUSTER}.`],
    ["clientId", "  ", "Enter the client ID."],
    ["clientSecret", "", "Enter the client secret."],
    ["audience", "", "Enter the audience."],
    ["name", "-saas", 'Use letters, digits, ".", "_" and "-", and start with a letter or digit.'],
    ["name", "shop-dev", "Pulse already reads an engine named shop-dev. Choose another name."],
  ])("refuses a %s of %j", (key, value, problem) => {
    expect(problemOf(setup, key, value)).toBe(problem)
  })

  test.each([
    ["region", "bru-2"],
    ["clusterId", CLUSTER.toUpperCase()],
    ["clientSecret", " s3cret "],
    ["name", "saas.bru_2"],
  ])("takes a %s of %j", (key, value) => {
    expect(problemOf(setup, key, value)).toBeUndefined()
  })
})

describe("the Camunda 8 Self-Managed setup", () => {
  const setup = new SelfManagedSetup(TAKEN)
  const form = new SetupForm(setup)

  test("asks the addresses and a login first, then what that login needs", () => {
    expect(form.visible({}).map((field) => field.title)).toEqual([
      "REST address",
      "Operate address",
      "Login",
      "Name",
      "Environment",
    ])
    expect(form.visible({ login: "basic" }).map((field) => field.key)).toEqual([
      "url",
      "operateUrl",
      "login",
      "username",
      "password",
      "name",
      "environment",
    ])
    expect(form.visible({ login: "oidc" }).map((field) => field.key)).toEqual([
      "url",
      "operateUrl",
      "login",
      "tokenEndpoint",
      "audience",
      "scopes",
      "clientId",
      "clientSecret",
      "name",
      "environment",
    ])
  })

  test("reads OIDC client credentials with scopes and an audience, and no Operate link when empty", () => {
    expect(setup.profileOf(OIDC)).toEqual({
      url: "http://localhost:18088/v2",
      flavor: "camunda8",
      auth: {
        type: "clientCredentials",
        tokenEndpoint: TOKENS,
        scopes: ["openid", "profile"],
        audience: "camunda",
      },
    })
    expect(setup.loginOf(OIDC)).toEqual({ identity: "pulse-reader", secret: "reader-secret" })
    expect(
      setup.profileOf({ ...OIDC, audience: "", scopes: "" }).auth as Record<string, unknown>,
    ).toEqual({ type: "clientCredentials", tokenEndpoint: TOKENS })
  })

  test("reads basic auth and an open API", () => {
    const basic = {
      url: "https://camunda.example.com/v2",
      operateUrl: "https://camunda.example.com/operate/",
      login: "basic",
      username: "reader",
      password: "reader-password",
    }

    expect(setup.profileOf(basic)).toEqual({
      url: "https://camunda.example.com/v2",
      cockpitUrl: "https://camunda.example.com/operate",
      flavor: "camunda8",
      auth: { type: "basic" },
    })
    expect(setup.loginOf(basic)).toEqual({ identity: "reader", secret: "reader-password" })
    expect(setup.profileOf({ ...basic, login: "none" })).not.toHaveProperty("auth")
    expect(setup.loginOf({ ...basic, login: "none" })).toBeUndefined()
  })

  test("suggests Operate beside the REST root and a name after the host", () => {
    expect(
      form.initialOf(fieldOf(setup, "operateUrl"), { url: "http://localhost:18088/v2/" }),
    ).toBe("http://localhost:18088/operate")
    expect(form.initialOf(fieldOf(setup, "operateUrl"), { url: "not a url" })).toBe("")
    expect(form.initialOf(fieldOf(setup, "name"), { url: "https://camunda.example.com/v2" })).toBe(
      "c8-camunda.example.com",
    )
    expect(form.initialOf(fieldOf(setup, "name"), { url: "nothing" })).toBe("c8-")
  })

  test.each([
    ["url", "https://camunda.example.com", "End the address with /v2."],
    [
      "url",
      "ftp://camunda.example.com/v2",
      "Enter an http or https address without credentials, query or fragment.",
    ],
    ["operateUrl", "https://camunda.example.com/op", "End the address with /operate."],
    ["tokenEndpoint", "keycloak", "Enter an http or https URL without credentials or a fragment."],
    [
      "scopes",
      'openid "profile"',
      "Separate distinct scopes with spaces. A scope has no quotes or backslashes.",
    ],
    [
      "scopes",
      "openid openid",
      "Separate distinct scopes with spaces. A scope has no quotes or backslashes.",
    ],
    ["username", "", "Enter the username."],
    ["password", "", "Enter the password."],
    ["clientId", "", "Enter the client ID."],
    ["clientSecret", "", "Enter the client secret."],
  ])("refuses a %s of %j", (key, value, problem) => {
    expect(problemOf(setup, key, value)).toBe(problem)
  })

  test.each([
    ["url", "https://camunda.example.com/v2/"],
    ["operateUrl", ""],
    ["audience", ""],
    ["scopes", ""],
    ["scopes", "api://camunda/.default"],
    ["tokenEndpoint", "https://login.example.com/oauth/token?tenant=a"],
  ])("takes a %s of %j", (key, value) => {
    expect(problemOf(setup, key, value)).toBeUndefined()
  })
})
