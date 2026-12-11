import { describe, expect, test } from "vitest"
import { jsonAnswer } from "../support/fake-engine-rest.js"
import {
  CREDENTIALS,
  LoginService,
  MINUTE_MS,
  SECRET,
  TELEMETRY,
  TOKEN_URL,
} from "../support/token-endpoint.js"

const REFUSED_CLIENT = {
  name: "RuntimeError",
  failure: "unauthorized",
  message: "The token endpoint refused the client ID or secret (invalid_client).",
  hint: "Check the client ID and the secret you entered for this engine with Set credentials. Pulse asks the token endpoint again a minute after its last answer.",
}

const REFUSED_TOKEN_HINT =
  "The engine refused this client's token. Check that the engine accepts the tokens of the profile's tokenEndpoint and the audience the profile names. If the client ID or secret changed, enter them again with Set credentials."

function refusing(): Response {
  return jsonAnswer({ error: "invalid_client", error_description: `bad ${SECRET}` }, 401)
}

function refusingTheToken(): Response {
  return new Response("", { status: 401, headers: { "WWW-Authenticate": "Bearer" } })
}

describe("client credentials on an engine of the Camunda 7 REST API", () => {
  test("ask the token endpoint for a token with the client, the audience and the scopes, then send it as a bearer token", async () => {
    const login = new LoginService()

    expect(await login.read()).toBe("answered")

    expect(login.tokenForms.map((form) => Object.fromEntries(form))).toEqual([
      {
        grant_type: "client_credentials",
        client_id: "pulse",
        client_secret: SECRET,
        audience: "engine-rest",
        scope: "read more",
      },
    ])
    expect(login.engineAuthorizations).toEqual(["Bearer token-1"])
  })

  test("send neither audience nor scope when the connection names none", async () => {
    const login = new LoginService()

    await login.read({
      kind: "clientCredentials",
      tokenEndpoint: TOKEN_URL,
      clientId: "pulse",
      clientSecret: SECRET,
    })

    expect([...(login.tokenForms[0]?.keys() ?? [])]).toEqual([
      "grant_type",
      "client_id",
      "client_secret",
    ])
  })

  test("keep the token of a connection that is built anew, as on every reload", async () => {
    const login = new LoginService()

    await login.read()
    await login.read({ ...CREDENTIALS, scopes: ["more", "read"] })
    await login.read()

    expect(login.tokenForms).toHaveLength(1)
    expect(login.engineAuthorizations).toEqual([
      "Bearer token-1",
      "Bearer token-1",
      "Bearer token-1",
    ])
  })

  test("keep the hold of a refusal on a connection built anew, so a wrong secret costs one request", async () => {
    const login = new LoginService()
    login.answerToken = refusing

    expect(await login.read()).toMatchObject(REFUSED_CLIENT)
    expect(await login.read()).toMatchObject(REFUSED_CLIENT)

    expect(login.tokenForms).toHaveLength(1)
    expect(login.engineAuthorizations).toEqual([])
  })

  test("ask again once the hold of a refusal has passed", async () => {
    const login = new LoginService()
    login.answerToken = refusing
    await login.read()

    login.now += MINUTE_MS
    await login.read()

    expect(login.tokenForms).toHaveLength(2)
  })

  test("ask at once with another secret, which replaces the source of that client", async () => {
    const login = new LoginService()
    login.answerToken = refusing
    await login.read()

    login.answerToken = () => jsonAnswer({ access_token: "fresh", expires_in: 3600 })
    expect(await login.read({ ...CREDENTIALS, clientSecret: "another-secret" })).toBe("answered")

    expect(login.tokenForms.map((form) => form.get("client_secret"))).toEqual([
      SECRET,
      "another-secret",
    ])
    expect(login.engineAuthorizations).toEqual(["Bearer fresh"])
  })

  test("say that the engine refused the client's token, and send it once while it is young", async () => {
    const login = new LoginService()
    login.answerEngine = refusingTheToken

    expect(await login.read()).toMatchObject({
      failure: "unauthorized",
      message: "HTTP 401 Unauthorized",
      hint: REFUSED_TOKEN_HINT,
    })

    expect(login.tokenForms).toHaveLength(1)
    expect(login.engineAuthorizations).toEqual(["Bearer token-1"])
  })

  test("renew a token old enough after the engine's 401, and send the new one once", async () => {
    const login = new LoginService()
    login.answerEngine = (authorization) =>
      authorization === "Bearer token-2" ? jsonAnswer(TELEMETRY) : refusingTheToken()
    await login.read()

    login.now += 31_000
    expect(await login.read()).toBe("answered")

    expect(login.tokenForms).toHaveLength(2)
    expect(login.engineAuthorizations).toEqual([
      "Bearer token-1",
      "Bearer token-1",
      "Bearer token-2",
    ])
  })

  test("never show the token or the client secret the engine echoes in an error", async () => {
    const login = new LoginService()
    login.answerEngine = () =>
      jsonAnswer(
        {
          type: "ProcessEngineException",
          message: `token-1 refused for client_secret=${SECRET}`,
        },
        500,
      )

    expect(await login.read()).toMatchObject({
      failure: "engineFailure",
      message: "HTTP 500 Internal Server Error: *** refused for client_secret=***",
    })
  })

  test("never show the secret or the description a refusal echoes", async () => {
    const login = new LoginService()
    login.answerToken = refusing

    const error = (await login.read()) as Error

    expect(`${error.message} ${String(error.cause)}`).not.toContain(SECRET)
  })

  test("give up on a silent token endpoint at the profile's deadline", async () => {
    const login = new LoginService()
    login.answerToken = () => new Promise<Response>(() => undefined)

    expect(await login.read(CREDENTIALS, 50)).toMatchObject({
      name: "RuntimeError",
      failure: "unreachable",
      message: "The token endpoint https://login.test/oauth/token did not answer in time.",
    })

    expect(login.engineAuthorizations).toEqual([])
  })

  test("refuse a token endpoint whose URL holds a user, sending nothing", async () => {
    const login = new LoginService()

    expect(
      await login.read({ ...CREDENTIALS, tokenEndpoint: "https://user:pw@login.test/oauth/token" }),
    ).toMatchObject({
      name: "RuntimeError",
      failure: "misconfigured",
      message: expect.stringMatching(/^The token endpoint URL cannot be used: /) as unknown,
    })

    expect(login.tokenForms).toEqual([])
    expect(login.engineAuthorizations).toEqual([])
  })
})
