import type { RuntimeFailure } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { CamundaFailure, CamundaTransportReason } from "../../src/port/camunda-failure.js"
import { C8WriteFailures } from "../../src/writing/c8-write-failures.js"

function answered(status: number, title?: string): CamundaFailure {
  return { kind: "answered", status, title, detail: undefined, redirect: status < 400 }
}

function transport(
  reason: CamundaTransportReason,
  mayHaveApplied?: boolean,
  code?: string,
): CamundaFailure {
  return {
    kind: "transport",
    reason,
    code,
    ...(mayHaveApplied === undefined ? {} : { mayHaveApplied }),
  }
}

describe("the kind of a write's error answer", () => {
  test.each<[string, CamundaFailure, RuntimeFailure, boolean]>([
    ["a 400, an argument the cluster refuses", answered(400), "rejected", false],
    ["a 409, the wrong state", answered(409, "INVALID_STATE"), "rejected", false],
    ["a 404 that names the missing resource", answered(404, "NOT_FOUND"), "rejected", false],
    ["a 404 of another root", answered(404, "Not Found"), "misconfigured", false],
    ["a 401", answered(401), "unauthorized", false],
    ["a 403", answered(403, "FORBIDDEN"), "forbidden", false],
    ["a redirect, never followed", answered(302), "misconfigured", false],
    ["a 429 of a proxy", answered(429), "engineFailure", false],
    ["a 499", answered(499), "engineFailure", false],
    ["the cluster's backpressure", answered(503, "RESOURCE_EXHAUSTED"), "engineFailure", false],
    ["a partition it cannot reach", answered(503, "UNAVAILABLE"), "engineFailure", false],
    ["a 503 of a proxy, which has no title", answered(503), "engineFailure", true],
    ["a 503 in a proxy's own words", answered(503, "Service Unavailable"), "engineFailure", true],
    ["a 500", answered(500), "engineFailure", true],
    ["a 502 of a gateway", answered(502), "engineFailure", true],
    ["a 504, listeners past the request's time", answered(504), "engineFailure", true],
  ])("$0: $2, may have applied $3", (_about, failure, kind, mayHaveApplied) => {
    expect(C8WriteFailures.of(failure)).toEqual({ kind, mayHaveApplied })
  })
})

describe("the kind of a write that got no answer or never left", () => {
  test.each<[string, CamundaFailure, RuntimeFailure, boolean]>([
    ["refused by a connection that only reads", transport("refused-write"), "unsupported", false],
    ["cut by the deadline after it left", transport("deadline", true), "unreachable", true],
    ["a connection lost after it left", transport("connection", true), "unreachable", true],
    ["an answer past the cap", transport("too-large", true), "unexpectedResponse", true],
    ["an answer of no JSON", transport("invalid-answer", true), "unexpectedResponse", true],
    ["a closed port", transport("unreachable", false), "unreachable", false],
    ["lost, on a wire that says nothing of it", transport("connection"), "unreachable", true],
    ["cut, on a wire that says nothing of it", transport("deadline"), "unreachable", true],
    ["past the cap, on such a wire", transport("too-large"), "unexpectedResponse", true],
    ["of no JSON, on such a wire", transport("invalid-answer"), "unexpectedResponse", true],
    ["a closed port, on such a wire", transport("unreachable"), "unreachable", false],
    ["a name that does not resolve, on such a wire", transport("dns"), "unreachable", false],
    [
      "a key that cannot exist",
      transport("invalid-request", false, "dot-segment"),
      "rejected",
      false,
    ],
    ["a URL it cannot send", transport("invalid-request", false), "misconfigured", false],
  ])("$0: $2, may have applied $3", (_about, failure, kind, mayHaveApplied) => {
    expect(C8WriteFailures.of(failure)).toEqual({ kind, mayHaveApplied })
  })

  test("a token the endpoint refused: nothing left", () => {
    const token: CamundaFailure = {
      kind: "token",
      trouble: "forbidden",
      status: 403,
      code: undefined,
      problem: undefined,
      holdMs: 0,
      capBytes: undefined,
    }
    expect(C8WriteFailures.of(token)).toEqual({ kind: "forbidden", mayHaveApplied: false })
  })

  test("an error the wire copies no fields of: its outcome unknown", () => {
    expect(C8WriteFailures.of(undefined)).toEqual({
      kind: "unexpectedResponse",
      mayHaveApplied: true,
    })
  })
})
