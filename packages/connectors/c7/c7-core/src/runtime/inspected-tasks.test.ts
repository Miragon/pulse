import { describe, expect, it } from "vitest"
import { inspectedTasksOf } from "./inspected-tasks.js"

describe("inspectedTasksOf: what an inspection's task rows say beside its waits", () => {
  it("names each task's creation, in UTC, and its priority by the task's id", () => {
    const rows = [
      { id: "t1", created: "2026-10-21T18:44:04.475+0000", priority: 50, assignee: "demo" },
      { id: "t2", created: "2026-10-21T18:44:05.000+0200", priority: 0 },
    ]

    expect([...inspectedTasksOf(rows)]).toStrictEqual([
      ["t1", { createdAt: "2026-10-21T18:44:04.475Z", priority: 50 }],
      ["t2", { createdAt: "2026-10-21T16:44:05.000Z", priority: 0 }],
    ])
  })

  it("names nothing a row leaves out, and no row without an id", () => {
    const rows = [{ id: "t1" }, { id: "t2", created: null, priority: null }, { priority: 50 }]

    expect([...inspectedTasksOf(rows)]).toStrictEqual([
      ["t1", {}],
      ["t2", {}],
    ])
  })
})
