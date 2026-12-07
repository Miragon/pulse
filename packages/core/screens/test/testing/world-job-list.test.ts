import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test } from "vitest"
import { JobList, ScreenJson } from "../../src/builder/index.js"
import type { JobListData } from "../../src/index.js"
import { ScreenFigures, WORLD_SCREENS } from "../../src/testing/index.js"
import { ScreenWorld } from "../builder/support/world.js"

describe("the job list of the kit's fixed world", () => {
  test("is what the builder gives over the kit's fake engine, read at its time", async () => {
    const expected = WORLD_SCREENS.jobList

    const model = await JobList.read(
      expected.engine,
      { scope: {}, segment: "withoutRetries" },
      ScreenWorld.world(),
      () => new Date(expected.asOf),
    )

    expect(ScreenJson.jobList(model)).toStrictEqual(expected)
  })

  test("gives figures without ids: the segment, both counts, each row's version, element and retries", () => {
    expect(ScreenFigures.jobList(WORLD_SCREENS.jobList)).toStrictEqual({
      segment: "withoutRetries",
      counts: { all: 2, withoutRetries: 2 },
      rows: [
        ["pulse-label", 1, "Activity_RenderLabel", 0],
        ["pulse-order", 1, "Activity_ChargePayment", 0],
      ],
      more: false,
    })
  })

  test("leave out ids, times, the engine's words and the order a dialect lists jobs in", () => {
    const list = WORLD_SCREENS.jobList
    const elsewhere: JobListData = {
      ...list,
      engine: "c8-conformance",
      asOf: "2026-11-20T10:00:00.000Z",
      rows: [...list.rows].reverse().map((row, index) => ({
        ...row,
        id: String(2251799813685300 + index),
        instanceId: String(2251799813685400 + index),
        definition: { ...row.definition!, id: String(2251799813685500 + index) },
        message: "No more retries left.",
        createdAt: "2026-11-20T09:00:00.000Z",
      })),
    }

    expect(ScreenFigures.jobList(elsewhere)).toStrictEqual(ScreenFigures.jobList(list))
  })

  test("keep more to come, a lower bound and a job that names no place apart", () => {
    const list = WORLD_SCREENS.jobList
    const figures = ScreenFigures.jobList({
      ...list,
      counts: { all: 10_000, withoutRetries: 2, atLeast: ["all"] },
      rows: [...list.rows, { id: "batch-seed", retriesLeft: 0 }],
      next: "50",
    })

    expect(figures.counts).toStrictEqual({ all: 10_000, withoutRetries: 2, atLeast: ["all"] })
    expect(figures.rows).toContainEqual([null, null, null, 0])
    expect(figures.more).toBe(true)
  })

  test("is the job world's segment too: a job failed with retries left is open, never without retries", async () => {
    const runtime = new FakeEngine(FakeWorld.seedWithJobs().state)

    const all = await JobList.read(
      "conformance",
      { scope: {}, segment: "all" },
      runtime,
      () => new Date(WORLD_SCREENS.jobList.asOf),
    )

    const data = ScreenJson.jobList(all)
    expect(ScreenFigures.jobList(data).counts).toStrictEqual({ all: 3, withoutRetries: 2 })
    expect(data.rows.map(({ retriesLeft }) => retriesLeft)).toEqual([0, 0, 2])
  })
})
