import { describe, expect, it } from "vitest"
import { classifyError, describeError, isPermanentError } from "./describe-error.js"

/**
 * #576 item 1: a 404 from a URL that is no REST API root reads as an engine the server cannot read
 * as it is set up, never as an entry that no longer exists. The server's own texts, as its feeds
 * hand them to a view: Camunda 7's hint after the engine id it appends (engine-connector's
 * engine-error.ts), and the engine contract's failure leading a read's text, on a Camunda 8 cluster
 * (`contractToolError`) and on Camunda 7 alike.
 */

const HINT =
  "No such endpoint: check that the engine URL points at the REST API root itself (e.g. http://localhost:8080/engine-rest)."
/** A servlet container's error page: no exception type. */
const C7_PAGE = `[404] <!doctype html><html><head><title>HTTP Status 404 – Not Found</title></head></html> (engine prod). ${HINT}`
/** The REST API's own refusal of a path it does not serve. */
const C7_PATH = `[404 NotFoundException] RESTEASY003210: Could not find resource for full path: http://engine/api/process-definition (engine prod). ${HINT}`
const C7_CONTRACT = `[misconfigured] ${C7_PATH}`
const C8_ROOT =
  "[misconfigured] [404 Not Found] No message available (engine c8) The profile's url must be the REST root of the cluster and end in /v2."
const C8_FLOOR =
  "[misconfigured] Pulse reads Camunda 8.9 or newer. This cluster runs 8.8.12. (engine c8)"
const C8_STORAGE =
  "[misconfigured] This cluster runs without secondary storage, so Pulse has nothing to read. (engine c8) Pulse reads the cluster's search API, which needs secondary storage such as Elasticsearch, OpenSearch or a relational database."

const MISCONFIGURED_HINT =
  "You'll find what to change under Details. Ask whoever runs this server or the engine to fix it."
const MISCONFIGURED_HINT_DE =
  "Was zu ändern ist, findest du unter Details. Bitte die Person, die den Server oder die Engine betreibt, das zu korrigieren."

describe("describeError: a misconfigured engine (#576)", () => {
  it.each([
    ["a servlet container's 404 page", C7_PAGE, "prod"],
    ["the REST API's NotFoundException", C7_PATH, "prod"],
    ["the same through the engine contract", C7_CONTRACT, "prod"],
    ["a cluster's REST root that is none", C8_ROOT, "c8"],
  ])("%s reads as a misconfigured engine, the fix under Details", (_, text, engine) => {
    expect(describeError(new Error(text), "en")).toEqual({
      kind: "misconfigured",
      title: `Engine ${engine} is misconfigured (HTTP 404)`,
      hint: MISCONFIGURED_HINT,
      details: text,
    })
    expect(describeError(new Error(text), "de")).toMatchObject({
      title: `Die Engine ${engine} ist falsch eingerichtet (HTTP 404)`,
      hint: MISCONFIGURED_HINT_DE,
    })
  })

  // The hint names no URL or profile: a cluster's version or storage is the engine's to fix.
  it.each([
    ["a cluster below Pulse's version", C8_FLOOR],
    ["a cluster without secondary storage", C8_STORAGE],
  ])("%s: no status where the failure carries none, a hint that fits it", (_, text) => {
    expect(describeError(text, "en")).toEqual({
      kind: "misconfigured",
      title: "Engine c8 is misconfigured",
      hint: MISCONFIGURED_HINT,
      details: text,
    })
    expect(describeError(text, "de")).toMatchObject({
      title: "Die Engine c8 ist falsch eingerichtet",
      hint: MISCONFIGURED_HINT_DE,
    })
  })

  // A fixed profile reads anew: Try again stays, as on the web app's cluster problems.
  it("keeps Try again: whoever runs the server fixes it, then a read goes through", () => {
    for (const text of [C7_PAGE, C8_ROOT]) expect(isPermanentError(new Error(text))).toBe(false)
  })

  it("an entry the engine names missing still no longer exists", () => {
    const gone =
      "[404 InvalidRequestException] Process instance with id x does not exist (engine p)"
    expect(describeError(gone, "en")).toMatchObject({
      kind: "notFound",
      title: "This entry no longer exists",
    })
  })

  it("an engine's text that quotes the server's words is none: both are anchored", () => {
    // The hint only after the engine id the server appends, the code only where it leads.
    expect(classifyError(`[404 InvalidRequestException] ${HINT} (engine p)`).kind).toBe("notFound")
    expect(classifyError("[500 X] Script failed on [misconfigured] (engine p)").kind).toBe("failed")
  })
})
