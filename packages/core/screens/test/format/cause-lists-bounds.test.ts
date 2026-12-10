import { ElementId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { CauseLists, type CauseListData, type CauseListsData } from "../../src/index.js"
import { Causes, type CauseWorld, type IncidentShape } from "../builder/support/causes.js"

const list = (engine: string, world: CauseWorld, filter = {}): CauseListData =>
  Causes.data(world, Causes.request({ filter }), engine)

const tasks = (from: number, count: number, shape: IncidentShape) =>
  Causes.many(from, count, { ...shape, elementId: `task-${String(from).padStart(4, "0")}` })

const boundsOf = (merged: CauseListsData, elementId: string) => {
  const group = merged.groups.find((each) => each.elementId === elementId)
  return [
    group?.count,
    group?.countAtLeast ?? false,
    group?.lastHour,
    group?.lastHourAtLeast ?? false,
  ]
}

describe("a merged cause an engine that holds its process hides behind its 10 causes", () => {
  const hiding = (minutesAgo: number) =>
    list("a", {
      definitions: [Causes.summary("order", 65), Causes.summary("label", 10)],
      items: [
        ...Array.from({ length: 10 }, (_, n) => tasks(n * 100, 6, { minutesAgo })).flat(),
        ...tasks(9_900, 5, { minutesAgo }),
        ...Causes.many(5_000, 10, { process: "label", minutesAgo }),
      ],
    })
  const holding = list("b", {
    definitions: [Causes.summary("order", 101)],
    items: [...tasks(9_900, 100, { minutesAgo: 1 }), ...tasks(0, 1, {})],
  })

  test("is at least the sum of the engines that list it, its last hour exact where the hidden ones are older", () => {
    const merged = CauseLists.merged([hiding(120), holding])

    expect(hiding(120).processes?.[0]).toMatchObject({ moreCauses: 1 })
    expect(boundsOf(merged, "task-9900")).toEqual([100, true, 100, false])
    expect(boundsOf(merged, "task-0000")).toEqual([7, false, 0, false])
  })

  test("is at least its last hour where the hidden ones were raised within it", () => {
    const merged = CauseLists.merged([hiding(5), holding])

    expect(boundsOf(merged, "task-9900")).toEqual([100, true, 100, true])
    expect(boundsOf(merged, "task-0000")).toEqual([7, false, 6, false])
  })

  test("is exact where each engine that heads its process lists all it read of it", () => {
    const merged = CauseLists.merged([
      list("a", { definitions: [Causes.summary("order", 4)], items: tasks(0, 4, {}) }),
      list("b", {
        definitions: [Causes.summary("order", 2)],
        items: tasks(9_900, 2, { minutesAgo: 5 }),
      }),
    ])

    expect(boundsOf(merged, "task-0000")).toEqual([4, false, 0, false])
    expect(boundsOf(merged, "task-9900")).toEqual([2, false, 2, false])
  })
})

describe("a merged cause beside an engine whose read stopped", () => {
  const stopped = (minutesAgo: number) =>
    list("a", {
      definitions: [Causes.summary("order", 900), Causes.summary("label", 4)],
      items: Causes.many(1, 5, { minutesAgo }),
      truncated: true,
    })
  const complete = list("b", {
    definitions: [Causes.summary("order", 3), Causes.summary("audit", 2)],
    items: [
      ...Causes.many(11, 3, { elementId: "reserve", message: "Out of stock" }),
      ...Causes.many(21, 2, { process: "audit", minutesAgo: 5 }),
    ],
  })

  test("is at least its sum where that engine holds its process, the last hour exact past the read's hour", () => {
    const merged = CauseLists.merged([stopped(120), complete])

    expect(boundsOf(merged, "reserve")).toEqual([3, true, 0, false])
    expect(merged.processes.find((head) => head.bpmnProcessId === "order")).toMatchObject({
      incidents: 903,
    })
  })

  test("is at least its last hour where that read stopped within the hour", () => {
    expect(boundsOf(CauseLists.merged([stopped(5), complete]), "reserve")).toEqual([
      3,
      true,
      0,
      true,
    ])
  })

  test("is exact where that engine holds no incident of its process, as its statistics say", () => {
    const audit = CauseLists.merged([stopped(5), complete]).groups.find(
      (group) => group.bpmnProcessId === "audit",
    )

    expect([audit?.count, audit?.lastHour]).toEqual([2, 2])
    expect(audit).not.toHaveProperty("countAtLeast")
    expect(audit).not.toHaveProperty("lastHourAtLeast")
  })
})

describe("a merged head and cause of a view narrowed past process and tenant", () => {
  const charge = { elementId: ElementId("charge") }
  const holding = list("a", { definitions: [], items: Causes.many(1, 3) }, charge)
  const elsewhere = (minutesAgo: number, truncated = true) =>
    list(
      "b",
      {
        definitions: [Causes.summary("order", 900)],
        items: Causes.many(11, 4, { process: "label", minutesAgo }),
        truncated,
      },
      charge,
    )
  const orderOf = (merged: CauseListsData) => [
    merged.processes.find((head) => head.bpmnProcessId === "order"),
    merged.groups.find((group) => group.bpmnProcessId === "order"),
  ]

  test("are at least the sum where another engine's read stopped, though it read none of the process", () => {
    const [head, group] = orderOf(CauseLists.merged([holding, elsewhere(5)]))

    expect(head).toMatchObject({
      incidents: 3,
      incidentsAtLeast: true,
      lastHour: 0,
      lastHourAtLeast: true,
    })
    expect(group).toMatchObject({ count: 3, countAtLeast: true, lastHourAtLeast: true })
  })

  test("keep the last hour exact where that read reaches past the hour", () => {
    const [head, group] = orderOf(CauseLists.merged([holding, elsewhere(120)]))

    expect(head).toMatchObject({ incidentsAtLeast: true })
    expect(head).not.toHaveProperty("lastHourAtLeast")
    expect(group).toMatchObject({ countAtLeast: true })
    expect(group).not.toHaveProperty("lastHourAtLeast")
  })

  test("are exact where every engine's read was complete", () => {
    const [head, group] = orderOf(CauseLists.merged([holding, elsewhere(5, false)]))

    expect(head).not.toHaveProperty("incidentsAtLeast")
    expect(head).not.toHaveProperty("lastHourAtLeast")
    expect(group).not.toHaveProperty("countAtLeast")
    expect(group).not.toHaveProperty("lastHourAtLeast")
  })
})

describe("a merged head's running instances and instances with incident", () => {
  test("are left out where an engine's list lacks the process, never summed as 0", () => {
    const listed = list("a", {
      definitions: [Causes.summary("order", 1, { running: 5, withIncident: 1 })],
      items: [Causes.incident(1)],
    })
    const lagging = list("b", { definitions: [], items: [Causes.incident(2)] })
    const [head] = CauseLists.merged([listed, lagging]).processes

    expect(head).toMatchObject({ incidents: 2, incidentsAtLeast: true })
    expect(head).not.toHaveProperty("running")
    expect(head).not.toHaveProperty("withIncident")
    expect(CauseLists.merged([listed, listed]).processes[0]).toMatchObject({
      running: 10,
      withIncident: 2,
    })
  })
})
