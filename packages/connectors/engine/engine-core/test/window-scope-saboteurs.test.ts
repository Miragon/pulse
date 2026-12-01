import { describe, expect, test } from "vitest"
import type { IncidentFilter, InstanceFilter } from "../src/index.js"
import { CASE, type CaseName } from "../src/testing/index.js"
import { SabotagedRuntime, type Sabotage } from "./support/sabotaged-runtime.js"
import { INSTANCE_BOUNDS, RAISE_BOUNDS, hasAny, without } from "./support/window-filters.js"

type HeldByTheTenantLaws = "tenantId"

type InstanceField = Exclude<
  keyof InstanceFilter,
  (typeof INSTANCE_BOUNDS)[number] | HeldByTheTenantLaws
>

type IncidentField = Exclude<
  keyof IncidentFilter,
  (typeof RAISE_BOUNDS)[number] | HeldByTheTenantLaws
>

function instancesDropping(field: InstanceField): Sabotage {
  const dropped = (filter: InstanceFilter): InstanceFilter =>
    hasAny(filter, INSTANCE_BOUNDS) ? without(filter, [field]) : filter
  return (runtime) => ({
    searchInstances: (filter, page) => runtime.searchInstances(dropped(filter), page),
    countInstances: (filter) => runtime.countInstances(dropped(filter)),
  })
}

function incidentsDropping(field: IncidentField): Sabotage {
  return (runtime) => ({
    searchIncidents: (filter, page) =>
      runtime.searchIncidents(
        hasAny(filter, RAISE_BOUNDS) ? without(filter, [field]) : filter,
        page,
      ),
  })
}

const EVERY_INSTANCE_FIELD = {
  bpmnProcessId: [CASE.instancesStartedWithin, CASE.instancesWindowBounds],
  definitionId: [CASE.instancesStartedWithin],
  lifecycle: [CASE.instancesStartedWithin, CASE.instancesEndedWithin],
  withIncident: [CASE.instancesStartedWithin],
  businessKey: [CASE.instancesStartedWithin, CASE.instancesEndedWithin],
  activeElementId: [CASE.instancesStartedWithin, CASE.instancesEndedWithin],
  instanceIds: [CASE.instancesStartedWithin],
  variables: [CASE.instancesStartedWithin, CASE.instancesEndedWithin],
} as const satisfies Record<InstanceField, readonly CaseName[]>

const EVERY_INCIDENT_FIELD = {
  bpmnProcessId: [CASE.incidentsRaisedWithin],
  definitionId: [CASE.incidentsRaisedWithin],
  instanceId: [CASE.incidentsRaisedWithin],
  elementId: [CASE.incidentsRaisedWithin],
  type: [CASE.incidentsRaisedWithin],
} as const satisfies Record<IncidentField, readonly CaseName[]>

describe("the window laws hold a window to every other field of its filter", () => {
  test.each(Object.entries(EVERY_INSTANCE_FIELD))(
    "catch an instance search and count whose window drops %s",
    async (field, expected) => {
      const sabotage = instancesDropping(field as InstanceField)
      expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
        [...expected].sort(),
      )
    },
  )

  test.each(Object.entries(EVERY_INCIDENT_FIELD))(
    "catch an incident search whose window drops %s",
    async (field, expected) => {
      const sabotage = incidentsDropping(field as IncidentField)
      expect(await SabotagedRuntime.failingCases(SabotagedRuntime.with(sabotage))).toEqual(
        [...expected].sort(),
      )
    },
  )
})
