import { type FailureDetails, type FailureReason, HttpFailure } from "@miragon/pulse-http"
import { describe, expect, test } from "vitest"
import { C8Adapter } from "../../src/index.js"
import { HttpReasons } from "../../src/wire/http-reasons.js"
import { REST_URL } from "../support/fake-camunda-rest.js"

const TARGET = "http://camunda.test/v2/topology"
const MAY_HAVE_APPLIED =
  "The cluster may have applied the change, so check its state before you try again."

function failure(reason: FailureReason, details: Partial<FailureDetails> = {}): HttpFailure {
  return new HttpFailure(reason, {
    method: "GET",
    target: TARGET,
    mayHaveApplied: false,
    ...details,
  })
}

describe("the reasons of a failed request", () => {
  test.each<[FailureReason, Partial<FailureDetails>, object]>([
    [
      "unreachable",
      { code: "ECONNREFUSED" },
      { kind: "unread", message: `Cannot reach ${TARGET} (ECONNREFUSED)` },
    ],
    [
      "dns",
      { code: "ENOTFOUND" },
      {
        kind: "unread",
        message: `Cannot reach ${TARGET}: the host name does not resolve (ENOTFOUND)`,
        hint: "Check the host name in the cluster URL.",
      },
    ],
    [
      "tls",
      {},
      {
        kind: "unread",
        message: `Cannot reach ${TARGET}: the TLS handshake failed`,
        hint: expect.stringContaining("trusts the cluster's certificate") as unknown,
      },
    ],
    [
      "deadline",
      { limit: 60_000 },
      { kind: "unread", message: `${TARGET} did not answer within 60000 ms` },
    ],
    ["cancelled", {}, { kind: "unread", message: `The call to ${TARGET} was cancelled` }],
    [
      "connection",
      { code: "ECONNRESET" },
      {
        kind: "unread",
        message: `The connection to ${TARGET} failed (ECONNRESET)`,
        hint: expect.stringContaining("proxy, a VPN or a firewall") as unknown,
      },
    ],
    [
      "too-large",
      { limit: 67_108_864 },
      { kind: "unread", message: "the cluster answered with more than 67108864 bytes" },
    ],
    ["invalid-answer", {}, { kind: "unread", message: "the cluster answered no JSON" }],
    [
      "invalid-request",
      { code: "dot-segment" },
      { kind: "unread", message: `GET ${TARGET} cannot be sent (dot-segment)` },
    ],
    ["invalid-request", {}, { kind: "unread", message: `GET ${TARGET} cannot be sent` }],
    [
      "refused-write",
      {},
      {
        kind: "unread",
        message: `Read-only. This connection only reads, so Pulse did not send GET ${TARGET}.`,
      },
    ],
    ["credential", {}, { kind: "unread", message: `The credentials for ${TARGET} cannot be sent` }],
    [
      "unauthorized",
      { status: 401 },
      { kind: "answered", status: 401, message: "HTTP 401 Unauthorized" },
    ],
    ["status", {}, { kind: "answered", status: 0, message: "HTTP 0" }],
    [
      "status",
      {
        status: 503,
        answer: {
          status: 503,
          statusText: "Service Unavailable",
          contentType: "application/problem+json",
          headers: {},
          body: new TextEncoder().encode(
            JSON.stringify({ title: "Service Unavailable", detail: "The broker is down" }),
          ),
        },
      },
      {
        kind: "answered",
        status: 503,
        message: "HTTP 503 Service Unavailable: The broker is down",
        title: "Service Unavailable",
        detail: "The broker is down",
        redirect: false,
      },
    ],
    ["redirect", {}, { kind: "answered", status: 0, message: "HTTP 0", redirect: true }],
    [
      "redirect",
      { status: 307 },
      {
        kind: "answered",
        status: 307,
        message: "HTTP 307 Temporary Redirect",
        hint: expect.stringContaining("which ends in /v2") as unknown,
      },
    ],
  ])("words %s %j", (reason, details, expected) => {
    expect(HttpReasons.of(failure(reason, details))).toMatchObject(expected)
  })

  test.each<[FailureReason, Partial<FailureDetails>, string]>([
    ["deadline", { limit: 60_000 }, `${TARGET} did not answer within 60000 ms`],
    ["connection", { code: "ECONNRESET" }, `The connection to ${TARGET} failed (ECONNRESET)`],
    ["too-large", { limit: 67_108_864 }, "the cluster answered with more than 67108864 bytes"],
    ["invalid-answer", {}, "the cluster answered no JSON"],
  ])(
    "words a write that may have left, then failed by %s, as one that may have applied",
    (reason, details, words) => {
      const write = failure(reason, { method: "PATCH", mayHaveApplied: true, ...details })

      expect(HttpReasons.of(write)).toMatchObject({ message: `${words}. ${MAY_HAVE_APPLIED}` })
    },
  )

  test.each([
    [
      "a user name with a colon",
      { kind: "basic", username: "de:mo", password: "s3cret" },
      "The user name holds a colon, which basic authentication cannot send",
    ],
    [
      "a password with a line break",
      { kind: "basic", username: "demo", password: "s3\ncret" },
      "The user name or password holds a control character",
    ],
  ] as const)("refuse every call with %s, sending nothing", async (_name, credentials, message) => {
    const sent: unknown[] = []
    const runtime = new C8Adapter((input) => {
      sent.push(input)
      return Promise.resolve(Response.json({ gatewayVersion: "8.10.8" }))
    }).runtime({ endpoint: REST_URL, credentials })

    await expect(runtime.describeEngine()).rejects.toMatchObject({
      failure: "misconfigured",
      message,
    })
    expect(sent).toEqual([])
  })
})
