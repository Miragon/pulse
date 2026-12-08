import type { DefinitionSummary, Incident } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { CauseList, EngineScreen, ScreenJson } from "../../src/builder/index.js"
import { CauseLists, FleetSums, type EngineScreenData } from "../../src/index.js"
import { Causes } from "../builder/support/causes.js"

interface Engine {
  readonly engine: string
  readonly definitions: readonly DefinitionSummary[]
  readonly items: readonly Incident[]
  readonly truncated?: boolean
}

const ENGINES: readonly Engine[] = [
  {
    engine: "prod-a",
    definitions: [
      Causes.summary("order", 7, { name: "Order" }),
      Causes.summary("label", 2, { tenantId: "north" }),
      Causes.summary("audit", 0),
    ],
    items: [...Causes.many(1, 5), Causes.incident(6, { process: "label", tenantId: "north" })],
  },
  {
    engine: "prod-b",
    definitions: [Causes.summary("order", 1_200), Causes.summary("shipment", 3)],
    items: Causes.many(11, 40, { minutesAgo: 20 }),
    truncated: true,
  },
  {
    engine: "c8-eu",
    definitions: [Causes.summary("order", 10_000, { atLeast: true }), Causes.summary("label", 1)],
    items: Causes.many(61, 30, { type: "JOB_NO_RETRIES", minutesAgo: 5 }),
    truncated: true,
  },
]

const screenOf = ({ engine, definitions }: Engine): EngineScreenData =>
  ScreenJson.engine(EngineScreen.of({ engine, asOf: Causes.AS_OF, definitions, info: undefined }))

const causesOf = ({ engine, definitions, items, truncated = false }: Engine) =>
  ScreenJson.causeList(
    CauseList.of({
      engine,
      asOf: Causes.AS_OF,
      request: Causes.request(),
      scan: Causes.scan(items, truncated),
      definitions,
    }),
  )

const keyOf = ({ bpmnProcessId, tenantId }: { bpmnProcessId: string; tenantId?: string }) =>
  JSON.stringify([bpmnProcessId, tenantId ?? null])

function incidentsPerProcess(screens: readonly EngineScreenData[]): Map<string, number> {
  const sums = new Map<string, number>()
  for (const row of screens.flatMap(({ processes }) => processes)) {
    sums.set(keyOf(row), (sums.get(keyOf(row)) ?? 0) + row.incidents)
  }
  return new Map([...sums].filter(([, incidents]) => incidents > 0))
}

describe("the merged heads of the cause lists", () => {
  test("equal the sums across engines of the engine screens over the same reads, where no list lags", () => {
    const screens = ENGINES.map(screenOf)
    const lists = ENGINES.map(causesOf)
    const fleet = FleetSums.of(screens)
    const merged = CauseLists.merged(lists)

    expect(merged.totals.incidents).toBe(fleet.totals.incidents)
    expect(merged.totals.incidentsAtLeast).toBe(fleet.totals.incidentsAtLeast)
    expect(lists.map(({ totals }) => [totals?.incidents, totals?.incidentsAtLeast])).toEqual(
      fleet.engines.map(({ incidents, incidentsAtLeast }) => [incidents, incidentsAtLeast]),
    )
    expect(new Map(merged.processes.map((process) => [keyOf(process), process.incidents]))).toEqual(
      incidentsPerProcess(screens),
    )
    expect(merged.totals.processes).toBe(incidentsPerProcess(screens).size)
  })

  test("count at least the read where a list lags behind it, the one place they differ", () => {
    const lagging: Engine = {
      engine: "c8-lag",
      definitions: [Causes.summary("order", 2)],
      items: Causes.many(1, 5),
    }

    const fleet = FleetSums.of([screenOf(lagging)])
    const merged = CauseLists.merged([causesOf(lagging)])

    expect([fleet.totals.incidents, fleet.totals.incidentsAtLeast]).toEqual([2, undefined])
    expect([merged.totals.incidents, merged.totals.incidentsAtLeast]).toEqual([5, true])
  })
})
