/**
 * Every variant of C8Failures.kindOf the CLI's wire can copy, through the whole path of a read of
 * a cluster (the CLI's client, the transport, c8-core's runtime and its failures, `clusterError`):
 * each keeps the code the CLI's wire gave it, so it exits as on Camunda 7, and each of c8-core's
 * own cases is CONFIG, exit 3. A reason the transport adds fails to compile in REASONS.
 */

import { C8Failures, C8Runtime } from "@miragon/pulse-c8-core"
import type { RuntimeFailure } from "@miragon/pulse-engine-core"
import { type FailureReason, type Http, HttpFailure } from "@miragon/pulse-http"
import { isSecretHeader } from "@miragon/pulse-profile"
import { describe, expect, it } from "vitest"
import { statisticsPastTheCap } from "../../../test/support/error-cases-c8.js"
import { CLUSTER_URL, fakeCluster } from "../../../test/support/fake-cluster.js"
import { noAuth } from "../../auth/none.js"
import type { ErrorCode, PulseCliError } from "../../errors.js"
import { type Client, createClient } from "../../http/client.js"
import { clusterError, wordsOf } from "./failures.js"
import { clusterTransport, failureOf } from "./transport.js"

const ROOT = CLUSTER_URL
const TARGET = { baseUrl: ROOT, headers: {} }
const ROOT_HINT = "The profile's url must be the REST root of the cluster and end in /v2."

/** The CLI's error of reading the cluster's version over `client`, and the kind c8-core gave it. */
async function versionFailure(client: Client) {
  const transport = clusterTransport(TARGET, client)
  const wire = await transport.get("/topology").catch((caught: unknown) => caught)
  const runtime = C8Runtime.over(transport, { wordsOf })
  const error = await runtime.describeEngine().catch((caught: unknown) => clusterError(caught))
  const fields = failureOf(wire)
  const kind = fields === undefined ? undefined : C8Failures.kindOf(fields)
  return { error: error as PulseCliError, kind }
}

const CLIENT = { url: ROOT, auth: noAuth(), timeoutMs: 300, now: Date.now, isSecretHeader }

/** A client over a cluster that answers every request with what `answer` makes. */
const over = (answer: () => Response) =>
  createClient({ ...CLIENT, fetch: () => Promise.resolve(answer()) })

/** A client whose transport fails every request with the transport's `reason`. */
function failingWith(reason: FailureReason): Client {
  const failed = new HttpFailure(reason, {
    method: "GET",
    target: `${ROOT}/topology`,
    mayHaveApplied: false,
    ...(reason === "redirect" ? { status: 302, location: "https://sso.example.com/login" } : {}),
  })
  const http = { root: ROOT, send: () => Promise.reject(failed) } as unknown as Http
  return { http, auth: noAuth(), timeoutMs: 300 }
}

/**
 * Each reason of the transport: the kind c8-core gives it, and the CLI's code and exit. The
 * CLI's connection caps no answer, answers every status itself and is never read-only, so too
 * large, a 401 or another status as a reason, an answer it reads no JSON from and a refused write
 * are a bug of pulse, as on Camunda 7 (INTERNAL, exit 1).
 */
const REASONS: Readonly<Record<FailureReason, readonly [RuntimeFailure, ErrorCode, number]>> = {
  unreachable: ["unreachable", "NETWORK", 8],
  dns: ["unreachable", "NETWORK", 8],
  tls: ["unreachable", "NETWORK", 8],
  deadline: ["unreachable", "TIMEOUT", 8],
  cancelled: ["unreachable", "TIMEOUT", 8],
  connection: ["unreachable", "NETWORK", 8],
  "too-large": ["unexpectedResponse", "INTERNAL", 1],
  redirect: ["misconfigured", "HTTP_REDIRECT", 3],
  unauthorized: ["unauthorized", "INTERNAL", 1],
  status: ["engineFailure", "INTERNAL", 1],
  "invalid-answer": ["unexpectedResponse", "INTERNAL", 1],
  "invalid-request": ["misconfigured", "USAGE", 2],
  "refused-write": ["misconfigured", "INTERNAL", 1],
  credential: ["misconfigured", "CONFIG", 3],
}

describe("a read of a cluster that got no answer, or never left", () => {
  it.each(Object.entries(REASONS))("%s keeps the wire's code", async (reason, expected) => {
    const { error, kind } = await versionFailure(failingWith(reason as FailureReason))
    expect([kind, error.code, error.exitCode]).toEqual(expected)
  })
})

