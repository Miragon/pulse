/**
 * TRANSPORT_CASES of @miragon/pulse-http through the server's Camunda 8 wire (c8-connection.ts),
 * called as c8-core calls its transport (a GET, a search as a POST that reads, a diagram as text,
 * a write through C8Writes with its body as text; the path values encoded into the path), against
 * the package's loopback engine of each case, and the cluster's own write cases beside them (sent
 * once, a 503 and a 504 never sent again, a long's every digit in the body, nothing sent on a
 * read-only connection); a write goes twice only in TRANSPORT_CASES' renewal after a 401, which
 * applied nothing. What the model would read (the failure in c8-errors.ts's words, through
 * c8-core's C8Failures or C8Writes) is the observation's text. A renewing credential is the client
 * credentials grant against a token endpoint of the test's own, which issues the case's tokens in
 * turn while the clock moves past a young token's age with each request to the cluster.
 */
import { describe, expect, it } from "vitest"
import {
  C8Failures,
  C8WriteError,
  C8Writes,
  type CamundaTransport,
  type CamundaWriteMethod,
} from "@miragon/pulse-c8-core"
import { HttpFailure, type Platform } from "@miragon/pulse-http"
import {
  type CaseCapability,
  type CaseConnection,
  caseFindings,
  casesFor,
  type CaseRequest,
  type Observed,
  pathOfCase,
  TRANSPORT_CASES,
  type TransportCase,
} from "@miragon/pulse-http/testing"
import { type CaseEngine, startCaseEngine } from "@miragon/pulse-http/testing/loopback"
import { type C8Auth, type C8Connection, createC8Connection } from "./c8-connection.js"
import { c8WordsOf } from "./c8-errors.js"

/**
 * What the server's Camunda 8 wire can express: Basic, a token the client credentials grant
 * renews, a read-only connection (a cluster's unless its profile says `"readOnly": false` on a
 * server with OAuth), a write, and a read the MCP request cancels. A cluster gets no fixed bearer
 * token and no caller's token.
 */
const SERVER_C8: readonly CaseCapability[] = ["basic", "renewal", "read-only", "cancel"]

const TOKEN_ENDPOINT = "http://token.c8-case.test/token"

/** Past the age of a young token, whose refusal earns no renewal (`EXPIRY.youngTokenMs`). */
const PAST_A_YOUNG_TOKEN_MS = 31_000

function authOf(connection: CaseConnection): C8Auth {
  const { credential } = connection
  switch (credential.type) {
    case "basic":
      return { type: "basic", username: credential.username, password: credential.password }
    case "renewable":
      return {
        type: "clientCredentials",
        tokenEndpoint: TOKEN_ENDPOINT,
        clientId: "pulse-case",
        clientSecret: "case-secret",
      }
    default:
      return { type: "none" }
  }
}

interface Exchange {
  status?: number
}

/**
 * The real `fetch` to the case's engine, the status of its last answer noted; the case's tokens
 * from a token endpoint of its own, one per request; the clock past a young token's age with each
 * request to the engine.
 */
function platformOf(kase: TransportCase, exchange: Exchange): Platform {
  const { credential } = kase.connection
  const tokens = credential.type === "renewable" ? [...credential.tokens] : []
  let now = 1_000_000
  return {
    now: () => now,
    fetch: async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url
      if (url === TOKEN_ENDPOINT) {
        const issued = { access_token: tokens.shift(), token_type: "Bearer", expires_in: 3600 }
        return Response.json(issued)
      }
      now += PAST_A_YOUNG_TOKEN_MS
      const response = await fetch(input, init)
      exchange.status = response.status
      return response
    },
  }
}

/** A write's method as c8-core names it: a case writes with POST, PUT or DELETE. */
function writeMethod(request: CaseRequest): CamundaWriteMethod {
  if (request.method === "GET") throw new Error("a write case never GETs")
  return request.method
}

/** The request of the case as c8-core would send it: a write through C8Writes, its body as text. */
function called(kase: TransportCase, c8: C8Connection, transport: CamundaTransport) {
  const { request } = kase
  const path = pathOfCase(request, (value) => encodeURIComponent(value))
  if (request.intent === "write") {
    return new C8Writes(transport, c8WordsOf(c8)).send({
      method: writeMethod(request),
      path,
      ...(request.body === undefined ? {} : { bodyText: request.body }),
      permission: "UPDATE_PROCESS_INSTANCE",
    })
  }
  if (request.body !== undefined) return transport.post(path, JSON.parse(request.body) as unknown)
  return request.expects === "json" ? transport.get(path) : transport.text(path)
}

/** A failure as the case reads it: the transport's reason, and what the model would read. */
function failed(error: unknown, transport: CamundaTransport, connection: C8Connection): Observed {
  const written = error instanceof C8WriteError ? error : undefined
  const cause = written === undefined ? error : written.cause
  if (!(cause instanceof HttpFailure)) throw error
  const { message, hint } =
    written ?? new C8Failures(transport, c8WordsOf(connection)).errorOf(cause)
  const { reason, status, mayHaveApplied } = cause
  return {
    outcome: reason,
    ...(status === undefined ? {} : { status }),
    mayHaveApplied,
    text: [message, hint].join("\n"),
  }
}

/** What the case observed, and the write's error where c8-core gave one. */
interface Outcome {
  readonly observed: Observed
  readonly written?: C8WriteError
}

