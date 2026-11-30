import { describe, expect, test } from "vitest"
import { IncidentList, ScreenJson } from "../../src/builder/index.js"
import type { IncidentListData } from "../../src/index.js"
import { ScreenFigures, WORLD_SCREENS } from "../../src/testing/index.js"
import { ScreenWorld } from "../builder/support/world.js"

describe("the incident list of the kit's fixed world", () => {
  test("is what the builder gives over the kit's fake engine, read at its time", async () => {
    const expected = WORLD_SCREENS.incidentList

    const model = await IncidentList.read(
      expected.engine,
      {},
      ScreenWorld.world(),
      () => new Date(expected.asOf),
    )

    expect(ScreenJson.incidentList(model)).toStrictEqual(expected)
  })

  test("gives figures without ids: the processes in their order, the sum, each row's version and element", () => {
    expect(ScreenFigures.incidentList(WORLD_SCREENS.incidentList)).toStrictEqual({
      processes: [
        ["pulse-order", 2, 3, 1, 1, false],
        ["pulse-label", 1, 1, 1, 1, false],
      ],
      totals: { processes: 2, incidents: 2 },
      rows: [
        ["pulse-label", 1, "Activity_RenderLabel"],
        ["pulse-order", 1, "Activity_ChargePayment"],
      ],
      more: false,
    })
  })

  test("leave out ids, times, the engine's words and the order a dialect lists incidents in", () => {
    const list = WORLD_SCREENS.incidentList
    const elsewhere: IncidentListData = {
      ...list,
      engine: "c8-conformance",
      asOf: "2026-11-20T10:00:00.000Z",
      rows: [...list.rows].reverse().map((row, index) => ({
        ...row,
        id: String(2251799813685300 + index),
        instanceId: String(2251799813685400 + index),
        definition: { ...row.definition, id: String(2251799813685500 + index) },
        type: "JOB_NO_RETRIES",
        message: "No more retries left.",
        createdAt: "2026-11-20T09:00:00.000Z",
      })),
    }

    expect(ScreenFigures.incidentList(elsewhere)).toStrictEqual(ScreenFigures.incidentList(list))
  })

  test("keep a later page without processes, more to come and a lower bound apart", () => {
    const list = WORLD_SCREENS.incidentList
    const [order, label] = list.processes ?? []

    expect(
      ScreenFigures.incidentList({ ...list, processes: null, totals: null, next: "50" }),
    ).toMatchObject({ processes: null, totals: null, more: true })
    const stopped = ScreenFigures.incidentList({
      ...list,
      processes: [{ ...order!, incidentsAtLeast: true }, label!],
      totals: { processes: 2, incidents: 2, incidentsAtLeast: true },
    })
    expect(stopped.processes?.[0]).toEqual(["pulse-order", 2, 3, 1, 1, true])
    expect(stopped.totals).toEqual({ processes: 2, incidents: 2, incidentsAtLeast: true })
  })
})
