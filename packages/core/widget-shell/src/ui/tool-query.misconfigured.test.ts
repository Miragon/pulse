import { describe, expect, it } from "vitest"
import { createViewQueryClient } from "./tool-query.js"

/**
 * #576: an engine the server cannot read as it is set up (`misconfigured`, a URL that is no REST
 * API root first) is never retried on its own, so the view says so at once instead of loading
 * through TanStack's 1, 2 and 4 s; its Try again stays (`describe-error.misconfigured.test.ts`).
 */

const HINT =
  "No such endpoint: check that the engine URL points at the REST API root itself (e.g. http://localhost:8080/engine-rest)."
const WRONG_ROOTS = [
  `[404 NotFoundException] RESTEASY003210: Could not find resource for full path: http://engine/api/process-definition (engine prod). ${HINT}`,
  "[misconfigured] [404 Not Found] No message available (engine c8) The profile's url must be the REST root of the cluster and end in /v2.",
  "[misconfigured] Pulse reads Camunda 8.9 or newer. This cluster runs 8.8.12. (engine c8)",
]

describe("createViewQueryClient: a misconfigured engine (#576)", () => {
  const retry = createViewQueryClient().getDefaultOptions().queries?.retry
  if (typeof retry !== "function") throw new Error("expected a retry rule")

  it.each(WRONG_ROOTS)("never retries %s", (text) => {
    expect(retry(0, new Error(text))).toBe(false)
  })

  it("still retries an entry's 404 the engine names, as any other transient failure", () => {
    const gone = new Error(
      "[404 InvalidRequestException] Process instance with id x does not exist (engine p)",
    )
    expect([0, 2, 3].map((failures) => retry(failures, gone))).toEqual([true, true, false])
  })
})
