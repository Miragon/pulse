import { describe, expect, test } from "vitest"
import {
  ElementId,
  IsoTimestamp,
  PageCursor,
  TaskId,
  type OpenTask,
  type Page,
  type TaskFilter,
} from "../src/index.js"
import { CASE, TENANT_CASE, WORLD_ELEMENT } from "../src/testing/index.js"
import { LawHarnesses, type WorldSabotage } from "./support/law-harnesses.js"
import { without } from "./support/window-filters.js"

const EVERY_TASK = { limit: 1000 }
const EVERY_COUNT = [CASE.tasksCounted, TENANT_CASE.tenantTasks]

function searchThrough(rewrite: (filter: TaskFilter) => TaskFilter): WorldSabotage {
  return (runtime) => ({
    searchOpenTasks: (filter, page) => runtime.searchOpenTasks(rewrite(filter), page),
  })
}

function countThrough(rewrite: (filter: TaskFilter) => TaskFilter): WorldSabotage {
  return (runtime) => ({ countOpenTasks: (filter) => runtime.countOpenTasks(rewrite(filter)) })
}

function dropping(field: keyof TaskFilter): (filter: TaskFilter) => TaskFilter {
  return (filter) => without(filter, [field])
}

function listedThrough(rewrite: (page: Page<OpenTask>) => Page<OpenTask>): WorldSabotage {
  return (runtime) => ({
    searchOpenTasks: async (filter, page) => rewrite(await runtime.searchOpenTasks(filter, page)),
  })
}

function eachTask(rewrite: (task: OpenTask) => OpenTask): WorldSabotage {
  return listedThrough((found) => ({ ...found, items: found.items.map(rewrite) }))
}

function eachUserTaskWait(rewrite: (assignee: string | undefined) => string | undefined) {
  const sabotage: WorldSabotage = (runtime) => ({
    getInstanceDetail: async (instanceId) => {
      const detail = await runtime.getInstanceDetail(instanceId)
      const waitStates = detail?.waitStates.map((wait) =>
        wait.kind === "userTask"
          ? { ...without(wait, ["assignee"]), ...named(rewrite(wait.assignee)) }
          : wait,
      )
      return detail && waitStates && { ...detail, waitStates }
    },
  })
  return sabotage
}

function named(assignee: string | undefined) {
  return assignee === undefined ? {} : { assignee }
}

function pagedInOrder(compare: (left: OpenTask, right: OpenTask) => number): WorldSabotage {
  return (runtime) => ({
    searchOpenTasks: async (filter, page) => {
      const every = (await runtime.searchOpenTasks(filter, EVERY_TASK)).items.toSorted(compare)
      const start = page.after === undefined ? 0 : Number(page.after)
      const end = start + page.limit
      const next = end < every.length ? { next: PageCursor(String(end)) } : {}
      return { items: every.slice(start, end), ...next }
    },
  })
}

