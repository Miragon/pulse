import { IsoTimestamp, TaskId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { InstanceScreen, ScreenJson } from "../../src/builder/index.js"
import { Instances } from "./support/instances.js"

const CREATED = IsoTimestamp("2026-10-21T08:00:01.250Z")

function waitsOf(waitStates: ReturnType<typeof Instances.wait>[]) {
  const detail = Instances.detail({ waitStates })
  return ScreenJson.instance(InstanceScreen.of(Instances.facts(detail, {}))).waits
}

describe("an instance's wait at a user task", () => {
  test("names its task's id, creation and priority, after its assignee, as the engine names them", () => {
    const wait = Instances.wait({
      kind: "userTask",
      assignee: "demo",
      taskId: TaskId("2251799813685300"),
      createdAt: CREATED,
      priority: 75,
    })

    const [row] = waitsOf([wait])

    expect(row).toStrictEqual({
      elementId: Instances.ELEMENT,
      kind: "userTask",
      assignee: "demo",
      taskId: "2251799813685300",
      createdAt: CREATED,
      priority: 75,
      liesIn: null,
    })
    expect(Object.keys(row ?? {})).toEqual([
      "elementId",
      "kind",
      "assignee",
      "taskId",
      "createdAt",
      "priority",
      "liesIn",
    ])
  })

  test("names none of them where the engine names none, as a wait of another kind never does", () => {
    const rows = waitsOf([Instances.wait({ kind: "userTask" }), Instances.wait()])

    for (const row of rows) {
      expect(row).not.toHaveProperty("taskId")
      expect(row).not.toHaveProperty("createdAt")
      expect(row).not.toHaveProperty("priority")
    }
  })
})
