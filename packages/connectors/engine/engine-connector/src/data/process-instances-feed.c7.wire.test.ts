/**
 * The cockpit's instance list of a Camunda 7 engine by variable conditions on the server's own wire
 * (#980), through its feed over a loopback engine: the conditions reach the history's search and
 * counts in the engine's words, a count past c7-core's cap is that cap as a lower bound, a list by
 * conditions without a process or with more than three is refused before anything is sent, lists
 * by conditions read one at a time per engine, a later page is read by the cursor of the page
 * before, and a list without conditions reads as before, offset paged and asking no row past the
 * cap.
 */

import { VARIABLE_COUNT_MOST } from "@miragon/pulse-c7-core/runtime"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { resolveRuntimeEngine } from "../lib/engine/resolve-engine.js"
import {
  type FakeEngine,
  type FakeReply,
  type RecordedRequest,
  registryFor,
  startFakeEngine,
} from "../tools/test-support/fake-engine.js"
import { processInstancesFeed } from "./route-feeds.js"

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

const DEFINITION = { id: VERSION, key: "order", version: 3, name: "Order", resource: "order.bpmn" }

const STATISTICS = [
  { id: VERSION, instances: 3, failedJobs: 0, incidents: [], definition: DEFINITION },
]

/** Whether a request is the row a count asks for past the cap. */
const isProbe = (request: RecordedRequest) =>
  request.path === "/history/process-instance" &&
  request.query.firstResult === String(VARIABLE_COUNT_MOST)

/** The value of a request's first variable condition, where its body names one. */
const valueOf = (request: RecordedRequest) =>
  (request.body as { variables?: { value?: unknown }[] } | undefined)?.variables?.[0]?.value

/** The engine: rows past the cap where `past`, `rows` on a list's page, every count 12. */
function answers({
  past,
  rows = [ROW],
  hold,
}: {
  readonly past: boolean
  readonly rows?: readonly object[]
  readonly hold?: (request: RecordedRequest) => Promise<void> | undefined
}) {
  return async (request: RecordedRequest): Promise<FakeReply> => {
    if (isProbe(request)) {
      await hold?.(request)
      return { body: past ? [ROW] : [] }
    }
    if (request.path === "/history/process-instance") return { body: rows }
    if (request.path === "/history/process-instance/count") return { body: { count: 12 } }
    if (request.path.endsWith("/count")) return { body: { count: 0 } }
    if (request.path === "/process-definition/statistics") return { body: STATISTICS }
    if (request.path === "/process-definition") return { body: [DEFINITION] }
    return { body: [] }
  }
}

const FEED_INPUT = z.object(processInstancesFeed.shape)

async function c7Engine(answer: ReturnType<typeof answers>) {
  const engine = await startFakeEngine({}, answer)
  engines.push(engine)
  const resolved = resolveRuntimeEngine("fake", registryFor(engine))
  const list = (args: Record<string, unknown>) =>
    processInstancesFeed.read(FEED_INPUT.parse(args), resolved, {
      healthThresholds: DEFAULT_VERDICT_THRESHOLDS,
    })
  return { engine, list }
}

const ORDER_ID = [{ name: "orderId", operator: "equals", value: "1001" }]

const BY_ORDER_ID = [{ name: "orderId", operator: "eq", value: 1001 }]

