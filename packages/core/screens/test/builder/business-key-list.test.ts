import {
  DefinitionId,
  InstanceId,
  IsoTimestamp,
  type InstanceSummary,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { InstanceList, ScreenJson, type InstanceListReads } from "../../src/builder/index.js"
import type { InstanceListFilterData } from "../../src/index.js"
import { Processes } from "./support/processes.js"

const CALLER = InstanceId("dispatch-1")

const row = (id: string, parentInstanceId?: InstanceId): InstanceSummary => ({
  id: InstanceId(id),
  definition: Processes.definition(1),
  state: "running",
  hasIncident: false,
  businessKey: "DSP-3001",
  startedAt: IsoTimestamp("2026-11-19T08:00:00.000Z"),
  ...(parentInstanceId === undefined ? {} : { parentInstanceId }),
})

const reads: InstanceListReads = {
  searchInstances: () => Promise.resolve({ items: [row("label-1", CALLER), row(CALLER)] }),
  countInstances: () => Promise.resolve({ count: 2 }),
}

const now = () => Processes.AS_OF

const BY_KEY: InstanceListFilterData = { scope: "all", businessKey: "DSP-3001" }

describe("an instance list by business key", () => {
  test("marks the rows another instance called, as the search marks its hits by the key", async () => {
    const version = ScreenJson.instanceList(
      await InstanceList.read(
        "c8",
        { definitionId: DefinitionId("order:1"), filter: BY_KEY },
        reads,
        now,
      ),
    )
    const engine = ScreenJson.engineInstanceList(
      await InstanceList.readEngine("c8", { filter: BY_KEY }, reads, now),
    )

    for (const data of [version, engine]) {
      expect(data.rows.map(({ id, called }) => [id, called ?? false])).toStrictEqual([
        ["label-1", true],
        [CALLER, false],
      ])
    }
    expect(Object.keys(engine.rows[0] ?? {})).toStrictEqual([
      "id",
      "definition",
      "state",
      "hasIncident",
      "businessKey",
      "startedAt",
      "called",
    ])
  })

  test("marks none on a list no business key narrows: there a called instance is one of its own", async () => {
    const data = ScreenJson.engineInstanceList(
      await InstanceList.readEngine("c8", { filter: { scope: "all" } }, reads, now),
    )

    expect(data.rows.every((listed) => !("called" in listed))).toBe(true)
  })
})
