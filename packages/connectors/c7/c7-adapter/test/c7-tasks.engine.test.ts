import { C7Runtime } from "@miragon/pulse-c7-core/runtime"
import {
  BpmnProcessId,
  ElementId,
  type OpenTask,
  type PageCursor,
  type TaskFilter,
} from "@miragon/pulse-engine-core"
import { WORLD_ELEMENT, WORLD_PROCESS, type SeededWorld } from "@miragon/pulse-engine-core/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { C7Adapter } from "../src/index.js"
import {
  ENGINE_IMAGE,
  RUNS_ON_CAMUNDA_7,
  startEngine,
  type RunningEngine,
} from "./support/engine-container.js"
import { seedWorld } from "./support/world.js"

const STANDALONE = "pulse-standalone-task"
const ORDER: TaskFilter = { bpmnProcessId: BpmnProcessId(WORLD_PROCESS.order), tenantId: null }
const REVIEW = ElementId(WORLD_ELEMENT.reviewOrder)

async function createStandaloneTask(url: string): Promise<void> {
  const response = await fetch(`${url}/task/create`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: STANDALONE, name: "Call the customer", priority: 30 }),
  })
  if (!response.ok) {
    throw new Error(`POST /task/create: HTTP ${response.status} ${await response.text()}`)
  }
}

async function walkPagesOfOne(runtime: C7Runtime, filter: TaskFilter): Promise<OpenTask[]> {
  const items: OpenTask[] = []
  let after: PageCursor | undefined
  do {
    const page = await runtime.searchOpenTasks(
      filter,
      after === undefined ? { limit: 1 } : { limit: 1, after },
    )
    items.push(...page.items)
    after = page.next
  } while (after !== undefined)
  return items
}

const idsOf = (items: readonly OpenTask[]) => items.map(({ id }) => id)

describe.skipIf(!RUNS_ON_CAMUNDA_7)(`the open user tasks of ${ENGINE_IMAGE}`, () => {
  let engine: RunningEngine | undefined
  let runtime: C7Runtime | undefined
  let world: SeededWorld | undefined

  beforeAll(async () => {
    engine = await startEngine()
    world = await seedWorld(engine.url)
    await createStandaloneTask(engine.url)
    const adapted = new C7Adapter().runtime({ endpoint: engine.url, credentials: { kind: "none" } })
    if (!(adapted instanceof C7Runtime)) throw new Error("the C7 adapter's runtime is no C7Runtime")
    runtime = adapted
  })

  afterAll(async () => {
    await engine?.stop()
  })

  const prepared = () => {
    if (runtime === undefined || world === undefined) throw new Error("the engine did not start")
    return { runtime, world }
  }

  test("lists the reviews of pulse-order oldest first, a walk of one a page alike, as many as counted", async () => {
    const { runtime, world } = prepared()

    const listed = (await runtime.searchOpenTasks(ORDER, { limit: 50 })).items
    const created = listed.map(({ createdAt }) => Date.parse(createdAt))

    expect(listed.map(({ instanceId }) => instanceId).sort()).toEqual(
      [world.instanceIds["ORD-1001"], world.instanceIds["ORD-2001"]].sort(),
    )
    expect(created).toEqual(created.toSorted((left, right) => left - right))
    expect(idsOf(await walkPagesOfOne(runtime, ORDER))).toEqual(idsOf(listed))
    expect(await runtime.countOpenTasks(ORDER)).toEqual({ count: 2 })
    const ord1001 = listed.find(({ instanceId }) => instanceId === world.instanceIds["ORD-1001"])
    expect(ord1001).toMatchObject({
      definition: { id: world.definitionIds["order@1"], bpmnProcessId: WORLD_PROCESS.order },
      elementId: REVIEW,
      elementName: "Review order",
      assignee: "demo",
    })
  })

  test("counts a version's, an element's and an instance's open tasks, none of an ended instance", async () => {
    const { runtime, world } = prepared()
    const filters: readonly TaskFilter[] = [
      { definitionId: world.definitionIds["order@1"] },
      { definitionId: world.definitionIds["order@2"] },
      { ...ORDER, elementId: REVIEW },
      { elementId: REVIEW },
      { instanceId: world.instanceIds["ORD-1001"] },
      { instanceId: world.instanceIds["ORD-1003"] },
      { bpmnProcessId: BpmnProcessId(WORLD_PROCESS.dispatch), tenantId: null },
    ]

    const counts = await Promise.all(filters.map((filter) => runtime.countOpenTasks(filter)))

    expect(counts.map(({ count }) => count)).toEqual([1, 1, 2, 2, 1, 0, 0])
  })

  test("holds a standalone task in a read of the engine or of no tenant, naming none, and in no process's, version's, instance's or element's", async () => {
    const { runtime, world } = prepared()
    const scopes: readonly TaskFilter[] = [
      ORDER,
      { definitionId: world.definitionIds["order@1"] },
      { instanceId: world.instanceIds["ORD-1001"] },
      { elementId: REVIEW },
    ]

    const all = await walkPagesOfOne(runtime, {})
    const ofNoTenant = await walkPagesOfOne(runtime, { tenantId: null })
    const standalone = all.find(({ id }) => id === STANDALONE)

    expect(standalone).toMatchObject({ id: STANDALONE, priority: 30 })
    for (const place of ["instanceId", "definition", "elementId", "elementName"]) {
      expect(standalone).not.toHaveProperty(place)
    }
    expect(idsOf(ofNoTenant)).toContain(STANDALONE)
    expect(await runtime.countOpenTasks({})).toEqual({ count: all.length })
    expect(await runtime.countOpenTasks({ tenantId: null })).toEqual({ count: ofNoTenant.length })
    for (const scope of scopes) {
      expect(idsOf(await walkPagesOfOne(runtime, scope))).not.toContain(STANDALONE)
    }
  })
})
