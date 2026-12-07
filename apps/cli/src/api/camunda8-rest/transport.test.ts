/**
 * The cluster's transport over the CLI's client: what each request carries (its root, Accept,
 * the extra headers, a read's intent, a search's JSON body), JSON read losslessly, a diagram's
 * text, an error answer as the CLI's error of its status with the RFC 9457 problem kept for
 * c8-core, and the fields `failureOf` copies of every failure of the wire.
 */

import { isSecretHeader } from "@miragon/pulse-profile"
import { describe, expect, it } from "vitest"
import { fakeFetch } from "../../../test/support/http-client.js"
import { basicAuth } from "../../auth/basic.js"
import { noAuth } from "../../auth/none.js"
import type { AuthProvider } from "../../auth/types.js"
import { PulseCliError } from "../../errors.js"
import { createClient } from "../../http/client.js"
import { ClusterAnswerError } from "./answers.js"
import { clusterTransport, failureOf, UnreadableAnswerError } from "./transport.js"

const ROOT = "https://cluster.example.com/v2"
const HEADERS = { "X-Tenant": "acme" }

function transportOver(
  outcomes: Parameters<typeof fakeFetch>,
  auth: AuthProvider = noAuth(),
  headers: Readonly<Record<string, string>> = HEADERS,
) {
  const { fetch, calls } = fakeFetch(...outcomes)
  const client = createClient({
    url: ROOT,
    fetch,
    auth,
    timeoutMs: 300,
    now: Date.now,
    isSecretHeader,
  })
  return { transport: clusterTransport({ baseUrl: ROOT, headers }, client), calls }
}

const answer = (status: number, body: string, type = "application/json") =>
  new Response(body, { status, headers: { "content-type": type } })

const problem = (status: number, title: string, detail: string) =>
  answer(
    status,
    JSON.stringify({ type: "about:blank", title, status, detail, instance: "/v2/topology" }),
    "application/problem+json",
  )

describe("a request to the cluster", () => {
  it("goes below its root with the extra headers, a GET for JSON", async () => {
    const { transport, calls } = transportOver([answer(200, '{"gatewayVersion":"8.9.28"}')])
    expect(await transport.get("/topology")).toEqual({ gatewayVersion: "8.9.28" })
    expect(calls.map((call) => [call.init.method, call.url])).toEqual([["GET", `${ROOT}/topology`]])
    expect(calls[0]?.headers).toMatchObject({ accept: "application/json", "x-tenant": "acme" })
  })

  it("sends a search as a POST with its JSON body, which reads", async () => {
    const { transport, calls } = transportOver([answer(200, '{"items":[]}')])
    expect(await transport.post("/jobs/search", { filter: { retries: { $lte: 0 } } })).toEqual({
      items: [],
    })
    expect(calls[0]?.init.body).toBe('{"filter":{"retries":{"$lte":0}}}')
    expect(calls[0]?.headers).toMatchObject({ "content-type": "application/json" })
    expect(transport.request("POST", "/jobs/search")).toMatchObject({ intent: "read" })
  })

  it("keeps every digit of an integer beyond 2^53, as c8-core reads a key", async () => {
    const { transport } = transportOver([answer(200, '{"key":9007199254740993,"n":7}')])
    expect(await transport.get("/process-instances/9007199254740993")).toEqual({
      key: "9007199254740993",
      n: 7,
    })
  })

  it("reads a diagram as text", async () => {
    const { transport, calls } = transportOver([answer(200, "<definitions/>", "text/xml")])
    expect(await transport.text("/process-definitions/1/xml")).toBe("<definitions/>")
    expect(calls[0]?.headers).toMatchObject({ accept: "text/xml, application/json" })
  })

  it("fails a 2xx answer that holds no JSON as an answer of another shape", async () => {
    const { transport } = transportOver([answer(200, "<html>Sign in</html>", "text/html")])
    const error = await transport.get("/topology").catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(UnreadableAnswerError)
    expect(failureOf(error)).toEqual({
      kind: "transport",
      reason: "invalid-answer",
      code: undefined,
    })
  })
})

