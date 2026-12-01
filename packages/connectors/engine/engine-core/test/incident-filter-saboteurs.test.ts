import { describe, expect, test } from "vitest"
import {
  ElementId,
  IncidentId,
  type IncidentFilter,
  type ProcessRuntime,
  RuntimeError,
} from "../src/index.js"
import { CASE, WORLD_ELEMENT, WORLD_PROCESS, type CaseName } from "../src/testing/index.js"
import { SabotagedRuntime, type Sabotage } from "./support/sabotaged-runtime.js"
import { without } from "./support/window-filters.js"

const EVERY = { limit: 1000 }
const CALL = ElementId(WORLD_ELEMENT.printShippingLabel)

function searchWithout(field: keyof IncidentFilter): Sabotage {
  return (runtime) => ({
    searchIncidents: (filter, page) => runtime.searchIncidents(without(filter, [field]), page),
  })
}

function countWithout(field: keyof IncidentFilter): Sabotage {
  return (runtime) => ({
    countIncidents: (filter) => runtime.countIncidents(without(filter, [field])),
  })
}

const CLUSTER_WORD = /^[A-Z][A-Z0-9_]*$/

function withoutATypeOfClusterWord(filter: IncidentFilter): IncidentFilter {
  return filter.type !== undefined && CLUSTER_WORD.test(filter.type)
    ? without(filter, ["type"])
    : filter
}

function holdsTheCallActivitysCopy(filter: IncidentFilter): boolean {
  const only = new Set<keyof IncidentFilter>(["bpmnProcessId", "elementId"])
  return (
    (Object.keys(filter) as (keyof IncidentFilter)[]).every((field) => only.has(field)) &&
    (filter.bpmnProcessId ?? WORLD_PROCESS.dispatch) === WORLD_PROCESS.dispatch &&
    (filter.elementId ?? CALL) === CALL
  )
}

const copyAtTheCaller: Sabotage = (runtime) => ({
  countIncidents: async (filter) => {
    const counted = await runtime.countIncidents(filter)
    return holdsTheCallActivitysCopy(filter) ? { count: counted.count + 1 } : counted
  },
})

const copyListedAtTheCallActivity: Sabotage = (runtime, harness) => ({
  searchIncidents: async (filter, page) => {
    if (filter.elementId !== CALL) return runtime.searchIncidents(filter, page)
    const [label] = (
      await runtime.searchIncidents({ elementId: ElementId(WORLD_ELEMENT.renderLabel) }, EVERY)
    ).items
    const copy = label && {
      ...label,
      id: IncidentId(`copy-of-${label.id}`),
      instanceId: harness.world.instanceIds["DSP-3001"],
      elementId: CALL,
    }
    return { items: copy === undefined ? [] : [copy] }
  },
})

async function anyListed(runtime: ProcessRuntime) {
  const [first] = (await runtime.searchIncidents({}, EVERY)).items
  if (first === undefined) throw new Error("the world lists no incident")
  return first
}

const SABOTAGES: readonly (readonly [string, Sabotage, readonly CaseName[]])[] = [
  [
    "the incident search ignores the element",
    searchWithout("elementId"),
    [CASE.incidentsByElement, CASE.incidentsByType, CASE.incidentsCounted],
  ],
  [
    "the incident search ignores the type",
    searchWithout("type"),
    [CASE.incidentsByType, CASE.incidentsCounted],
  ],
  [
    "the incident search answers none for a type of no word but drops a word of the cluster's kind",
    (runtime) => ({
      searchIncidents: (filter, page) =>
        runtime.searchIncidents(withoutATypeOfClusterWord(filter), page),
    }),
    [CASE.incidentsByType, CASE.incidentsCounted],
  ],
  [
    "a search in a window drops a type of the cluster's kind of word",
    (runtime) => ({
      searchIncidents: (filter, page) =>
        runtime.searchIncidents(
          filter.createdAfter === undefined && filter.createdBefore === undefined
            ? filter
            : withoutATypeOfClusterWord(filter),
          page,
        ),
    }),
    [CASE.incidentsRaisedWithin],
  ],
  [
    "the incident count drops a type of the cluster's kind of word",
    (runtime) => ({
      countIncidents: (filter) => runtime.countIncidents(withoutATypeOfClusterWord(filter)),
    }),
    [CASE.incidentsCounted],
  ],
  [
    "a search by a call activity lists its copy of an incident in the instance it called",
    copyListedAtTheCallActivity,
    [CASE.incidentsByElement, CASE.incidentsCounted, CASE.incidentsRaisedWithin],
  ],
  ["the incident count ignores the element", countWithout("elementId"), [CASE.incidentsCounted]],
  ["the incident count ignores the type", countWithout("type"), [CASE.incidentsCounted]],
  ["the incident count ignores its window", countWithout("createdBefore"), [CASE.incidentsCounted]],
  [
    "the incident count counts a call activity's copy of an incident in the instance it called",
    copyAtTheCaller,
    [CASE.incidentsCounted],
  ],
  [
    "a count of incidents within the world calls itself a lower bound",
    (runtime) => ({
      countIncidents: async (filter) => ({
        ...(await runtime.countIncidents(filter)),
        atLeast: true,
      }),
    }),
    [CASE.incidentsCounted],
  ],
  [
    "an id the search lists no incident for answers one by that id",
    (runtime) => ({
      getIncident: async (incidentId) =>
        (await runtime.getIncident(incidentId)) ?? {
          ...(await anyListed(runtime)),
          id: incidentId,
        },
    }),
    [CASE.incidentById],
  ],
  [
    "an incident by its id names the latest version of its process",
    (runtime, harness) => ({
      getIncident: async (incidentId) => {
        const incident = await runtime.getIncident(incidentId)
        const id = harness.world.definitionIds["order@2"]
        return incident && { ...incident, definition: { ...incident.definition, id, version: 2 } }
      },
    }),
    [CASE.incidentById],
  ],
  [
    "an incident by its id comes without its details",
    (runtime) => ({
      getIncident: async (incidentId) => {
        const incident = await runtime.getIncident(incidentId)
        return incident && without(incident, ["details", "retriesLeft"])
      },
    }),
    [CASE.incidentById],
  ],
  [
    "an unknown incident by its id fails instead of being undefined",
    (runtime, harness) => ({
      getIncident: (incidentId) =>
        incidentId === harness.world.unknown.incidentId
          ? Promise.reject(new RuntimeError("engineFailure", "not found"))
          : runtime.getIncident(incidentId),
    }),
    [CASE.incidentById],
  ],
]

describe("the incident filter laws", () => {
  test.each(SABOTAGES)("catch a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
      [...expected].sort(),
    )
  })
})
