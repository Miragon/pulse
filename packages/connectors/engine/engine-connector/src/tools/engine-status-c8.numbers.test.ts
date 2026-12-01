/**
 * The same numbers on every surface, `engine_status`'s half on a Camunda 8 cluster (#767, slice B6):
 * c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9
 * with its two open incidents) served on loopback, read by the tool over the server's own Camunda 8
 * wire at the recording's instant. It asks only what the recording answers and gives exactly the
 * JSON the recording expects of the whole cluster and of the named processes, and the status it
 * expects at the two thresholds on the world's edge (critical from the open root incidents it
 * counts, then from one more), beside which the web app's verdict feed gives its own
 * (verdict-data-c8.numbers.test.ts), the counterpart of Camunda 7's engine-status.numbers.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { c8StatusServer, statusOf } from "../lib/core-adapter/c8-status.test-support.js"

const { engine, asOf, byKey, expected } = C8_STATUS_ENGINE
let recorded: RecordedEngine

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(asOf) })
  recorded = await startRecordedEngine(C8_STATUS_ENGINE.answers)
})

afterEach(async () => {
  vi.useRealTimers()
  await recorded.close()
})

describe("engine_status over c8-core's recorded status engine", () => {
  it("asks only what the cluster answered and gives the JSON the recording expects", async () => {
    const server = c8StatusServer(engine, `${recorded.origin}/v2`)
    expect(await server.status()).toEqual(expected.engineStatus)
    expect(await server.status(byKey)).toEqual(expected.engineStatusByKey)
    expect(recorded.unanswered).toEqual([])
  })

  it.each(expected.atEdges.map((edge) => [edge.criticalIncidents, edge] as const))(
    "judges as the recording expects, critical from %i open root incidents on the world's edge",
    async (criticalIncidents, edge) => {
      const server = c8StatusServer(engine, `${recorded.origin}/v2`, criticalIncidents)
      expect(statusOf(await server.status())).toBe(edge.engineStatus)
      expect(recorded.unanswered).toEqual([])
    },
  )
})