describe("an error answer of the cluster", () => {
  it("is the CLI's error of its status, the problem's title and detail kept for c8-core", async () => {
    const { transport } = transportOver([
      problem(404, "NOT_FOUND", "Process Instance with key '7' not found"),
    ])
    const error = await transport.get("/process-instances/7").catch((caught: unknown) => caught)
    expect(error).toBeInstanceOf(ClusterAnswerError)
    const cli = error as ClusterAnswerError
    expect([cli.code, cli.exitCode, cli.message]).toEqual([
      "NOT_FOUND",
      5,
      "HTTP 404 Not Found: Process Instance with key '7' not found",
    ])
    expect(failureOf(error)).toEqual({
      kind: "answered",
      status: 404,
      title: "NOT_FOUND",
      detail: "Process Instance with key '7' not found",
      redirect: false,
    })
  })

  it.each([
    [400, "HTTP_CLIENT_ERROR", 6],
    [401, "UNAUTHORIZED", 4],
    [403, "FORBIDDEN", 4],
    [409, "HTTP_CLIENT_ERROR", 6],
    [500, "HTTP_SERVER_ERROR", 7],
    [503, "HTTP_SERVER_ERROR", 7],
  ])("answers %i with %s, exit %i", async (status, code, exitCode) => {
    const { transport } = transportOver([problem(status, "TITLE", "what the cluster says")])
    const error = (await transport
      .get("/topology")
      .catch((caught: unknown) => caught)) as PulseCliError
    expect([error.code, error.exitCode]).toEqual([code, exitCode])
  })

  it("cuts a long detail after 500 characters in the message, on one line for c8-core", async () => {
    const detail = `first line\n${"x".repeat(600)}`
    const { transport } = transportOver([problem(500, "INTERNAL_SERVER_ERROR", detail)])
    const error = (await transport
      .get("/topology")
      .catch((caught: unknown) => caught)) as ClusterAnswerError
    expect(error.message).toBe(`HTTP 500 Internal Server Error: ${detail.slice(0, 500)}…`)
    expect(error.fields.detail).toBe(`first line ${"x".repeat(489)}…`)
  })

  it("hints at the sign-in: the user Basic sent, the ways to sign in when none was sent", async () => {
    const basic = basicAuth({
      type: "basic",
      username: "demo",
      password: "demo-secret",
      sources: { username: "env", password: "env" },
    })
    const { transport } = transportOver([problem(401, "Unauthorized", "Unauthorized")], basic)
    const rejected = await transport.get("/topology").catch((caught: unknown) => caught)
    expect((rejected as PulseCliError).details.hint).toMatch(
      /^The cluster rejected the credentials of user demo \(source: env\)/,
    )
    const { transport: open } = transportOver([answer(401, "")])
    const none = await open.get("/topology").catch((caught: unknown) => caught)
    expect((none as PulseCliError).details.hint).toMatch(
      /^The cluster requires authentication and pulse sent no credentials\. Sign in with Basic auth/,
    )
  })

  it("hints at a header the cluster rejected, and at the grant a 403 lacks", async () => {
    const header = { Authorization: "Bearer from-a-header" }
    const { transport } = transportOver([answer(401, "")], noAuth(), header)
    const rejected = await transport.get("/topology").catch((caught: unknown) => caught)
    expect((rejected as PulseCliError).details.hint).toMatch(
      /^The cluster rejected the Authorization header of -H, PULSE_CLI_HEADERS or the profile headers/,
    )
    const { transport: refused } = transportOver([problem(403, "FORBIDDEN", "Unauthorized")])
    const forbidden = await refused.get("/topology").catch((caught: unknown) => caught)
    expect((forbidden as PulseCliError).details.hint).toBe(
      "The cluster knows the client, but the client lacks the authorization for this read: grant it the read of the cluster's resources.",
    )
  })
})

describe("the fields of a failure of the wire", () => {
  it("copy a redirect as an answer c8-core reads as one", async () => {
    const redirect = new Response(null, { status: 302, headers: { location: "https://sso/login" } })
    const { transport } = transportOver([redirect])
    const error = await transport.get("/topology").catch((caught: unknown) => caught)
    expect((error as PulseCliError).code).toBe("HTTP_REDIRECT")
    expect(failureOf(error)).toEqual({
      kind: "answered",
      status: 302,
      title: undefined,
      detail: undefined,
      redirect: true,
    })
  })

  it("copy a request without an answer by the transport's reason and code", async () => {
    const refused = Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" })
    const { transport } = transportOver([new TypeError("fetch failed", { cause: refused })])
    const error = await transport.get("/topology").catch((caught: unknown) => caught)
    expect((error as PulseCliError).code).toBe("NETWORK")
    expect(failureOf(error)).toEqual({
      kind: "transport",
      reason: "unreachable",
      code: "ECONNREFUSED",
    })
  })

  it("copy no field of an error that is not the wire's", () => {
    expect(failureOf(new Error("a reader's own"))).toBeUndefined()
    expect(failureOf(new PulseCliError("CONFIG", "a configuration's"))).toBeUndefined()
  })
})
