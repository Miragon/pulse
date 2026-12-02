import { describe, expect, it } from "vitest"
import { capsOf } from "./request-counts-c8-caps.js"

/**
 * What an answer shows of a cap, as the request-count golden of Camunda 8 holds it per call
 * (request-counts-c8-caps.ts): every lower bound, undivided container, cut, truncation and last
 * hour counted past its scan, at any depth, each named once; a flag that is false, an empty cut and
 * a last hour within its scan none.
 */

describe("the caps an answer shows", () => {
  it("names each cap at any depth, once and sorted", () => {
    const answer = {
      incidentCountAtLeast: true,
      rows: [{ atLeast: true, undivided: true }, { atLeast: true }],
      detail: { variablesCut: true, truncated: ["incidents: 1000 of at least 13344 loaded"] },
      screen: { cut: ["path", "incidents"] },
      cause: { lastHourCount: 1502, scannedIncidentCount: 1000 },
    }
    expect(capsOf(JSON.stringify(answer))).toEqual([
      "atLeast",
      "cut path, incidents",
      "incidentCountAtLeast",
      "lastHourCount past scannedIncidentCount",
      "truncated",
      "undivided",
      "variablesCut",
    ])
  })

  it("names none where the answer stops at no cap", () => {
    const answer = {
      incidentCountAtLeast: false,
      undivided: false,
      cut: [],
      truncated: false,
      variable: { truncated: [] },
      cause: { lastHourCount: 13, scannedIncidentCount: 1000 },
      atLeastOnce: true,
      count: 10_000,
    }
    expect(capsOf(JSON.stringify(answer))).toEqual([])
  })
})
