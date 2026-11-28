import { describe, expect, it } from "vitest"
import { definitionStatisticsOf } from "./definition-statistics.js"
import { type FindingInput, findings } from "./findings.js"
import { groupIncidents } from "./status.js"
import { NOW, statistics } from "./testing/status.js"

/**
 * The findings of a key's incident groups per process (owner decision 2026-11-28, W2-5 of #689):
 * the same failure in a key's two tenants is two groups, so each finding names its group's tenant
 * as the rows do, and its step carries the tenant: the incidents list narrows to it, a retry by key
 * spans every tenant of the key.
 */

/** A version of `key` in `tenantId` (none for null) with one root incident. */
function inTenant(key: string, tenantId: string | null) {
  const row = statistics(key, 1, [1, 0, 1])
  const id = `${key}:1:${tenantId ?? "none"}`
  return { ...row, id, definition: { ...row.definition, id, tenantId } }
}

const LABEL = definitionStatisticsOf([
  inTenant("label", null),
  inTenant("label", "north"),
  inTenant("label", "south"),
])

const failure = (id: string, definitionId: string, incidentType = "failedJob") => ({
  id,
  rootCauseIncidentId: id,
  incidentType,
  activityId: "render",
  processDefinitionId: definitionId,
  processInstanceId: `pi-${id}`,
  incidentMessage: "Printer offline",
  incidentTimestamp: "2026-01-01T10:00:00.000+0000",
})

const QUIET: Omit<FindingInput, "incidents"> = {
  jobs: { executable: 0, overdue: 0 },
  externalTasks: [],
  batches: [],
  staleAfterMs: 300_000,
  now: NOW,
}

function groupsOf(incidentType: string) {
  const incidents = ["label:1:north", "label:1:south", "label:1:none"].map((definitionId, at) =>
    failure(`i${String(at)}`, definitionId, incidentType),
  )
  return groupIncidents(incidents, LABEL).groups
}

describe("the findings of a key's incident groups in two tenants", () => {
  it("name each group's tenant, so the same failure reads apart, and none for the one without", () => {
    const messages = findings({ ...QUIET, incidents: groupsOf("failedJob") }).map(
      (finding) => finding.message,
    )
    expect(messages).toEqual([
      "1 failedJob incident at label/render in tenant north: Printer offline",
      "1 failedJob incident at label/render in tenant south: Printer offline",
      "1 failedJob incident at label/render: Printer offline",
    ])
  })

  it("carry the group's tenant on a retry and on an incident list, none where it has none", () => {
    expect(groupsOf("failedJob").map((group) => group.next)).toEqual([
      { action: "retryActivity", processDefinitionKey: "label", activityId: "render" },
      {
        action: "retryActivity",
        processDefinitionKey: "label",
        tenantId: "north",
        activityId: "render",
      },
      {
        action: "retryActivity",
        processDefinitionKey: "label",
        tenantId: "south",
        activityId: "render",
      },
    ])
    expect(groupsOf("conditionalEvent").map((group) => group.next)).toEqual([
      { action: "listIncidentsAtActivity", processDefinitionKey: "label", activityId: "render" },
      {
        action: "listIncidentsAtActivity",
        processDefinitionKey: "label",
        tenantId: "north",
        activityId: "render",
      },
      {
        action: "listIncidentsAtActivity",
        processDefinitionKey: "label",
        tenantId: "south",
        activityId: "render",
      },
    ])
  })
})
