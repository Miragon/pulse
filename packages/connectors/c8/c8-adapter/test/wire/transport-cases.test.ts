import {
  C8WriteError,
  C8Writes,
  type CamundaWriteMethod,
  UnexpectedAnswerError,
} from "@miragon/pulse-c8-core"
import { CredentialError, HttpFailure } from "@miragon/pulse-http"
import {
  type CaseCapability,
  type CaseConnection,
  type CaseCredential,
  type CaseRequest,
  caseFindings,
  casesFor,
  type Observed,
  pathOfCase,
  TRANSPORT_CASES,
  type TransportCase,
} from "@miragon/pulse-http/testing"
import { startCaseEngine } from "@miragon/pulse-http/testing/loopback"
import type { AccessTokens, EngineCredentials } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test, vi } from "vitest"
import { ErrorTranslation } from "../../src/errors/error-translation.js"
import { CamundaHttp } from "../../src/rest/camunda-http.js"
import { CamundaRequestError } from "../../src/rest/camunda-request-error.js"
import { CamundaWire } from "../../src/wire/camunda-wire.js"
import { ClientCredentialsSources } from "../../src/wire/client-credentials-sources.js"
import type { WirePlatform } from "../../src/wire/wire-platform.js"

const ADAPTER: readonly CaseCapability[] = ["basic", "bearer", "renewal", "read-only"]
const TOKEN_ENDPOINT = "https://login.example.com/token"

const ADAPTER_DEADLINE_MS = 60_000
const CAP = "the adapter's cap is 64 MiB on every connection"

const DECIDED_OTHERWISE: Readonly<Record<string, string>> = {
  "too-large-response": CAP,
  "too-large-announced": CAP,
  "too-large-write": CAP,
}

const PLATFORM: WirePlatform = {
  send: (input, init) => fetch(input, init),
  now: () => Date.now(),
}

interface Exchange {
  status?: number
}

function renewing(tokens: readonly string[]): AccessTokens {
  let at = 0
  return {
    renewable: true,
    token: () => Promise.resolve(tokens[at]),
    rejected: (sent) => {
      const renews = sent === tokens[at] && at + 1 < tokens.length
      at += renews ? 1 : 0
      return Promise.resolve(renews)
    },
  }
}

function tokensOf(credential: CaseCredential): AccessTokens | undefined {
  if (credential.type === "renewable") {
    return renewing(credential.tokens)
  }
  return credential.type === "bearer"
    ? { ...renewing([credential.token]), renewable: false }
    : undefined
}

function credentialsOf(connection: CaseConnection): EngineCredentials {
  const { credential } = connection
  if (credential.type === "basic") {
    return { kind: "basic", username: credential.username, password: credential.password }
  }
  const tokens = tokensOf(credential)
  return tokens === undefined
    ? { kind: "none" }
    : { kind: "signedIn", tokens, tokenEndpoint: TOKEN_ENDPOINT }
}

function ownOutcome(error: Error): Pick<Observed, "outcome" | "status"> {
  if (error instanceof UnexpectedAnswerError) {
    return { outcome: "invalid-answer" }
  }
  if (error.cause instanceof CredentialError) {
    return { outcome: "credential" }
  }
  if (!(error instanceof CamundaRequestError) || error.fields.kind !== "answered") {
    throw error
  }
  const { status } = error.fields
  return { outcome: status === 401 ? "unauthorized" : "status", status }
}

function outcomeOf(error: Error): Pick<Observed, "outcome" | "status"> {
  if (error.cause instanceof HttpFailure) {
    const { reason, status } = error.cause
    return { outcome: reason, ...(status === undefined ? {} : { status }) }
  }
  return ownOutcome(error)
}

function failed(error: unknown): Observed {
  if (error instanceof C8WriteError && error.cause instanceof Error) {
    const { message, hint, mayHaveApplied } = error
    return { ...outcomeOf(error.cause), mayHaveApplied, text: [message, hint].join("\n") }
  }
  if (!(error instanceof Error)) {
    throw error
  }
  const hint = error instanceof CamundaRequestError ? error.hint : undefined
  return { ...outcomeOf(error), mayHaveApplied: false, text: [error.message, hint].join("\n") }
}

async function withCaseDeadline<T>(kase: TransportCase, attempt: () => Promise<T>): Promise<T> {
  const setTimer = globalThis.setTimeout
  const timers = vi.spyOn(globalThis, "setTimeout")
  timers.mockImplementation((handler, delay, ...args) =>
    setTimer(handler, delay === ADAPTER_DEADLINE_MS ? kase.connection.timeoutMs : delay, ...args),
  )
  try {
    return await attempt()
  } finally {
    timers.mockRestore()
  }
}

function writeMethod(request: CaseRequest): CamundaWriteMethod {
  if (request.method === "GET") {
    throw new Error("a write case never GETs")
  }
  return request.method
}

function called(kase: TransportCase, http: CamundaHttp): Promise<unknown> {
  const { request } = kase
  const path = pathOfCase(request, (value) => encodeURIComponent(value))
  if (request.intent === "write") {
    return new C8Writes(http, (error) => ErrorTranslation.wordsOf(error)).send({
      method: writeMethod(request),
      path,
      ...(request.body === undefined ? {} : { bodyText: request.body }),
      permission: "UPDATE_PROCESS_INSTANCE",
    })
  }
  if (request.body !== undefined) {
    return http.post(path, JSON.parse(request.body) as unknown)
  }
  return request.expects === "json" ? http.get(path) : http.text(path)
}

function httpOf(kase: TransportCase, origin: string, exchange: Exchange): CamundaHttp {
  const platform: WirePlatform = {
    ...PLATFORM,
    send: async (input, init) => {
      const response = await fetch(input, init)
      exchange.status = response.status
      return response
    },
  }
  const connection = {
    endpoint: `${origin}${kase.connection.root}`,
    credentials: credentialsOf(kase.connection),
  }
  const sources = new ClientCredentialsSources(platform)
  const writes = kase.connection.readOnly !== true
  return new CamundaHttp(CamundaWire.of(connection, sources, platform, writes))
}

async function observe(kase: TransportCase, origin: string): Promise<Observed> {
  const exchange: Exchange = {}
  const http = httpOf(kase, origin, exchange)
  try {
    const value = await withCaseDeadline(kase, () => called(kase, http))
    const text = typeof value === "string" ? value : JSON.stringify(value ?? null)
    return { outcome: "answered", ...exchange, text }
  } catch (error: unknown) {
    return failed(error)
  }
}

describe("the C8 adapter's wiring of the transport", () => {
  const expressed = casesFor(ADAPTER).filter((kase) => !Object.hasOwn(DECIDED_OTHERWISE, kase.name))

  test("names the cases it leaves out: a caller's abort, its fixed cap, a caller's own token", () => {
    const left = TRANSPORT_CASES.filter((kase) => !expressed.includes(kase))
    expect(expressed.filter((kase) => kase.request.intent === "write").length).toBeGreaterThan(5)
    expect(left.map((kase) => kase.name)).toEqual([
      "cancelled-by-the-caller",
      "cancel-of-a-write-ignored",
      "too-large-response",
      "too-large-announced",
      "too-large-write",
      "unauthorized-passthrough",
    ])
  })

  test.each(expressed.map((kase) => [kase.name, kase] as const))(
    "passes %s",
    async (_name, kase) => {
      const engine = await startCaseEngine(kase)
      try {
        const observed = await observe(kase, engine.origin)
        expect(caseFindings(kase, observed, engine.seen)).toEqual([])
      } finally {
        await engine.close()
      }
    },
  )
})