const problem = (status: number, title: string, detail: string) => () =>
  new Response(JSON.stringify({ type: "about:blank", title, status, detail }), {
    status,
    headers: { "content-type": "application/problem+json" },
  })

const NO_STORAGE =
  "This endpoint requires a secondary storage, but none is set. Secondary storage can be configured using the 'camunda.data.secondary-storage.type' property."

describe("an error answer of a cluster", () => {
  it.each([
    [400, "engineFailure", "HTTP_CLIENT_ERROR", 6],
    [401, "unauthorized", "UNAUTHORIZED", 4],
    [403, "forbidden", "FORBIDDEN", 4],
    [404, "misconfigured", "NOT_FOUND", 5],
    [409, "engineFailure", "HTTP_CLIENT_ERROR", 6],
    [429, "engineFailure", "HTTP_CLIENT_ERROR", 6],
    [500, "engineFailure", "HTTP_SERVER_ERROR", 7],
    [503, "engineFailure", "HTTP_SERVER_ERROR", 7],
  ])("%i is %s and keeps the wire's %s, exit %i", async (status, kind, code, exitCode) => {
    const result = await versionFailure(over(problem(status, "TITLE", "what it says")))
    expect([result.kind, result.error.code, result.error.exitCode]).toEqual([kind, code, exitCode])
    expect(result.error.details.status).toBe(status)
  })

  it("is c8-core's: a 404 at a root without /v2 gets its hint", async () => {
    const { error } = await versionFailure(
      over(problem(404, "Not Found", "No endpoint GET /topology.")),
    )
    expect(error.message).toBe("HTTP 404 Not Found: No endpoint GET /topology.")
    expect(error.details.hint).toBe(ROOT_HINT)
  })

  it("is c8-core's own case, CONFIG, where a 403 names missing secondary storage", async () => {
    const { error, kind } = await versionFailure(over(problem(403, "FORBIDDEN", NO_STORAGE)))
    expect([kind, error.code, error.exitCode]).toEqual(["misconfigured", "CONFIG", 3])
    expect(error.message).toBe(
      "This cluster runs without secondary storage, so Pulse has nothing to read.",
    )
    expect(error.details.hint).toBe(
      "Pulse reads the cluster's search API, which needs secondary storage such as Elasticsearch, OpenSearch or a relational database.",
    )
  })
})

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } })
const topology = (body: unknown) => () => json(body)

describe("c8-core's own cases", () => {
  it("are CONFIG: a cluster below the version floor", async () => {
    const { error } = await versionFailure(over(topology({ gatewayVersion: "8.8.12" })))
    expect([error.code, error.exitCode]).toEqual(["CONFIG", 3])
    expect(error.message).toBe("Pulse reads Camunda 8.9 or newer. This cluster runs 8.8.12.")
    expect(error.details.hint).toBe(
      "pulse reads Camunda 8.9 and newer: point the URL (--url, PULSE_CLI_URL or the profile url) at such a cluster.",
    )
  })

  it("are CONFIG: an answer of another shape, and one that holds no JSON", async () => {
    const shape = await versionFailure(over(topology({ brokers: [] })))
    expect([shape.error.code, shape.error.exitCode]).toEqual(["CONFIG", 3])
    expect(shape.error.message).toMatch(/^The cluster's answer is not what pulse reads: /)
    const html = () => new Response("<html/>", { headers: { "content-type": "text/html" } })
    const text = await versionFailure(over(html))
    expect([text.error.code, text.error.message]).toEqual([
      "CONFIG",
      `The answer to GET ${ROOT}/topology is no JSON`,
    ])
  })

  it("are CONFIG: a read past the 10,000 rows c8-core reads at once", async () => {
    const { fetch } = fakeCluster(statisticsPastTheCap)
    const client = createClient({ ...CLIENT, fetch })
    const runtime = C8Runtime.over(clusterTransport(TARGET, client), { wordsOf })
    const error = clusterError(await runtime.listDefinitions().catch((caught: unknown) => caught))
    expect(error).toMatchObject({ code: "CONFIG", exitCode: 3 })
    expect((error as PulseCliError).message).toMatch(
      /more than 10,000 .*, more than Pulse reads at once\.$/,
    )
  })

  it("passes an error that is no failure of a read as it is", () => {
    const other = new Error("not a read")
    expect(clusterError(other)).toBe(other)
  })
})