describe("the cockpit's Camunda 7 instance list by variable conditions", () => {
  it("sends the conditions to the history and counts past the cap as a lower bound", async () => {
    const { engine, list } = await c7Engine(answers({ past: true }))

    const data = await list({ processDefinitionKey: "order", variables: ORDER_ID })

    expect(data.instances.map(({ id }) => id)).toStrictEqual(["pi-1"])
    expect(data.allCount).toBe(VARIABLE_COUNT_MOST)
    expect(data.atLeast).toEqual(expect.arrayContaining(["allCount", "totalCount"]))
    expect(data.suspendedCount).toBeNull()
    expect(data.filters.variables).toStrictEqual(ORDER_ID)
    const history = engine.requests.filter(({ path }) => path.startsWith("/history/"))
    expect(history.length).toBeGreaterThan(0)
    for (const request of history) {
      expect(request.body).toMatchObject({ processDefinitionKey: "order", variables: BY_ORDER_ID })
    }
  })

  it("counts exactly where the history holds no row past the cap", async () => {
    const { list } = await c7Engine(answers({ past: false }))

    const data = await list({ processDefinitionKey: "order", variables: ORDER_ID })

    expect(data.allCount).toBe(12)
    expect(data.atLeast).toBeUndefined()
  })

  it("refuses conditions without a process, sending nothing", async () => {
    const { engine, list } = await c7Engine(answers({ past: false }))

    await expect(list({ variables: ORDER_ID })).rejects.toMatchObject({
      code: "REFUSED_CONDITION",
    })
    expect(engine.requests).toStrictEqual([])
  })

  it("refuses a fourth condition, sending nothing", async () => {
    const { engine, list } = await c7Engine(answers({ past: false }))
    const four = ["a", "b", "c", "d"].map((name) => ({ name, operator: "equals", value: "1" }))

    await expect(list({ processDefinitionKey: "order", variables: four })).rejects.toMatchObject({
      code: "REFUSED_CONDITION",
    })
    expect(engine.requests).toStrictEqual([])
    // Three conditions are read.
    await expect(
      list({ processDefinitionKey: "order", variables: four.slice(0, 3) }),
    ).resolves.toMatchObject({ engineId: "fake" })
  })

  it("lists by an exact business key through the shared list, which a differing search refuses", async () => {
    const { engine, list } = await c7Engine(answers({ past: false }))

    const data = await list({ processDefinitionKey: "order", businessKey: "B-1" })

    expect(data.filters.businessKey).toBe("B-1")
    const rows = engine.requests.filter(({ path }) => path === "/history/process-instance")
    expect(rows[0]?.body).toMatchObject({
      processDefinitionKey: "order",
      processInstanceBusinessKey: "B-1",
    })
    await expect(
      list({ processDefinitionKey: "order", businessKey: "B-1", search: "B-2" }),
    ).rejects.toThrow(/whole business key/)
  })

  it("reads a later page by the cursor of the page before", async () => {
    const page = Array.from({ length: 51 }, (_, index) => ({ ...ROW, id: `p-${String(index)}` }))
    const { engine, list } = await c7Engine(answers({ past: false, rows: page }))

    const first = await list({ processDefinitionKey: "order", variables: ORDER_ID })
    expect(first.next).toBeDefined()
    engine.requests.length = 0
    await list({ processDefinitionKey: "order", variables: ORDER_ID, after: first.next })

    const rows = engine.requests.filter(({ path }) => path === "/history/process-instance")
    expect(rows.some(({ query }) => query.firstResult === "50")).toBe(true)
  })

  it("reads one list by conditions at a time per engine, while a list without them passes", async () => {
    let release!: () => void
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    const hold = (request: RecordedRequest) => (valueOf(request) === 1 ? released : undefined)
    const { engine, list } = await c7Engine(answers({ past: true, hold }))
    const byValue = (value: string) => ({
      processDefinitionKey: "order",
      variables: [{ name: "orderId", operator: "equals", value }],
    })

    const first = list(byValue("1"))
    await vi.waitFor(() => {
      expect(engine.requests.some((request) => isProbe(request) && valueOf(request) === 1)).toBe(
        true,
      )
    })
    const second = list(byValue("2"))
    await list({ processDefinitionKey: "order" })
    expect(engine.requests.some((request) => valueOf(request) === 2)).toBe(false)

    release()
    await Promise.all([first, second])
    const lastOfFirst = engine.requests.map(valueOf).lastIndexOf(1)
    const firstOfSecond = engine.requests.findIndex((request) => valueOf(request) === 2)
    expect(firstOfSecond).toBeGreaterThan(lastOfFirst)
  })

  it("shares a list that waits its turn past the floor, never queueing the same reads again", async () => {
    let release!: () => void
    const released = new Promise<void>((resolve) => {
      release = resolve
    })
    const hold = (request: RecordedRequest) => (valueOf(request) === 1 ? released : undefined)
    const { engine, list } = await c7Engine(answers({ past: true, hold }))
    const byValue = (value: string) =>
      list({
        processDefinitionKey: "order",
        variables: [{ name: "orderId", operator: "equals", value }],
      })
    const running = byValue("1")
    await vi.waitFor(() => {
      expect(engine.requests.some((request) => valueOf(request) === 1)).toBe(true)
    })
    const waiting = byValue("2")
    // The list's floor is asked once its process is read: let the waiting call reach it.
    await list({ processDefinitionKey: "order" })
    const now = Date.now()
    const clock = vi.spyOn(Date, "now").mockReturnValue(now + 31_000)
    const repeated = byValue("2")
    await list({ processDefinitionKey: "order", firstResult: 50 })
    clock.mockRestore()
    release()
    await Promise.all([running, waiting, repeated])

    const pages = engine.requests.filter(
      (request) =>
        request.path === "/history/process-instance" && !isProbe(request) && valueOf(request) === 2,
    )
    expect(pages).toHaveLength(1)
  })
})

describe("the cockpit's Camunda 7 instance list without conditions", () => {
  it("reads the runtime as before, offset paged, asking no row past the cap", async () => {
    const { engine, list } = await c7Engine(answers({ past: true }))

    const data = await list({ processDefinitionKey: "order", firstResult: 50 })

    expect(data.filters).not.toHaveProperty("variables")
    expect(engine.requests.filter(isProbe)).toStrictEqual([])
    expect(engine.requests.some(({ path }) => path === "/process-instance")).toBe(true)
    expect(
      engine.requests.some(({ body }) => valueOf({ body } as RecordedRequest) !== undefined),
    ).toBe(false)
  })

  it("refuses a cursor, reading nothing", async () => {
    const { engine, list } = await c7Engine(answers({ past: false }))

    await expect(list({ processDefinitionKey: "order", after: "50" })).rejects.toThrow(
      /by after only with businessKey or variables/,
    )
    expect(engine.requests).toStrictEqual([])
  })

  it("names the process from its diagram's pool where the engine names none, as a list without conditions does", async () => {
    const unnamed = { ...DEFINITION, name: null }
    const pooled = `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL">
  <bpmn:collaboration id="Collaboration_1">
    <bpmn:participant id="Pool" name="Order handling" processRef="order" />
  </bpmn:collaboration>
  <bpmn:process id="order" isExecutable="true" />
</bpmn:definitions>`
    const base = answers({ past: false })
    const { list } = await c7Engine(async (request) => {
      if (request.path === "/process-definition") return { body: [unnamed] }
      if (request.path === "/process-definition/statistics") {
        return { body: [{ ...STATISTICS[0], definition: unnamed }] }
      }
      if (request.path === `/process-definition/${VERSION}/xml`) {
        return { body: { bpmn20Xml: pooled } }
      }
      return base(request)
    })

    const filtered = await list({ processDefinitionKey: "order", variables: ORDER_ID })
    const plain = await list({ processDefinitionKey: "order" })

    expect(filtered.processDefinitionName).toBe("Order handling")
    expect(plain.processDefinitionName).toBe("Order handling")
  })
})
