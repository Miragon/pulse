import { describe, expect, it } from "vitest"
import { classifyError, describeError } from "./describe-error.js"

/**
 * A cluster's write as the engine module's contract tool answers it (#842 S6, the texts of the
 * server's error-path goldens `write-*`): one the contract refused in its target's state leads with
 * `[rejected]` (an incident the retry does not take, one no longer open, the cluster's 404 or 409),
 * worded as a refusal whose reason and way out are under Details, never "Something went wrong" with
 * a Try again that changes nothing; and one whose outcome is unknown carries c8-core's caveat ("The
 * cluster may have applied the change"), worded as the engine client's is: check first.
 */

const NOT_TAKEN =
  "[rejected] Incident 2251799813685387 (UNHANDLED_ERROR_EVENT) names no job without retries, so Pulse retried nothing. Fix its cause, then resolve it in Operate."
const CONFLICT =
  "[rejected] [409 INVALID_STATE] Expected to update retries for job with key '2251799813685388', but it is not failed (engine c8)"
const TIMEOUT =
  "[engineFailure] [504 DEADLINE_EXCEEDED] Expected to handle REST API request, but request timed out between gateway and broker (engine c8). The cluster may have applied the change, so check its state before you try again."

describe("describeError: a cluster's write", () => {
  it("a refusal in its target's state: the change refused, why and what instead under Details, en and de", () => {
    expect(describeError(NOT_TAKEN, "en")).toEqual({
      kind: "rejected",
      title: "The change was refused",
      hint: "You'll find why and what to do instead under Details.",
      details: NOT_TAKEN,
    })
    expect(describeError(new Error(CONFLICT), "de")).toEqual({
      kind: "rejected",
      title: "Die Änderung wurde abgelehnt (HTTP 409)",
      hint: "Warum und was du stattdessen tun kannst, findest du unter Details.",
      details: CONFLICT,
    })
  })

  it("is named only where the server leads with it, never where an engine's text quotes it", () => {
    expect(classifyError(`Worker said: ${NOT_TAKEN}`).kind).not.toBe("rejected")
    expect(classifyError(CONFLICT)).toMatchObject({ kind: "rejected", status: 409 })
  })

  it("an unknown outcome says it may have applied, never to try again at once", () => {
    const facts = classifyError(TIMEOUT)
    expect(facts).toMatchObject({ kind: "timeout", status: 504, mayHaveApplied: true })
    expect(facts.reason).toBe(
      "Expected to handle REST API request, but request timed out between gateway and broker",
    )
    expect(describeError(TIMEOUT, "en").hint).toBe(
      "It may have worked anyway. Check the current state before you try again.",
    )
    expect(describeError(TIMEOUT, "de").hint).toBe(
      "Vielleicht hat es trotzdem geklappt. Prüf den aktuellen Stand, bevor du es noch mal versuchst.",
    )
  })
})