async function observe(kase: TransportCase, engine: CaseEngine): Promise<Outcome> {
  const exchange: Exchange = {}
  const { connection } = kase
  const c8 = createC8Connection(
    { id: "case", baseUrl: `${engine.origin}${connection.root}` },
    authOf(connection),
    {
      timeoutMs: connection.timeoutMs,
      readOnly: connection.readOnly === true,
      ...(connection.maxAnswerBytes === undefined
        ? {}
        : { maxAnswerBytes: connection.maxAnswerBytes }),
    },
    platformOf(kase, exchange),
  )
  const transport = c8.transport(engine.callerSignal)
  try {
    const value = await called(kase, c8, transport)
    const text = typeof value === "string" ? value : JSON.stringify(value ?? null)
    return { observed: { outcome: "answered", ...exchange, text } }
  } catch (error) {
    const observed = failed(error, transport, c8)
    return error instanceof C8WriteError ? { observed, written: error } : { observed }
  }
}

/** Runs `kase` on a loopback engine of its own: what it observed and what the engine saw. */
async function run(kase: TransportCase): Promise<Outcome & { readonly findings: string[] }> {
  const engine = await startCaseEngine(kase)
  try {
    const outcome = await observe(kase, engine)
    return { ...outcome, findings: caseFindings(kase, outcome.observed, engine.seen) }
  } finally {
    await engine.close()
  }
}

/** The body of a cluster write, a long past 2^53 in it, as c8-core would send it. */
const LONG_BODY = '{"changeset":{"retries":1},"operationReference":9223372036854775807}'

/** A cluster write: a job's retries. */
const RETRIES: CaseRequest = {
  method: "PUT",
  path: "/jobs/{key}",
  values: { key: "2251799813685249" },
  intent: "write",
  body: LONG_BODY,
}

const LOOPBACK: CaseConnection = {
  endpoint: "loopback",
  root: "/v2",
  credential: { type: "none" },
  timeoutMs: 5_000,
}

/** A problem a cluster answers, as JSON. */
const problem = (status: number, title: string) => ({
  status,
  headers: { "Content-Type": "application/problem+json" },
  body: JSON.stringify({ status, title, detail: `${title} on the cluster` }),
})

/**
 * The cluster's own write cases, beside TRANSPORT_CASES: a write leaves once with its body as
 * written, a 503 or a 504 is never sent again (a second answer stands ready), and a read-only
 * connection sends nothing.
 */
const CLUSTER_WRITE_CASES: readonly TransportCase[] = [
  {
    name: "cluster-write-sent-once",
    about: "a cluster write leaves once, every digit of a long past 2^53 in its body",
    connection: LOOPBACK,
    request: RETRIES,
    answers: [{ status: 204 }],
    expect: { outcome: "answered", status: 204, sent: 1, bodies: [LONG_BODY] },
  },
  {
    name: "cluster-write-backpressure",
    about: "the cluster's own 503, its backpressure: the write is not sent again",
    connection: LOOPBACK,
    request: RETRIES,
    answers: [problem(503, "RESOURCE_EXHAUSTED"), { status: 204 }],
    expect: { outcome: "status", status: 503, mayHaveApplied: false, sent: 1 },
  },
  {
    name: "cluster-write-gateway-timeout",
    about: "a 504 leaves the outcome unknown: the write is not sent again",
    connection: LOOPBACK,
    request: RETRIES,
    answers: [problem(504, "DEADLINE_EXCEEDED"), { status: 204 }],
    expect: { outcome: "status", status: 504, mayHaveApplied: false, sent: 1 },
  },
  {
    name: "cluster-write-read-only",
    about: "a cluster whose profile takes no write refuses one before anything is sent",
    connection: { ...LOOPBACK, readOnly: true },
    request: RETRIES,
    answers: [{ status: 204 }],
    expect: { outcome: "refused-write", mayHaveApplied: false, sent: 0 },
  },
]

describe("the server's Camunda 8 wiring of the transport", () => {
  const expressed = casesFor(SERVER_C8)

  it("names the cases it leaves out: a fixed bearer token, the caller's token", () => {
    const left = TRANSPORT_CASES.filter((kase) => !expressed.includes(kase))
    expect(expressed.filter((kase) => kase.request.intent === "write").length).toBeGreaterThan(10)
    expect(left.map((kase) => kase.name)).toEqual([
      "unauthorized-bearer",
      "unauthorized-passthrough",
      "engine-text-echoes-secret-bearer",
      "token-line-break-inside",
      "token-line-break-trailing",
    ])
  })

  it.each(expressed.map((kase) => [kase.name, kase] as const))("passes %s", async (_name, kase) => {
    expect((await run(kase)).findings).toEqual([])
  })
})

describe("a cluster write on the server's wire", () => {
  it.each(CLUSTER_WRITE_CASES.map((kase) => [kase.name, kase] as const))(
    "passes %s",
    async (_name, kase) => {
      expect((await run(kase)).findings).toEqual([])
    },
  )

  it.each([
    ["cluster-write-backpressure", "engineFailure", false],
    ["cluster-write-gateway-timeout", "engineFailure", true],
    ["cluster-write-read-only", "unsupported", false],
  ] as const)("fails %s as c8-core decides: %s, may have applied %s", async (name, kind, may) => {
    const kase = CLUSTER_WRITE_CASES.find((each) => each.name === name)
    expect(kase).toBeDefined()
    const { written } = await run(kase ?? CLUSTER_WRITE_CASES[0])
    expect([written?.failure, written?.mayHaveApplied]).toEqual([kind, may])
  })
})
