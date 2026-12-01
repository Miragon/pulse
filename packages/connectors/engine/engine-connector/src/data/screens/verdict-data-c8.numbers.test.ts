/**
 * The same numbers on every surface, the web app's verdict feed's half on a Camunda 8 cluster (#767,
 * slice B6): c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on
 * camunda/camunda:8.10.9) served on loopback, read by `engine_screen_verdict_data` over the
 * server's own Camunda 8 wire at the recording's instant. It asks only what the recording answers
 * and gives exactly the verdict the recording expects, which `engine_status` judges alike
 * (engine-status-c8.numbers.test.ts), by the default thresholds and at the two on the world's
 * edge, where an open incident counted once too often or not at all turns it; the counterpart of
 * Camunda 7's verdict-data.numbers.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { c8StatusServer, statusOf } from "../../lib/core-adapter/c8-status.test-support.js"

const { engine, asOf, expected } = C8_STATUS_ENGINE
let recorded: RecordedEngine

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(asOf) })
  recorded = await startRecordedEngine(C8_STATUS_ENGINE.answers)
})

afterEach(async () => {
  vi.useRealTimers()
  await recorded.close()
})

describe("the verdict feed over c8-core's recorded status engine", () => {
  it("asks only what the cluster answered and gives the verdict the recording expects", async () => {
    const verdict = await c8StatusServer(engine, `${recorded.origin}/v2`).verdict()
    expect(verdict).toEqual(expected.verdict)
    expect(statusOf(verdict)).toBe(statusOf(expected.engineStatus))
    expect(recorded.unanswered).toEqual([])
  })

  it.each(expected.atEdges.map((edge) => [edge.criticalIncidents, edge] as const))(
    "judges as the recording expects, critical from %i open root incidents on the world's edge",
    async (criticalIncidents, edge) => {
      const server = c8StatusServer(engine, `${recorded.origin}/v2`, criticalIncidents)
      expect(await server.verdict()).toEqual(edge.verdict)
      expect(statusOf(edge.verdict)).toBe(edge.engineStatus)
      expect(recorded.unanswered).toEqual([])
    },
  )
})
