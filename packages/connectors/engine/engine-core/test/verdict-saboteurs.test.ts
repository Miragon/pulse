import { describe, expect, test } from "vitest"
import { BpmnProcessId, ElementId, IncidentId, IsoTimestamp } from "../src/index.js"
import { CASE, WORLD_ELEMENT, WORLD_PROCESS, type CaseName } from "../src/testing/index.js"
import { SabotagedRuntime, type Sabotage } from "./support/sabotaged-runtime.js"

const COUNTING_STOPS_AT = 10_000

const SABOTAGES: readonly (readonly [string, Sabotage, readonly CaseName[]])[] = [
  [
    "propagated incidents of the parent leak",
    (runtime, harness) => {
      const parentId = harness.world.instanceIds["DSP-3001"]
      const propagated = {
        id: IncidentId("propagated"),
        instanceId: parentId,
        definition: {
          id: harness.world.definitionIds["dispatch@1"],
          bpmnProcessId: BpmnProcessId(WORLD_PROCESS.dispatch),
          tenantId: null,
          version: 1,
        },
        elementId: ElementId(WORLD_ELEMENT.printShippingLabel),
        type: "failedTask",
        message: "propagated",
        createdAt: IsoTimestamp("2026-10-21T08:00:03Z"),
      }
      return {
        searchIncidents: async (filter, page) => {
          const result = await runtime.searchIncidents(filter, page)
          const unfiltered = Object.keys(filter).length === 0
          return unfiltered ? { ...result, items: [...result.items, propagated] } : result
        },
        getInstanceDetail: async (instanceId) => {
          const detail = await runtime.getInstanceDetail(instanceId)
          return detail && instanceId === parentId
            ? { ...detail, incidents: [...detail.incidents, propagated] }
            : detail
        },
      }
    },
    [
      CASE.incidentsRootOnly,
      CASE.detailCalledInstance,
      CASE.incidentsPaging,
      CASE.incidentsNewestFirst,
      CASE.incidentsShareTheirType,
      CASE.incidentsRaisedWithin,
      CASE.incidentsWindowBounds,
      CASE.incidentsByElement,
      CASE.incidentsByType,
      CASE.incidentsCounted,
      CASE.incidentById,
    ],
  ],
  [
    "definitions are listed once per version",
    (runtime) => ({
      listDefinitions: async () => {
        const summaries = await runtime.listDefinitions()
        const versions = await runtime.listVersions(BpmnProcessId(WORLD_PROCESS.order), null)
        const perVersion = versions.map((version) => ({ ...version, latest: version.definition }))
        return [...summaries, ...perVersion]
      },
    }),
    [
      CASE.definitionsLatestVersion,
      CASE.definitionsCounts,
      CASE.definitionsIncidents,
      CASE.verdictAtTheWorldsCounts,
    ],
  ],
  [
    "a count of open root incidents that stops at a cap gives the cap, not what it counted",
    (runtime) => ({
      listDefinitions: async () =>
        (await runtime.listDefinitions()).map((summary) =>
          summary.incidents === 0
            ? summary
            : { ...summary, incidents: COUNTING_STOPS_AT, incidentsAtLeast: true as const },
        ),
    }),
    [CASE.definitionsIncidents, CASE.verdictOfTheWorld, CASE.verdictAtTheWorldsCounts],
  ],
  [
    "an incident names no type",
    (runtime) => ({
      searchIncidents: async (filter, page) => {
        const result = await runtime.searchIncidents(filter, page)
        return { ...result, items: result.items.map((incident) => ({ ...incident, type: " " })) }
      },
    }),
    [CASE.incidentsShareTheirType, CASE.incidentsByType, CASE.incidentById],
  ],
  [
    "an incident's type carries the incident's id",
    (runtime) => ({
      searchIncidents: async (filter, page) => {
        const result = await runtime.searchIncidents(filter, page)
        return {
          ...result,
          items: result.items.map((incident) => ({
            ...incident,
            type: `${incident.type}#${incident.id}`,
          })),
        }
      },
    }),
    [CASE.incidentsShareTheirType, CASE.incidentsByType, CASE.incidentById],
  ],
  [
    "every incident is raised at the same element",
    (runtime) => ({
      searchIncidents: async (filter, page) => {
        const result = await runtime.searchIncidents(filter, page)
        const elementId = ElementId(WORLD_ELEMENT.chargePayment)
        return { ...result, items: result.items.map((incident) => ({ ...incident, elementId })) }
      },
    }),
    [
      CASE.incidentsRootOnly,
      CASE.incidentsNameTheirVersion,
      CASE.incidentsShareTheirType,
      CASE.verdictAtTheWorldsCounts,
      CASE.incidentsByElement,
      CASE.incidentsByType,
      CASE.incidentById,
    ],
  ],
]

describe("the verdict and cause laws", () => {
  test.each(SABOTAGES)("catch a runtime where %s", async (_flaw, sabotage, expected) => {
    expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
      [...expected].sort(),
    )
  })
})
