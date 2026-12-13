import { READ_FAILURE_TONES } from "@miragon/pulse-ui"
import { WebApiError } from "@miragon/pulse-widget-shell/widgets"
import { describe, expect, it } from "vitest"
import { isReadFailure, readFailureOf } from "./health-verdict.js"

/**
 * Why an engine's live state could not be read, in the kit's one name of a failed read
 * (`ReadFailure`, owner decision 2026-12-12): the landing's and the fleet view's rows, the
 * overview's hand-off and the web app's verdict read it.
 */
describe("readFailureOf", () => {
  it("names a refused profile, a refused login and its access apart from an engine that is down", () => {
    const failures = [
      '[ENGINE_PROFILE_REFUSED] Engine "locked" is configured, but its profile cannot be used.',
      "[unauthorized] [401 Unauthorized] Unauthorized (engine c8)",
      "[403 Forbidden] The engine refused the server's access (engine prod)",
      "[unreachable] connection to engine prod failed (engine prod)",
    ].map((text) => readFailureOf(new Error(text)))
    expect(failures).toEqual(["refused", "unauthorized", "forbidden", "unreachable"])
    expect(new Set(failures)).toEqual(new Set(Object.keys(READ_FAILURE_TONES)))
  })

  it("takes any other failure for an engine that did not answer as asked", () => {
    const failure = readFailureOf(new Error("[500] Internal Server Error (engine prod)"))
    expect(failure).toBe("unreachable")
  })

  it("is none for a page whose session ended: it reached no engine", () => {
    const ended = new WebApiError(401, { code: "signed_out", message: "No session." })
    expect(readFailureOf(ended)).toBeNull()
  })
})

describe("isReadFailure", () => {
  it("is each case of the kit's table and no other state of an engine's row", () => {
    for (const failure of Object.keys(READ_FAILURE_TONES)) expect(isReadFailure(failure)).toBe(true)
    for (const state of ["loading", "notLoaded", "empty", "unjudged", "healthy", "toString"]) {
      expect(isReadFailure(state), state).toBe(false)
    }
  })
})