const SABOTAGES: readonly (readonly [string, WorldSabotage, readonly string[]])[] = [
  [
    "the task count counts the task an ended instance finished",
    (runtime, { world }) => ({
      countOpenTasks: async (filter) => {
        const counted = await runtime.countOpenTasks(filter)
        const ended = world.instanceIds["ORD-1003"]
        return filter.instanceId === ended ? { count: counted.count + 1 } : counted
      },
    }),
    [CASE.tasksCounted],
  ],
  [
    "the task search lists the task an ended instance finished",
    (runtime, { world }) => ({
      searchOpenTasks: async (filter, page) => {
        const found = await runtime.searchOpenTasks(filter, page)
        const ended = world.instanceIds["ORD-1003"]
        if (filter.instanceId !== ended) return found
        const task = {
          id: TaskId("task-of-the-ended"),
          instanceId: ended,
          elementId: ElementId(WORLD_ELEMENT.reviewOrder),
          createdAt: IsoTimestamp("2026-10-21T08:00:00Z"),
        }
        return { ...found, items: [...found.items, task] }
      },
    }),
    [CASE.tasksOpen, CASE.tasksCounted, CASE.detailUserTaskNamesItsTask],
  ],
  [
    "the task search ignores the element",
    searchThrough(dropping("elementId")),
    [CASE.tasksOpen, CASE.tasksCounted, TENANT_CASE.tenantTasks],
  ],
  [
    "the task count ignores the element",
    countThrough(dropping("elementId")),
    [CASE.tasksCounted, TENANT_CASE.tenantTasks],
  ],
  [
    "the task search ignores the version",
    searchThrough(dropping("definitionId")),
    [CASE.tasksOpen, CASE.tasksCounted],
  ],
  [
    "the task count ignores the version",
    countThrough(dropping("definitionId")),
    [CASE.tasksCounted],
  ],
  [
    "the task count of a version counts its process",
    (runtime) => ({
      countOpenTasks: async (filter) => {
        if (filter.definitionId === undefined) return runtime.countOpenTasks(filter)
        const [task] = (
          await runtime.searchOpenTasks({ definitionId: filter.definitionId }, EVERY_TASK)
        ).items
        const bpmnProcessId = task?.definition?.bpmnProcessId
        return bpmnProcessId === undefined
          ? runtime.countOpenTasks(filter)
          : runtime.countOpenTasks({ ...without(filter, ["definitionId"]), bpmnProcessId })
      },
    }),
    [CASE.tasksCounted],
  ],
  [
    "the task search ignores the instance",
    searchThrough(dropping("instanceId")),
    [CASE.tasksOpen, CASE.tasksCounted, TENANT_CASE.tenantTasks, CASE.detailUserTaskNamesItsTask],
  ],
  [
    "the task search ignores the tenant",
    searchThrough(dropping("tenantId")),
    [TENANT_CASE.tenantTasks],
  ],
  [
    "the task count ignores the tenant",
    countThrough(dropping("tenantId")),
    [TENANT_CASE.tenantTasks],
  ],
  [
    "a task search of no tenant reads every tenant",
    searchThrough((filter) => (filter.tenantId === null ? without(filter, ["tenantId"]) : filter)),
    [TENANT_CASE.tenantTasks],
  ],
  [
    "a task names no element",
    eachTask((task) => without(task, ["elementId"])),
    [CASE.tasksNameTheirPlace, CASE.detailUserTaskNamesItsTask],
  ],
  [
    "a task names the latest version of its process",
    (runtime, worlds) =>
      eachTask((task) =>
        task.definition?.id === worlds.world.definitionIds["order@1"]
          ? {
              ...task,
              definition: { ...task.definition, id: worlds.world.definitionIds["order@2"] },
            }
          : task,
      )(runtime, worlds),
    [CASE.tasksNameTheirPlace],
  ],
  [
    "a task names no assignee",
    eachTask((task) => without(task, ["assignee"])),
    [CASE.tasksNameTheirAssignee],
  ],
  [
    "a task names an assignee its user task does not assign",
    eachTask((task) => ({ ...task, assignee: "someone-else" })),
    [CASE.tasksNameTheirAssignee],
  ],
  [
    "a user task wait names no assignee",
    eachUserTaskWait(() => undefined),
    [CASE.tasksNameTheirAssignee],
  ],
  [
    "a user task wait names another assignee than its task",
    eachUserTaskWait((assignee) => `${assignee ?? ""}-else`),
    [CASE.tasksNameTheirAssignee],
  ],
  [
    "the newest task comes first",
    pagedInOrder((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt)),
    [CASE.tasksCounted],
  ],
  [
    "a page of more than one task comes in reverse",
    listedThrough((found) => ({ ...found, items: found.items.toReversed() })),
    [CASE.tasksCounted],
  ],
  [
    "a count counts one past the search",
    (runtime) => ({
      countOpenTasks: async (filter) => ({
        count: (await runtime.countOpenTasks(filter)).count + 1,
      }),
    }),
    EVERY_COUNT,
  ],
  [
    "an exact count calls itself a lower bound",
    (runtime) => ({
      countOpenTasks: async (filter) => ({
        ...(await runtime.countOpenTasks(filter)),
        atLeast: true,
      }),
    }),
    EVERY_COUNT,
  ],
  [
    "a page that has a next one holds one task fewer than its limit",
    listedThrough((found) =>
      found.next === undefined ? found : { ...found, items: found.items.slice(1) },
    ),
    [CASE.tasksCounted],
  ],
  [
    "the task search ignores the cursor",
    (runtime) => ({
      searchOpenTasks: (filter, page) => runtime.searchOpenTasks(filter, { limit: page.limit }),
    }),
    [CASE.tasksCounted],
  ],
  [
    "the task search names every page a part",
    listedThrough((found) => ({ ...found, part: true })),
    [CASE.tasksListedWhole],
  ],
  [
    "the task search names a page after the first a part",
    (runtime) => ({
      searchOpenTasks: async (filter, page) => {
        const found = await runtime.searchOpenTasks(filter, page)
        return page.after === undefined ? found : { ...found, part: true }
      },
    }),
    [CASE.tasksListedWhole],
  ],
]

describe("the task laws", () => {
  test("hold on the fake over the read world and its tenants", async () => {
    expect(await LawHarnesses.failingLaws()).toEqual([])
  })

  test.each(SABOTAGES)("catch a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await LawHarnesses.failingLaws(sabotage)).toEqual([...expected].sort())
  })
})
