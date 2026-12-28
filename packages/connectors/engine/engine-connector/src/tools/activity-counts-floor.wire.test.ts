import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { registerProcessNumberTools } from "./process-numbers.js"
import { ENGINE_FAILURE, WORLD, worldReply } from "./test-support/engine-world.js"
import {
  callTool,
  captureTools,
  registryFor,
  startFakeEngine,
  type FakeEngine,
  type RecordedRequest,
} from "./test-support/fake-engine.js"
import { overviewFeed } from "../data/route-feeds.js"
import { resolveEngine } from "../lib/engine/resolve-engine.js"
import type { ActivityCountsData } from "../data/activity-counts-data.js"

/**
 * `engine_activity_counts`' floor of 30 s on Camunda 7, on the wire: it keeps no answer that misses
 * an enrichment (the diagram, the newest incidents, a copy's root incident), and an answer over
 * counts kept from an earlier call names when the oldest of them was read and ages from there. A
 * cluster's: activity-counts.floors.test.ts.
 */

const NOW = Date.parse("2026-11-27T09:00:00.000Z")
const ARGS = { processDefinitionKey: WORLD.key }

const tools = captureTools(registerProcessNumberTools)

const engines: FakeEngine[] = []
afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

/** The world as one configured engine that fails the reads `broken` names, and the tool on it. */
async function countsEngine(broken: (request: RecordedRequest) => boolean = () => false) {
  const engine = await startFakeEngine({}, (request) =>
    broken(request) ? ENGINE_FAILURE : worldReply(request),
  )
  engines.push(engine)
  const registry = registryFor(engine)
  const config = tools.get("engine_activity_counts")
  if (!config) throw new Error("engine_activity_counts is not registered")
  const counts = (args: Record<string, unknown> = ARGS) =>
    callTool(config, registry, args) as Promise<ActivityCountsData>
  const overview = () =>
    overviewFeed.read({}, resolveEngine("fake", registry), {
      healthThresholds: DEFAULT_VERDICT_THRESHOLDS,
    })
  return { engine, counts, overview }
}

const at = (ms: number) => new Date(NOW + ms).toISOString()

/** The row of the activity the incident was raised at. */
const raising = (data: ActivityCountsData) =>
  data.activities.find((row) => row.activityId === WORLD.activityId)

/** The row of the call activity that holds a copy of that incident. */
const calling = (data: ActivityCountsData) =>
  data.activities.find((row) => row.activityId === WORLD.callActivityId)

const diagramOf = (definitionId: string) => `/process-definition/${definitionId}/xml`

/** An enrichment: its name, its read, what the answer shows of it and that read whole. */
type Part = readonly [
  name: string,
  read: (request: RecordedRequest) => boolean,
  shown: (data: ActivityCountsData) => string | null | undefined,
  whole: string,
]

describe("engine_activity_counts' floor on Camunda 7: no answer that misses a part", () => {
  it.each<Part>([
    [
      "the diagram",
      ({ path }) => path === diagramOf(WORLD.latestDefinitionId),
      (data) => raising(data)?.name,
      "Charge card",
    ],
    [
      "the newest incidents",
      ({ path, query }) => path === "/incident" && query.processDefinitionKeyIn === WORLD.key,
      (data) => raising(data)?.latestIncident?.message,
      "card declined",
    ],
    [
      "a copy's root incident",
      ({ path }) => path === `/incident/${WORLD.incidentId}`,
      (data) => calling(data)?.latestIncidentInCalledInstances?.message,
      "card declined",
    ],
  ])("reads %s again after its read failed, then keeps the answer", async (...part) => {
    const [, isRead, shown, whole] = part
    let failing = true
    const { engine, counts } = await countsEngine((request) => failing && isRead(request))

    expect(shown(await counts()) ?? null).toBeNull()
    failing = false
    const read = await counts()
    expect(shown(read)).toBe(whole)

    const sent = engine.requests.length
    expect(await counts()).toEqual(read)
    expect(engine.requests).toHaveLength(sent)
  })

  it("keeps an answer where only the diagram of a copy's root incident failed: it shows none", async () => {
    const { engine, counts } = await countsEngine(
      ({ path }) => path === diagramOf(WORLD.instanceDefinitionId),
    )
    const read = await counts()
    expect(raising(read)?.name).toBe("Charge card")
    expect(calling(read)?.latestIncidentInCalledInstances?.message).toBe("card declined")

    const sent = engine.requests.length
    expect(await counts()).toEqual(read)
    expect(engine.requests).toHaveLength(sent)
  })
})

describe("engine_activity_counts' floor on Camunda 7: one answer of what was asked", () => {
  it("answers alike whether the call names its engine or takes the only one", async () => {
    const { engine, counts } = await countsEngine()
    const read = await counts()

    const sent = engine.requests.length
    expect(await counts({ ...ARGS, engine: "fake" })).toEqual(read)
    expect(engine.requests).toHaveLength(sent)
  })
})

describe("engine_activity_counts' floor on Camunda 7: as old as its oldest read", () => {
  it("names and ages from a version's counts an earlier call read", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const { engine, counts } = await countsEngine()
    expect((await counts({ ...ARGS, version: 2 })).asOf).toBe(at(0))

    // The key's counts sum version 2's, 20 s old, and version 1's, read now.
    vi.setSystemTime(NOW + 20_000)
    expect((await counts()).asOf).toBe(at(0))

    vi.setSystemTime(NOW + 29_999)
    const sent = engine.requests.length
    await counts()
    expect(engine.requests).toHaveLength(sent)

    vi.setSystemTime(NOW + 30_000)
    expect((await counts()).asOf).toBe(at(30_000))
    expect(engine.requests.length).toBeGreaterThan(sent)
  })

  it("is no older for what chose its versions, nor for how long its caller has read the key", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const { engine, counts } = await countsEngine()
    const readsAt = async (ms: number, args?: Record<string, unknown>) => {
      vi.setSystemTime(NOW + ms)
      const sent = engine.requests.length
      await counts(args)
      return engine.requests.length > sent
    }
    // Version 1's call chose the versions of the caller's next 30 s; version 2's counts are its own.
    expect(await readsAt(0, { ...ARGS, version: 1 })).toBe(true)
    expect(await readsAt(20_000, { ...ARGS, version: 2 })).toBe(true)
    expect(await readsAt(49_999, { ...ARGS, version: 2 })).toBe(false)

    expect(await readsAt(50_000, { ...ARGS, version: 2 })).toBe(true)
    expect(await readsAt(79_999, { ...ARGS, version: 2 })).toBe(false)
  })

  it("names and ages from the statistics read that told which versions hold anything", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW })
    const { counts, overview } = await countsEngine()
    await overview()

    vi.setSystemTime(NOW + 20_000)
    expect((await counts()).asOf).toBe(at(0))
    vi.setSystemTime(NOW + 30_000)
    expect((await counts()).asOf).toBe(at(30_000))
  })
})
