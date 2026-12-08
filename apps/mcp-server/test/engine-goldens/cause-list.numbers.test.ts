import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"
import { bootServer, type BootedServer } from "../boot-server.js"
import { type FakeC8Cluster, startC8Cluster } from "./fake-c8-cluster.js"
import { NOW } from "./goldens.js"
import { type ClusterOperation, clusterAnswer } from "./medium-c8-routes.js"
import { MediumCluster } from "./medium-c8-world.js"
import { type MediumEngines, startMediumEngines } from "./medium-engines.js"
import { mediumRoutes } from "./medium-routes.js"
import { MediumWorld } from "./medium-world.js"

/**
 * The cause list past its read on both dialects (#671, slice S5): `engine_get_screen` of the kind
 * `causes` over the medium worlds of the request-count goldens, through the real app under the
 * goldens' clock, the Camunda 7 engine `shop` (medium-world.ts: 3,344 open root incidents of two
 * failures, a card declined at charge and a mail refused at notify, in 31 processes) and the
 * cluster `c8` (medium-c8-world.ts: the same world as a cluster holds it, and payment's outage past
 * 10,000 incidents of one masked message). Each answers by formula, so no recording is new: each
 * walk stops at its depth (2,000 on Camunda 7, 1,000 on a cluster, I1 (b)), its tens of groups are
 * lower bounds, and the process heads stay the engine screen's counts, a cluster's a lower bound
 * where it stopped counting; a cause counts its element and type as the engine does.
 */

let shop: MediumEngines
let c8: FakeC8Cluster
let server: BootedServer

