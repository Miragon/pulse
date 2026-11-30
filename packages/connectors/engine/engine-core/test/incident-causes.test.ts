import fc from "fast-check"
import { describe, expect, test } from "vitest"
import { ElementId, IncidentCauses } from "../src/index.js"

const { SIGNATURE_LENGTH } = IncidentCauses

function cockpitSignature025(message: string): string {
  if (!message) return ""
  return message
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, "<id>")
    .replace(/\b[0-9a-f]{16,}\b/g, "<id>")
    .replace(/'[^']*'/g, "'<v>'")
    .replace(/"[^"]*"/g, '"<v>"')
    .replace(/\b\d+\b/g, "<n>")
    .trim()
    .slice(0, 160)
}

const ENGINE_MESSAGE = fc
  .array(
    fc.oneof(
      fc.string({ maxLength: 12 }),
      fc.uuid(),
      fc.stringMatching(/^[0-9a-fA-F]{14,20}$/),
      fc.nat().map(String),
      fc.constantFrom("'", '"', " ", "\n\t", "-", ":", "${x}"),
    ),
    { maxLength: 40 },
  )
  .map((parts) => parts.join(""))

const WORKER_TRACE = [
  "java.lang.IllegalStateException: the worker failed for order 4711",
  "\tat io.miragon.shop.Worker.handle(Worker.java:42)",
  "Caused by: java.net.ConnectException: the card gateway is unreachable",
].join("\n")

describe("IncidentCauses.signature", () => {
  test.each([
    ["an empty message", "", ""],
    ["case and whitespace", "  Card\n\tDeclined  ", "card declined"],
    ["a UUID, in any case", "Job 6F2B8C3E-0F4A-11EF-A1B2-0242AC120002 failed", "job <id> failed"],
    ["a UUID inside a word", "job-6f2b8c3e-0f4a-11ef-a1b2-0242ac120002x", "job-<id>x"],
    ["a hex run of 16+ characters", "token 0123456789abcdef0 rejected", "token <id> rejected"],
    [
      "a hex run of exactly 16 characters",
      "token 0123456789abcdef rejected",
      "token <id> rejected",
    ],
    ["a hex run shorter than 16 characters", "commit deadbeef", "commit deadbeef"],
    ["a hex run inside a word", "x0123456789abcdef0 y", "x0123456789abcdef0 y"],
    ["a hex run that runs into a word", "0123456789abcdef0z y", "0123456789abcdef0z y"],
    [
      "single-quoted values",
      "Unknown property 'missingBean' on 'order'",
      "unknown property '<v>' on '<v>'",
    ],
    ["an empty single-quoted value", "key '' missing", "key '<v>' missing"],
    ["double-quoted values", 'No bean named "mailer" or "sender"', 'no bean named "<v>" or "<v>"'],
    ["an empty double-quoted value", 'key "" missing', 'key "<v>" missing'],
    ["whole numbers", "retried 12 times, 345 left", "retried <n> times, <n> left"],
    ["digits inside a word", "http2 error on node7", "http2 error on node7"],
    ["digits that run into a word", "3rd attempt", "3rd attempt"],
    [
      "a number in a quoted value, masked as the value",
      "Amount '250' exceeds 100",
      "amount '<v>' exceeds <n>",
    ],
    [
      "a worker's stack trace, its line numbers and ids masked",
      WORKER_TRACE,
      "java.lang.illegalstateexception: the worker failed for order <n> at io.miragon.shop.worker.handle(worker.java:<n>) caused by: java.net.connectexception: the car",
    ],
  ])("masks %s", (_, message, signature) => {
    expect(IncidentCauses.signature(message)).toBe(signature)
  })

  test(`cuts at ${SIGNATURE_LENGTH} characters after masking`, () => {
    expect(IncidentCauses.signature(`${"x".repeat(200)} 42`)).toBe("x".repeat(SIGNATURE_LENGTH))
    expect(IncidentCauses.signature(`${"y".repeat(158)} 4242`)).toBe(`${"y".repeat(158)} <`)
  })

  test("gives the value the cockpit gave, for every message", () => {
    fc.assert(
      fc.property(fc.oneof(ENGINE_MESSAGE, fc.string({ maxLength: 300 })), (message) => {
        expect(IncidentCauses.signature(message)).toBe(cockpitSignature025(message))
      }),
      { numRuns: 2000 },
    )
  })

  test("is stable below the cut: an uncut signature is its own signature", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 300 }), (message) => {
        const signature = IncidentCauses.signature(message)
        expect(signature.length).toBeLessThanOrEqual(SIGNATURE_LENGTH)
        if (signature.length < SIGNATURE_LENGTH) {
          expect(IncidentCauses.signature(signature)).toBe(signature)
        }
      }),
    )
  })
})

describe("IncidentCauses.of", () => {
  test("names the element, the engine's type and the signature, joined in the key", () => {
    expect(
      IncidentCauses.of({
        elementId: ElementId("book"),
        type: "failedJob",
        message: "Timeout calling 'svc-1' after 30 ms",
      }),
    ).toEqual({
      elementId: "book",
      type: "failedJob",
      signature: "timeout calling '<v>' after <n> ms",
      key: "book::failedJob::timeout calling '<v>' after <n> ms",
    })
  })

  test("gives one failure one cause and keeps another element, type or text apart", () => {
    const failure = { elementId: ElementId("Task"), type: "JOB_NO_RETRIES", message: WORKER_TRACE }
    const again = { ...failure, message: WORKER_TRACE.replace("4711", "4712") }
    const keyOf = (incident: typeof failure) => IncidentCauses.of(incident).key
    expect(keyOf(again)).toBe(keyOf(failure))
    expect(keyOf({ ...failure, elementId: ElementId("Other") })).not.toBe(keyOf(failure))
    expect(keyOf({ ...failure, type: "EXTRACT_VALUE_ERROR" })).not.toBe(keyOf(failure))
    expect(keyOf({ ...failure, message: "Card declined" })).not.toBe(keyOf(failure))
  })
})
