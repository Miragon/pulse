/**
 * The Throughput's hour and the parts it does without (`readActivityThroughput`): its diagram, which
 * names the elements, and, where nothing started in the window, the two reads that tell whether the
 * engine records history. An answer that misses one is kept for no hour: the next open reads the
 * part again, and once it was read the hour holds.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import { ENGINE_FAILURE } from "../tools/test-support/engine-world.js"
import type { FakeReply } from "../tools/test-support/fake-engine.js"
import type { ActivityThroughputData } from "../view-models.js"
import { readActivityThroughput } from "./activity-throughput.js"
import {
  closeEngines,
  engineWith,
  HOUR,
  NOW,
  throughput,
  V2,
} from "./activity-throughput.test-support.js"

afterEach(async () => {
  vi.useRealTimers()
  await closeEngines()
})

const XML =
  '<definitions><process id="leasing"><userTask id="assess" name="Assess creditworthiness"/></process></definitions>'
const RUNNING = { body: [{ id: "pi-1" }] }

/** A part: its name, its read, that read's answer, what the view shows of it and that read whole. */
type Part = readonly [
  name: string,
  read: string,
  answer: FakeReply,
  shown: (data: ActivityThroughputData) => unknown,
  whole: unknown,
]

const NOTHING_STARTED = { started: () => 0 }

describe("the Throughput's hour: no answer that misses a part", () => {
  it.each<Part>([
    [
      "the diagram",
      `GET /process-definition/${V2}/xml`,
      { body: { id: V2, bpmn20Xml: XML } },
      (data) => data.activities[0]?.activityName,
      "Assess creditworthiness",
    ],
    [
      "whether an instance runs",
      "GET /process-instance",
      RUNNING,
      (data) => data.historyRecorded,
      true,
    ],
    [
      "whether the history holds it",
      "GET /history/process-instance",
      RUNNING,
      (data) => data.historyRecorded,
      true,
    ],
  ])("reads %s again after its read failed, then keeps the hour", async (...part) => {
    const [name, read, answer, shown, whole] = part
    let failing = true
    const { engine, client } = await engineWith(name === "the diagram" ? {} : NOTHING_STARTED, {
      "GET /process-instance": RUNNING,
      "GET /history/process-instance": RUNNING,
      [read]: () => (failing ? ENGINE_FAILURE : answer),
    })

    expect(shown(await throughput(client))).toBeNull()
    failing = false
    const healed = await throughput(client)
    expect(shown(healed)).toBe(whole)

    const sent = engine.requests.length
    expect(await throughput(client)).toEqual(healed)
    expect(engine.requests).toHaveLength(sent)
  })
})

describe("the Throughput's hour", () => {
  it("is each process's own", async () => {
    const { client } = await engineWith()
    const read = (key: string) => readActivityThroughput(client, { key }, NOW)

    expect((await read("leasing")).processDefinitionKey).toBe("leasing")
    expect((await read("policy")).processDefinitionKey).toBe("policy")
  })

  it("ends an hour after its read, and the next open reads the engine again", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const { engine, client } = await engineWith()
    await throughput(client)
    const sent = engine.requests.length

    vi.setSystemTime(NOW + HOUR - 1)
    await throughput(client)
    expect(engine.requests).toHaveLength(sent)

    vi.setSystemTime(NOW + HOUR)
    await throughput(client)
    expect(engine.requests.length).toBeGreaterThan(sent)
  })
})