beforeAll(async () => {
  for (const level of ["info", "warn", "log"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  vi.useFakeTimers({ toFake: ["Date"], now: NOW })
  const sent: ClusterOperation[] = []
  c8 = await startC8Cluster(
    clusterAnswer(new MediumCluster({ keys: 30, outage: true }), "c8", sent),
  )
  shop = await startMediumEngines({ shop: mediumRoutes(new MediumWorld({ keys: 30 })) })
  server = await bootServer({
    env: {
      ENGINE_BASE_URL: undefined,
      ENGINES_JSON: JSON.stringify({
        profiles: {
          shop: { url: shop.urlOf("shop"), flavor: "cibseven" },
          c8: c8.profile("ENGINE_SECRET_C8"),
        },
      }),
      ENGINE_SECRET_C8: "secret-of-c8",
      TZ: "UTC",
    },
  })
})

afterAll(async () => {
  await server?.close()
  await c8?.close()
  await shop?.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

interface Group {
  readonly bpmnProcessId: string
  readonly elementId: string
  readonly type: string
  readonly signature: string
  readonly count: number
  readonly countAtLeast?: true
}

interface Head {
  readonly bpmnProcessId: string
  readonly incidents: number
  readonly incidentsAtLeast?: true
  readonly read: number
}

interface Causes {
  readonly read: { limit: number; incidents: number; complete: boolean; olderBefore: string | null }
  readonly totals: { incidents: number; incidentsAtLeast?: true }
  readonly processes: readonly Head[]
  readonly groups: readonly Group[]
  readonly types: readonly string[]
  readonly cause?: { atElement: { count: number; atLeast?: true } | null; rows: unknown[] }
  readonly unread?: readonly string[]
}

const textOf = (result: unknown) =>
  ((result as { content?: Array<{ text?: string }> }).content ?? []).map((p) => p.text).join("")

/** The data of `engine_get_screen` with `args`; a failed call fails the test. */
async function screen<T>(args: Record<string, unknown>): Promise<T> {
  const result = await server.client.callTool({ name: "engine_get_screen", arguments: args })
  expect(result.isError, textOf(result)).not.toBe(true)
  return (JSON.parse(textOf(result)) as { data: T }).data
}

/** Each process's open root incidents as the engine screen counts them. */
async function screenCounts(engine: string) {
  const { processes } = await screen<{ processes: Head[] }>({ engine, screen: "engine" })
  return new Map(processes.map(({ bpmnProcessId, incidents }) => [bpmnProcessId, incidents]))
}

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

describe.each([
  ["the Camunda 7 engine", "shop", 2_000],
  ["the cluster", "c8", 1_000],
])("the cause list of %s", (_name, engine, depth) => {
  it("groups its newest open root incidents into tens of causes, each a lower bound where its walk stopped", async () => {
    const causes = await screen<Causes>({ engine, screen: "causes" })

    expect(causes.read).toMatchObject({ limit: depth, incidents: depth, complete: false })
    expect(causes.read.olderBefore).not.toBeNull()
    expect(causes.groups.length).toBeGreaterThanOrEqual(20)
    expect(causes.groups.every(({ countAtLeast }) => countAtLeast === true)).toBe(true)
    expect(sum(causes.groups.map(({ count }) => count))).toBe(depth)
    expect(sum(causes.processes.map(({ read }) => read))).toBe(depth)
  })

  it("heads its causes with the engine screen's counts, never a count of its read", async () => {
    const counts = await screenCounts(engine)
    const causes = await screen<Causes>({ engine, screen: "causes" })

    const counted = [...counts].filter(([, incidents]) => incidents > 0)
    expect(
      causes.processes.map(({ bpmnProcessId, incidents }) => [bpmnProcessId, incidents]),
    ).toEqual(expect.arrayContaining(counted))
    expect(causes.processes).toHaveLength(counted.length)
    expect(causes.totals.incidents).toBe(sum(counted.map(([, incidents]) => incidents)))
  })
})

describe("the cause list's numbers on each dialect", () => {
  it("on Camunda 7: exact heads, its incidents outside any process named, a cause counted exactly", async () => {
    const causes = await screen<Causes>({ engine: "shop", screen: "causes" })
    const [charge] = causes.groups.filter(({ elementId }) => elementId === "charge")
    const named = { elementId: charge?.elementId, type: charge?.type }

    const cause = await screen<Causes>({
      engine: "shop",
      screen: "causes",
      activityId: named.elementId,
      incidentType: named.type,
      messageSignature: charge?.signature,
    })
    const counted = await fetch(
      `${shop.urlOf("shop")}/incident/count?activityId=charge&incidentType=failedJob`,
    )

    expect(causes.totals).toStrictEqual({ processes: 31, incidents: 3_344, lastHour: 1 })
    expect(causes.unread).toStrictEqual(["outsideAnyProcess"])
    expect(causes.types).toStrictEqual(["failedExternalTask", "failedJob"])
    expect(cause.read).toMatchObject({ incidents: 2_000, complete: false })
    expect(cause.cause?.atElement).toStrictEqual(await counted.json())
    expect(cause.cause?.atElement?.count).toBeGreaterThan(2_000)
    expect(cause.cause?.rows).toHaveLength(50)
  })

  it("on a cluster: the outage's process past what it counts, a cause past its count a lower bound", async () => {
    const causes = await screen<Causes>({ engine: "c8", screen: "causes" })
    const payment = causes.processes.find(({ bpmnProcessId }) => bpmnProcessId === "payment")
    const [outage] = causes.groups.filter(({ bpmnProcessId }) => bpmnProcessId === "payment")

    const cause = await screen<Causes>({
      engine: "c8",
      screen: "causes",
      processDefinitionKey: "payment",
      activityId: outage?.elementId,
      incidentType: outage?.type,
      messageSignature: outage?.signature,
    })

    expect(payment).toMatchObject({ incidents: 10_000, incidentsAtLeast: true })
    expect(causes.totals).toMatchObject({ incidentsAtLeast: true })
    expect(causes.unread).toBeUndefined()
    expect(outage).toMatchObject({
      elementId: "charge",
      type: "JOB_NO_RETRIES",
      countAtLeast: true,
    })
    expect(cause.processes).toHaveLength(1)
    expect(cause.read.complete).toBe(false)
    expect(cause.cause?.atElement).toStrictEqual({ count: 10_000, atLeast: true })
    expect(cause.cause?.rows).toHaveLength(50)
  })
})
