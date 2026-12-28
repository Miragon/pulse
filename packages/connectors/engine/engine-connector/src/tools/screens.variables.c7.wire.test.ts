/**
 * Camunda 7's guard of a list by variable conditions on the server's own wire (#980), through
 * `engine_get_screen` with `screen` `instances` over a loopback engine: the conditions reach the
 * history's search and counts in the engine's words, for a version and for a process; a count asks
 * first whether the history holds a row past c7-core's `VARIABLE_COUNT_MOST`, and where it does
 * the count is that cap as a lower bound with no count sent, else the history's count; a list by
 * conditions reads in its engine's turn, one at a time whoever asks, while a list without them
 * passes; a list without conditions asks no row past the cap.
 */

import { setTimeout } from "node:timers/promises"
import { VARIABLE_COUNT_MOST } from "@miragon/pulse-c7-core/runtime"
import type { InstanceListData, ProcessInstanceListData } from "@miragon/pulse-screens"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { ScreenFormData } from "../data/json-forms.js"
import type { EngineRegistry } from "../lib/engine/resolve-engine.js"
import { registerScreenTools } from "./screens.js"
import {
  callTool,
  captureTools,
  type FakeEngine,
  type FakeReply,
  type RecordedRequest,
  registryFor,
  startFakeEngine,
} from "./test-support/fake-engine.js"

const tools = captureTools(registerScreenTools)

const engines: FakeEngine[] = []
afterEach(async () => {
  await Promise.all(engines.splice(0).map((engine) => engine.close()))
})

const VERSION = "order:3:a1"

const ROW = {
  id: "pi-1",
  processDefinitionId: VERSION,
  processDefinitionKey: "order",
  processDefinitionVersion: 3,
  state: "ACTIVE",
  startTime: "2026-12-01T10:00:00.000+0000",
}

const STATISTICS = [
  {
    id: VERSION,
    instances: 3,
    failedJobs: 0,
    incidents: [],
    definition: { id: VERSION, key: "order", version: 3, name: "Order", resource: "order.bpmn" },
  },
]

/** Whether a request is the row a count asks for past the cap. */
const isProbe = (request: RecordedRequest) =>
  request.path === "/history/process-instance" &&
  request.query.firstResult === String(VARIABLE_COUNT_MOST)

/** The value of a request's first variable condition, where its body names one. */
const valueOf = (request: RecordedRequest) =>
  (request.body as { variables?: { value?: unknown }[] } | undefined)?.variables?.[0]?.value

/**
 * The engine: a history whose rows past the cap exist where `past`, every count `counted`, no
 * instance with an incident; `hold` may keep a probe's answer back.
 */
function answers({
  past,
  counted = 12,
  hold,
}: {
  readonly past: boolean
  readonly counted?: number
  readonly hold?: (request: RecordedRequest) => Promise<void>
}) {
  return async (request: RecordedRequest): Promise<FakeReply> => {
    if (isProbe(request)) {
      await hold?.(request)
      return { body: past ? [ROW] : [] }
    }
    if (request.path === "/history/process-instance/count") return { body: { count: counted } }
    if (request.path.endsWith("/count")) return { body: { count: 0 } }
    if (request.path === "/process-definition/statistics") return { body: STATISTICS }
    return { body: [] }
  }
}

async function c7Engine(answer: ReturnType<typeof answers>) {
  const engine = await startFakeEngine({}, answer)
  engines.push(engine)
  const registry: EngineRegistry = registryFor(engine)
  const config = tools.get("engine_get_screen")
  if (!config) throw new Error("engine_get_screen is not registered")
  const list = async <Data>(args: Record<string, unknown>) => {
    const form = (await callTool(config, registry, {
      screen: "instances",
      scope: "all",
      ...args,
    })) as ScreenFormData
    return form.data as Data
  }
  return { engine, list }
}

const sentOf = (requests: readonly RecordedRequest[]) =>
  requests.map(({ method, path, query }) =>
    [method, path, query.firstResult, query.maxResults].filter(Boolean).join(" "),
  )

const ORDER_ID = [{ name: "orderId", operator: "equals", value: "1001" }]

const BY_ORDER_ID = [{ name: "orderId", operator: "eq", value: 1001 }]

