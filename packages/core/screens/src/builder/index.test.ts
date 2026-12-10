import { describe, expect, it } from "vitest"
import * as builder from "./index.js"

describe("the @miragon/pulse-screens/builder entry", () => {
  it("exports exactly the screens' builders, the finder of instances, the incident list, the open root incidents by process and cause, the job list, the task list, the call links, an instance list's query and counts and the JSON form of what they built", () => {
    expect(Object.keys(builder).sort()).toStrictEqual([
      "CallLinks",
      "CauseList",
      "EngineScreen",
      "Finder",
      "IncidentList",
      "InstanceCounts",
      "InstanceList",
      "InstanceQuery",
      "InstanceScreen",
      "JobList",
      "ProcessScreen",
      "ScreenJson",
      "TaskList",
    ])
  })
})
