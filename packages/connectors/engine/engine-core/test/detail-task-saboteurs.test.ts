import { describe, expect, test } from "vitest"
import { IsoTimestamp, TaskId, type OpenTask, type Page, type WaitState } from "../src/index.js"
import { CASE } from "../src/testing/index.js"
import { LawHarnesses, type WorldSabotage } from "./support/law-harnesses.js"
import { without } from "./support/window-filters.js"

type UserTaskWait = Extract<WaitState, { readonly kind: "userTask" }>

const A_SECOND_MS = 1000
const EVERY_TASK = { limit: 50 } as const

const aSecondLater = (createdAt: IsoTimestamp | undefined) =>
  IsoTimestamp(new Date(Date.parse(createdAt ?? "") + A_SECOND_MS).toISOString())

function eachTaskWait(
  rename: (wait: UserTaskWait, others: readonly OpenTask[]) => readonly WaitState[] | WaitState,
): WorldSabotage {
  return (runtime) => ({
    getInstanceDetail: async (instanceId) => {
      const detail = await runtime.getInstanceDetail(instanceId)
      const { items } = await runtime.searchOpenTasks({}, EVERY_TASK)
      const others = items.filter((task) => task.instanceId !== instanceId)
      return (
        detail && {
          ...detail,
          waitStates: detail.waitStates.flatMap((wait) =>
            wait.kind === "userTask" ? rename(wait, others) : [wait],
          ),
        }
      )
    },
  })
}

function instanceTaskSearch(answer: (found: Page<OpenTask>) => Page<OpenTask>): WorldSabotage {
  return (runtime) => ({
    searchOpenTasks: async (filter, page) => {
      const found = await runtime.searchOpenTasks(filter, page)
      return filter.instanceId === undefined ? found : answer(found)
    },
  })
}

const both =
  (first: WorldSabotage, second: WorldSabotage): WorldSabotage =>
  (runtime, worlds) => ({ ...first(runtime, worlds), ...second(runtime, worlds) })

const SABOTAGES: readonly (readonly [string, WorldSabotage])[] = [
  ["a user task wait names no task", eachTaskWait((wait) => without(wait, ["taskId"]))],
  ["a user task wait names no creation", eachTaskWait((wait) => without(wait, ["createdAt"]))],
  [
    "a user task wait names a task of its own making",
    eachTaskWait((wait) => ({ ...wait, taskId: TaskId(`wait-at-${wait.elementId}`) })),
  ],
  [
    "a user task wait names another instance's task at its element, by its id and creation",
    eachTaskWait((wait, others) => {
      const other = others.find(({ elementId }) => elementId === wait.elementId)
      return other === undefined ? wait : { ...wait, taskId: other.id, createdAt: other.createdAt }
    }),
  ],
  [
    "a user task wait names its creation a second late",
    eachTaskWait((wait) => ({ ...wait, createdAt: aSecondLater(wait.createdAt) })),
  ],
  [
    "a user task wait names a priority its task does not have",
    eachTaskWait((wait) => ({ ...wait, priority: (wait.priority ?? 0) + 1 })),
  ],
]

describe("the law of a user task wait's task", () => {
  test("holds on the fake, whose waits name their tasks", async () => {
    expect(await LawHarnesses.failingLaws()).toEqual([])
  })

  test.each(SABOTAGES)("catches a runtime where %s", async (_flaw, sabotage) => {
    expect(await LawHarnesses.failingLaws(sabotage)).toEqual([CASE.detailUserTaskNamesItsTask])
  })

  test("lets a wait name no priority, where its engine reads none", async () => {
    const withoutPriority = eachTaskWait((wait) => without(wait, ["priority"]))
    expect(await LawHarnesses.failingLaws(withoutPriority)).toEqual([])
  })

  test("lets a wait name a task the search cannot list where the search lists a part, which the task laws hold to the world", async () => {
    const failing = await LawHarnesses.failingLaws(
      instanceTaskSearch(() => ({ items: [], part: true })),
    )

    expect(failing).toContain(CASE.tasksListedWhole)
    expect(failing).not.toContain(CASE.detailUserTaskNamesItsTask)
  })

  test.each([
    [
      "the search lists fewer tasks than the waits name and no part",
      instanceTaskSearch(() => ({ items: [] })),
    ],
    [
      "a wait beyond a search that lists a part names no task",
      both(
        instanceTaskSearch(() => ({ items: [], part: true })),
        eachTaskWait((wait) => without(wait, ["taskId"])),
      ),
    ],
    [
      "a wait beyond a search that lists a part names a task the search lists",
      both(
        instanceTaskSearch((found) => ({ ...found, part: true })),
        eachTaskWait((wait) => [wait, { ...wait, createdAt: aSecondLater(wait.createdAt) }]),
      ),
    ],
  ] as const)("catches a runtime where %s", async (_flaw, sabotage) => {
    expect(await LawHarnesses.failingLaws(sabotage)).toContain(CASE.detailUserTaskNamesItsTask)
  })
})
