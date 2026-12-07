import { describe, expect, test } from "vitest"
import { ScreenJson, TaskList } from "../../src/builder/index.js"
import type { TaskListData } from "../../src/index.js"
import { ScreenFigures, WORLD_SCREENS } from "../../src/testing/index.js"
import { ScreenWorld } from "../builder/support/world.js"

describe("the task list of the kit's fixed world", () => {
  test("is what the builder gives over the kit's fake engine, read at its time", async () => {
    const expected = WORLD_SCREENS.taskList

    const model = await TaskList.read(
      expected.engine,
      { scope: {} },
      ScreenWorld.world(),
      () => new Date(expected.asOf),
    )

    expect(ScreenJson.taskList(model)).toStrictEqual(expected)
  })

  test("gives figures without ids: the count, each row's process, version and element", () => {
    expect(ScreenFigures.taskList(WORLD_SCREENS.taskList)).toStrictEqual({
      totals: { openTasks: 2 },
      rows: [
        ["pulse-order", 1, "Activity_ReviewOrder"],
        ["pulse-order", 2, "Activity_ReviewOrder"],
      ],
      more: false,
      part: false,
    })
  })

  test("leave out ids, times, assignees and the order a dialect lists tasks in", () => {
    const list = WORLD_SCREENS.taskList
    const elsewhere: TaskListData = {
      ...list,
      engine: "c8-conformance",
      asOf: "2026-11-20T10:00:00.000Z",
      rows: [...list.rows].reverse().map((row, index) => ({
        id: String(2251799813685300 + index),
        instanceId: String(2251799813685400 + index),
        definition: { ...row.definition!, id: String(2251799813685500 + index) },
        ...(row.elementId === undefined ? {} : { elementId: row.elementId }),
        assignee: "someone-else",
        createdAt: "2026-11-20T09:00:00.000Z",
      })),
    }

    expect(ScreenFigures.taskList(elsewhere)).toStrictEqual(ScreenFigures.taskList(list))
  })

  test("keep more to come, a lower bound, a part and a task that names no place apart", () => {
    const list = WORLD_SCREENS.taskList
    const figures = ScreenFigures.taskList({
      ...list,
      totals: { openTasks: 10_000, openTasksAtLeast: true },
      rows: [...list.rows, { id: "standalone", createdAt: list.asOf }],
      next: "50",
      part: true,
    })

    expect(figures.totals).toStrictEqual({ openTasks: 10_000, openTasksAtLeast: true })
    expect(figures.rows).toContainEqual([null, null, null])
    expect(figures).toMatchObject({ more: true, part: true })
  })
})
