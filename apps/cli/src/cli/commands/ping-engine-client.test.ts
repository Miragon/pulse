/**
 * `pulse ping` on an engine of the Camunda 7 REST API with client credentials through `run()`
 * (#929): an engine that accepts only bearer tokens (CIB seven as an OAuth2 resource server, say)
 * gets the token of the client credentials grant, from the variables or a profile, as a cluster
 * does; the engine's 401 to that token names the engine and the token endpoint.
 */

import { describe, expect, it } from "vitest"
import {
  CLIENT_TOKEN_ENDPOINT,
  refusal,
  tokenReply,
} from "../../../test/support/client-credentials.js"
import { CONFIG_PATH, execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import { run } from "../run.js"

const SECRET = "reader-secret"
const ENGINE = "http://localhost:8080/engine-rest"

const ENGINE_ENV = {
  PULSE_CLI_AUTH: "clientCredentials",
  PULSE_CLI_OAUTH_TOKEN_ENDPOINT: CLIENT_TOKEN_ENDPOINT,
  PULSE_CLI_OAUTH_CLIENT_ID: "pulse-reader",
  PULSE_CLI_OAUTH_CLIENT_SECRET: SECRET,
  PULSE_CLI_OAUTH_AUDIENCE: "engine-rest",
}

interface Sent {
  readonly target: string
  readonly authorization: string | null
}

/** An engine that accepts `accepted` alone, and a token endpoint that answers with `token`. */
function bearerOnlyEngine(token: () => Response, accepted = "Bearer tok-1") {
  const forms: URLSearchParams[] = []
  const requests: Sent[] = []
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const request = new Request(input, init)
    if (request.url === CLIENT_TOKEN_ENDPOINT) {
      forms.push(new URLSearchParams(await request.text()))
      return token()
    }
    const authorization = request.headers.get("Authorization")
    requests.push({ target: new URL(request.url).pathname, authorization })
    if (authorization !== accepted) {
      return new Response(null, { status: 401, headers: { "WWW-Authenticate": "Bearer" } })
    }
    return new URL(request.url).pathname.endsWith("/version")
      ? Response.json({ version: "7.24.0" })
      : Response.json([{ name: "default" }])
  }
  return { fetch, forms, requests }
}

async function ping(
  world: ReturnType<typeof bearerOnlyEngine>,
  env: Record<string, string> = ENGINE_ENV,
  files: Record<string, string> = {},
) {
  const runtime = fakeRuntime({ fetch: world.fetch, env, files })
  return execute(run, ["ping", "-o", "json"], runtime)
}

function errorOf(stderr: string): Record<string, unknown> {
  const line = stderr.trim().split("\n").at(-1) ?? ""
  return (JSON.parse(line) as { error: Record<string, unknown> }).error
}

describe("pulse ping on an engine of the Camunda 7 REST API with client credentials", () => {
  it("asks the token endpoint with the secret in the form and reads the engine with the token", async () => {
    const world = bearerOnlyEngine(tokenReply("tok-1"))
    const result = await ping(world)
    expect(result).toMatchObject({ code: 0, stderr: "" })
    expect(JSON.parse(result.stdout)).toMatchObject({
      reachable: true,
      version: "7.24.0",
      engines: ["default"],
      auth: "clientCredentials",
    })
    expect(world.forms.map((form) => Object.fromEntries(form))).toEqual([
      {
        grant_type: "client_credentials",
        audience: "engine-rest",
        client_id: "pulse-reader",
        client_secret: SECRET,
      },
    ])
    expect(world.requests).toEqual([
      { target: "/engine-rest/version", authorization: "Bearer tok-1" },
      { target: "/engine-rest/engine", authorization: "Bearer tok-1" },
    ])
  })

  it("signs in with a cibseven profile's client and the variable that holds its secret", async () => {
    const auth = {
      type: "clientCredentials",
      tokenEndpoint: CLIENT_TOKEN_ENDPOINT,
      clientId: "pulse-reader",
      clientSecretEnv: "SEVEN_SECRET",
      scopes: ["api://engine-rest/.default"],
    }
    const profiles = { seven: { url: ENGINE, flavor: "cibseven", auth } }
    const world = bearerOnlyEngine(tokenReply("tok-1"))
    const result = await ping(
      world,
      { PULSE_CLI_PROFILE: "seven", SEVEN_SECRET: SECRET },
      {
        [CONFIG_PATH]: JSON.stringify({ profiles }),
      },
    )
    expect(result.code).toBe(0)
    expect(Object.fromEntries(world.forms[0]!)).toMatchObject({
      scope: "api://engine-rest/.default",
      client_secret: SECRET,
    })
  })

  it("names the engine, not a cluster, when it refuses the client's token", async () => {
    const world = bearerOnlyEngine(tokenReply("tok-1"), "Bearer another")
    const result = await ping(world)
    expect(result.code).toBe(4)
    expect(errorOf(result.stderr)).toMatchObject({ code: "UNAUTHORIZED" })
    expect(result.stderr).toContain(
      `The engine rejected the access token of client pulse-reader from ${CLIENT_TOKEN_ENDPOINT}.`,
    )
    expect(result.stderr).toContain("check that the engine trusts the issuer of that endpoint")
    expect(result.stderr).not.toContain(SECRET)
  })

  it("fails as on a cluster when the token endpoint refuses the client, sending nothing to the engine", async () => {
    const world = bearerOnlyEngine(refusal(401, "invalid_client"))
    const result = await ping(world)
    expect(result.code).toBe(4)
    expect(errorOf(result.stderr)).toMatchObject({ code: "UNAUTHORIZED" })
    expect(world.requests).toEqual([])
  })
})
