import { describe, expect, test } from "vitest"
import {
  IsoTimestamp,
  type IncidentFilter,
  type InstanceId,
  type InstanceFilter,
  type ProcessRuntime,
} from "../src/index.js"
import { CASE, type CaseName } from "../src/testing/index.js"
import { SabotagedRuntime, type Sabotage } from "./support/sabotaged-runtime.js"
import {
  END_BOUNDS,
  INSTANCE_BOUNDS,
  RAISE_BOUNDS,
  START_BOUNDS,
  hasAny,
  without,
} from "./support/window-filters.js"

type Bound = IsoTimestamp | undefined

type Bounds<Filter> = (filter: Filter) => Filter

type Loose<Filter> = { readonly [Key in keyof Filter]?: Filter[Key] | undefined }

function shifted(bound: Bound, ms: number): Bound {
  return bound === undefined
    ? undefined
    : IsoTimestamp(new Date(Date.parse(bound) + ms).toISOString())
}

function present<Filter extends object>(filter: Loose<Filter>): Filter {
  return Object.fromEntries(
    Object.entries(filter).filter(([, value]) => value !== undefined),
  ) as Filter
}

const swapped: Bounds<InstanceFilter> = (filter) =>
  present<InstanceFilter>({
    ...filter,
    startedAfter: filter.startedBefore,
    startedBefore: filter.startedAfter,
    endedAfter: filter.endedBefore,
    endedBefore: filter.endedAfter,
  })

const afterExclusive: Bounds<InstanceFilter> = (filter) =>
  present<InstanceFilter>({
    ...filter,
    startedAfter: shifted(filter.startedAfter, 1),
    endedAfter: shifted(filter.endedAfter, 1),
  })

const beforeInclusive: Bounds<InstanceFilter> = (filter) =>
  present<InstanceFilter>({
    ...filter,
    startedBefore: shifted(filter.startedBefore, 1),
    endedBefore: shifted(filter.endedBefore, 1),
  })

function instancesThrough(bounds: Bounds<InstanceFilter>): Sabotage {
  return (runtime) => ({
    searchInstances: (filter, page) => runtime.searchInstances(bounds(filter), page),
    countInstances: (filter) => runtime.countInstances(bounds(filter)),
  })
}

function incidentsThrough(bounds: Bounds<IncidentFilter>): Sabotage {
  return (runtime) => ({
    searchIncidents: (filter, page) => runtime.searchIncidents(bounds(filter), page),
  })
}

async function endedOrRunning(
  runtime: ProcessRuntime,
  filter: InstanceFilter,
): Promise<readonly InstanceId[]> {
  const page = await runtime.searchInstances(without(filter, END_BOUNDS), { limit: 50 })
  const ended = await runtime.searchInstances(filter, { limit: 50 })
  const running = page.items.filter((instance) => instance.endedAt === undefined)
  return [...ended.items, ...running].map((instance) => instance.id)
}

const runningInEveryEndWindow: Sabotage = (runtime) => {
  const widened = async (filter: InstanceFilter): Promise<InstanceFilter> =>
    hasAny(filter, END_BOUNDS)
      ? { ...without(filter, END_BOUNDS), instanceIds: await endedOrRunning(runtime, filter) }
      : filter
  return {
    searchInstances: async (filter, page) => runtime.searchInstances(await widened(filter), page),
    countInstances: async (filter) => runtime.countInstances(await widened(filter)),
  }
}

const SABOTAGES: readonly (readonly [string, Sabotage, readonly CaseName[]])[] = [
  [
    "the search and the count ignore the start window",
    instancesThrough((filter) => without(filter, START_BOUNDS)),
    [CASE.instancesStartedWithin, CASE.instancesWindowBounds],
  ],
  [
    "the search and the count ignore the end window",
    instancesThrough((filter) => without(filter, END_BOUNDS)),
    [CASE.instancesEndedWithin],
  ],
  [
    "a count ignores the window its search applies",
    (runtime) => ({
      countInstances: (filter) => runtime.countInstances(without(filter, INSTANCE_BOUNDS)),
    }),
    [CASE.instancesStartedWithin, CASE.instancesWindowBounds, CASE.instancesEndedWithin],
  ],
  [
    "a count of instances with an incident ignores the window, as a runtime's own count would",
    (runtime) => ({
      countInstances: (filter) =>
        runtime.countInstances(
          filter.withIncident === true ? without(filter, INSTANCE_BOUNDS) : filter,
        ),
    }),
    [CASE.instancesStartedWithin, CASE.instancesEndedWithin],
  ],
  [
    "the after and before bounds of an instance window trade places",
    instancesThrough(swapped),
    [CASE.instancesStartedWithin, CASE.instancesWindowBounds, CASE.instancesEndedWithin],
  ],
  [
    "an instance window's after bound holds only what came later",
    instancesThrough(afterExclusive),
    [CASE.instancesWindowBounds, CASE.instancesEndedWithin],
  ],
  [
    "an instance window's before bound holds what came at it too",
    instancesThrough(beforeInclusive),
    [CASE.instancesWindowBounds, CASE.instancesEndedWithin],
  ],
  [
    "a running instance falls in every end window",
    runningInEveryEndWindow,
    [CASE.instancesEndedWithin],
  ],
  [
    "the incident search ignores its window",
    incidentsThrough((filter) => without(filter, RAISE_BOUNDS)),
    [CASE.incidentsRaisedWithin, CASE.incidentsWindowBounds, CASE.incidentsCounted],
  ],
  [
    "the after and before bounds of an incident window trade places",
    incidentsThrough((filter) =>
      present<IncidentFilter>({
        ...filter,
        createdAfter: filter.createdBefore,
        createdBefore: filter.createdAfter,
      }),
    ),
    [CASE.incidentsRaisedWithin, CASE.incidentsWindowBounds, CASE.incidentsCounted],
  ],
  [
    "an incident window's after bound holds only what was raised later",
    incidentsThrough((filter) =>
      present<IncidentFilter>({ ...filter, createdAfter: shifted(filter.createdAfter, 1) }),
    ),
    [CASE.incidentsWindowBounds],
  ],
  [
    "an incident window's before bound holds what was raised at it too",
    incidentsThrough((filter) =>
      present<IncidentFilter>({ ...filter, createdBefore: shifted(filter.createdBefore, 1) }),
    ),
    [CASE.incidentsWindowBounds, CASE.incidentsCounted],
  ],
]

describe("the window laws", () => {
  test.each(SABOTAGES)("catch a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
      [...expected].sort(),
    )
  })

  test("hold a window to its bounds on the fake: the after bound in, the before bound out", async () => {
    const { runtime } = SabotagedRuntime.conforming()
    const started = IsoTimestamp("2026-10-21T08:00:00Z")
    const count = async (filter: InstanceFilter) => (await runtime.countInstances(filter)).count

    expect(await count({ startedAfter: started })).toBe(await count({}))
    expect(await count({ startedBefore: started })).toBe(0)
    expect(await count({ startedAfter: started, startedBefore: started })).toBe(0)
    expect(await count({ lifecycle: "running", endedAfter: started })).toBe(0)
  })
})
