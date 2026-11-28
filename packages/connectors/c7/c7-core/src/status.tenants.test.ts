import { describe, expect, it } from "vitest"
import { definitionStatisticsOf } from "./definition-statistics.js"
import { definitionStatus, groupIncidents } from "./status.js"
import { statistics } from "./testing/status.js"

/**
 * The status triage per process (owner decision 2026-11-28, W2-5 of #689): a process is a key in one
 * tenant, so its definitions and its incident groups take a key in two tenants as two processes,
 * each naming its tenant where it has one, as the overview's definitions table does.
 */

/** A version of `key` in `tenantId` (none for null), counting `[instances, failedJobs, incidents]`. */
function inTenant(
  key: string,
  version: number,
  tenantId: string | null,
  counts: readonly [number, number, number],
) {
  const row = statistics(key, version, counts)
  const id = `${key}:${version}:${tenantId ?? "none"}`
  return { ...row, id, definition: { ...row.definition, id, tenantId } }
}

const LABEL_IN_THREE = definitionStatisticsOf([
  inTenant("label", 1, null, [0, 0, 0]),
  inTenant("label", 2, "south", [1, 0, 1]),
  inTenant("label", 1, "north", [2, 0, 1]),
  inTenant("label", 3, "north", [1, 1, 0]),
])

const failure = (id: string, definitionId: string, extra: Record<string, unknown> = {}) => ({
  id,
  rootCauseIncidentId: id,
  incidentType: "failedJob",
  activityId: "render",
  processDefinitionId: definitionId,
  processInstanceId: `pi-${id}`,
  incidentMessage: "Printer offline",
  incidentTimestamp: "2026-01-01T10:00:00.000+0000",
  ...extra,
})

describe("the definitions of the status triage, per process", () => {
  it("are a row per tenant of a key, its tenant named, its latest version its tenant's own", () => {
    expect(definitionStatus(LABEL_IN_THREE, [])).toEqual([
      {
        key: "label",
        tenantId: "north",
        name: "label v3",
        latestVersion: 3,
        versions: 2,
        instances: 3,
        failedJobs: 1,
        incidents: 1,
      },
      {
        key: "label",
        tenantId: "south",
        name: "label v2",
        latestVersion: 2,
        versions: 1,
        instances: 1,
        failedJobs: 0,
        incidents: 1,
      },
    ])
  })

  it("hold a named key's every process, the one without a tenant first among equals, unnamed", () => {
    const rows = definitionStatus(LABEL_IN_THREE, ["label"])
    expect(rows.map(({ tenantId, incidents }) => [tenantId, incidents])).toEqual([
      ["north", 1],
      ["south", 1],
      [undefined, 0],
    ])
    expect(rows[2]).not.toHaveProperty("tenantId")
    const tied = definitionStatisticsOf([
      inTenant("label", 1, "south", [0, 0, 0]),
      inTenant("label", 1, null, [0, 0, 0]),
      inTenant("label", 1, "north", [0, 0, 0]),
    ])
    expect(definitionStatus(tied, ["label"]).map(({ tenantId }) => tenantId)).toEqual([
      undefined,
      "north",
      "south",
    ])
  })
})

describe("the incident groups of the status triage, per process", () => {
  it("keep the same failure of a key in two tenants apart, each naming its version's tenant", () => {
    const grouped = groupIncidents(
      [
        failure("s1", "label:2:south"),
        failure("n1", "label:1:north", { incidentTimestamp: "2026-01-01T09:00:00.000+0000" }),
        failure("n2", "label:3:north", { incidentTimestamp: "2026-01-01T09:30:00.000+0000" }),
      ],
      LABEL_IN_THREE,
    )
    expect(
      grouped.groups.map(({ processDefinitionKey, tenantId, count, processInstanceIds }) => ({
        processDefinitionKey,
        tenantId,
        count,
        processInstanceIds,
      })),
    ).toEqual([
      {
        processDefinitionKey: "label",
        tenantId: "north",
        count: 2,
        processInstanceIds: ["pi-n2", "pi-n1"],
      },
      { processDefinitionKey: "label", tenantId: "south", count: 1, processInstanceIds: ["pi-s1"] },
    ])
  })

  it("name no tenant for a version without one, whatever tenant its instance got", () => {
    const grouped = groupIncidents(
      [failure("shared", "label:1:none", { tenantId: "north" }), failure("own", "label:1:none")],
      LABEL_IN_THREE,
    )
    expect(grouped.groups).toHaveLength(1)
    expect(grouped.groups[0]).not.toHaveProperty("tenantId")
    expect(grouped.groups[0]?.count).toBe(2)
  })

  it("take the incident's own tenant where the statistics list no version of it", () => {
    const grouped = groupIncidents(
      [failure("late", "label:9:east", { tenantId: "east" }), failure("bare", "label:8:west")],
      LABEL_IN_THREE,
    )
    expect(grouped.groups.map(({ tenantId }) => tenantId)).toEqual([undefined, "east"])
  })

  it("break a tie of equal groups by their tenants, the one without first", () => {
    const tied = definitionStatisticsOf([
      inTenant("label", 1, "south", [1, 0, 1]),
      inTenant("label", 1, null, [1, 0, 1]),
    ])
    const grouped = groupIncidents(
      [failure("s", "label:1:south"), failure("o", "label:1:none")],
      tied,
    )
    expect(grouped.groups.map(({ tenantId }) => tenantId)).toEqual([undefined, "south"])
  })
})