describe("engine_get_screen's Camunda 7 list by variable conditions, counted", () => {
  it("counts the cap as a lower bound where the history holds a row past it, sending no count", async () => {
    const { engine, list } = await c7Engine(answers({ past: true }))

    const data = await list<InstanceListData>({ processDefinitionId: VERSION, variables: ORDER_ID })

    expect(data.counts).toStrictEqual({
      running: VARIABLE_COUNT_MOST,
      withIncident: 0,
      ended: VARIABLE_COUNT_MOST,
      all: 2 * VARIABLE_COUNT_MOST,
      atLeast: ["running", "ended", "all"],
    })
    const history = engine.requests.filter((request) => request.path.startsWith("/history/"))
    expect(sentOf(history).sort()).toStrictEqual([
      "POST /history/process-instance 0 51",
      `POST /history/process-instance ${String(VARIABLE_COUNT_MOST)} 1`,
      `POST /history/process-instance ${String(VARIABLE_COUNT_MOST)} 1`,
    ])
    for (const request of history) {
      expect(request.body).toMatchObject({ processDefinitionId: VERSION, variables: BY_ORDER_ID })
    }
  })

  it("counts exactly where the history holds no row past the cap", async () => {
    const { engine, list } = await c7Engine(answers({ past: false }))

    const data = await list<InstanceListData>({ processDefinitionId: VERSION, variables: ORDER_ID })

    expect(data.counts).toStrictEqual({ running: 12, withIncident: 0, ended: 12, all: 24 })
    const counts = engine.requests.filter((request) => request.path.endsWith("/count"))
    expect(counts.filter(isProbe)).toStrictEqual([])
    expect(counts.map(({ path, body }) => [path, body])).toEqual(
      expect.arrayContaining([
        [
          "/history/process-instance/count",
          { processDefinitionId: VERSION, unfinished: true, variables: BY_ORDER_ID },
        ],
        [
          "/history/process-instance/count",
          { processDefinitionId: VERSION, finished: true, variables: BY_ORDER_ID },
        ],
      ]),
    )
  })

  it("counts a process's list across its versions alike", async () => {
    const { engine, list } = await c7Engine(answers({ past: true }))

    const data = await list<ProcessInstanceListData>({
      processDefinitionKey: "order",
      variables: ORDER_ID,
    })

    expect(data.process).toMatchObject({ bpmnProcessId: "order" })
    expect(data.counts?.atLeast).toStrictEqual(["running", "ended", "all"])
    const probes = engine.requests.filter(isProbe)
    expect(probes).toHaveLength(2)
    for (const probe of probes) {
      expect(probe.body).toMatchObject({ processDefinitionKey: "order", variables: BY_ORDER_ID })
    }
  })

  it("asks no row past the cap of a list without conditions", async () => {
    const { engine, list } = await c7Engine(answers({ past: true }))

    const data = await list<InstanceListData>({ processDefinitionId: VERSION })

    expect(engine.requests.filter(isProbe)).toStrictEqual([])
    expect(data.counts).toMatchObject({ running: 12, ended: 12, all: 24 })
    expect(data.counts).not.toHaveProperty("atLeast")
  })
})

describe("engine_get_screen's Camunda 7 lists by variable conditions, in turn", () => {
  it("reads one list by conditions at a time per engine, while a list without them passes", async () => {
    let release!: () => void
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    const hold = (request: RecordedRequest) => (valueOf(request) === 1 ? released : undefined)
    const { engine, list } = await c7Engine(
      answers({ past: true, hold: async (request) => hold(request) }),
    )
    const byValue = (value: string) => ({
      processDefinitionId: VERSION,
      variables: [{ name: "orderId", operator: "equals", value }],
    })

    const first = list<InstanceListData>(byValue("1"))
    await vi.waitFor(() => {
      expect(engine.requests.some((request) => isProbe(request) && valueOf(request) === 1)).toBe(
        true,
      )
    })
    const second = list<InstanceListData>(byValue("2"))
    const plain = await list<InstanceListData>({ processDefinitionId: VERSION })
    expect(plain.counts).toMatchObject({ running: 12 })
    expect(engine.requests.some((request) => valueOf(request) === 2)).toBe(false)

    release()
    await Promise.all([first, second])
    const lastOfFirst = engine.requests.map(valueOf).lastIndexOf(1)
    const firstOfSecond = engine.requests.findIndex((request) => valueOf(request) === 2)
    expect(firstOfSecond).toBeGreaterThan(lastOfFirst)
  })

  it.each([
    ["first page", {}],
    ["later page", { after: "50" }],
  ])("reads a process's %s in the same turn", async (_page, page) => {
    const answer = answers({ past: true })
    const reading = new Set<unknown>()
    let together = 0
    const { list } = await c7Engine(async (request) => {
      const value = valueOf(request)
      if (value === undefined) return answer(request)
      together = Math.max(together, reading.add(value).size)
      await setTimeout(20)
      reading.delete(value)
      return answer(request)
    })
    const byValue = (value: string) => ({
      processDefinitionKey: "order",
      variables: [{ name: "orderId", operator: "equals", value }],
      ...page,
    })

    await Promise.all([list(byValue("1")), list(byValue("2"))])

    expect(together).toBe(1)
  })
})
