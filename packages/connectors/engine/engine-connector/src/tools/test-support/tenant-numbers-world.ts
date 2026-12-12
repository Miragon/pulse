import type { FakeReply, RecordedRequest } from "./fake-engine.js"

/**
 * The world of the process number tools' tenant tests (W2-5 of #689): the key `label` deployed
 * without a tenant (v1), in `pulse-north` (v1 and v2) and in `pulse-south` (v1), each tenant's runs
 * counted apart by the engine's tenant filter (`tenantIdIn`, `withoutTenantId`) and each version's
 * by its id (`processDefinitionId`), its statistics a row per version with its tenant, its history
 * empty but written.
 */

export const NONE_V1 = "label:1:none"
export const NORTH_V1 = "label:1:north"
export const NORTH_V2 = "label:2:north"
export const SOUTH_V1 = "label:1:south"

interface Version {
  readonly id: string
  readonly version: number
  readonly tenantId: string | null
  readonly running: number
  readonly incidents: number
}

const VERSIONS: readonly Version[] = [
  { id: NORTH_V2, version: 2, tenantId: "pulse-north", running: 3, incidents: 2 },
  { id: NONE_V1, version: 1, tenantId: null, running: 5, incidents: 0 },
  { id: NORTH_V1, version: 1, tenantId: "pulse-north", running: 1, incidents: 1 },
  { id: SOUTH_V1, version: 1, tenantId: "pulse-south", running: 7, incidents: 4 },
]

/** The versions a query keeps: one version's, one tenant's, those of none, or every one. */
function inTenant(query: Record<string, string>): readonly Version[] {
  if (query.processDefinitionId !== undefined) {
    return VERSIONS.filter((v) => v.id === query.processDefinitionId)
  }
  if (query.withoutTenantId === "true") return VERSIONS.filter((v) => v.tenantId === null)
  const named = query.tenantIdIn?.split(",")
  return named === undefined ? VERSIONS : VERSIONS.filter((v) => named.includes(v.tenantId ?? ""))
}

const sum = (versions: readonly Version[], of: (version: Version) => number) =>
  versions.reduce((total, version) => total + of(version), 0)

const XML =
  '<?xml version="1.0"?><bpmn:definitions><bpmn:process id="label" name="Print label">' +
  '<bpmn:startEvent id="start"/><bpmn:serviceTask id="render" name="Render label"/>' +
  '<bpmn:userTask id="check" name="Check label"/><bpmn:endEvent id="printed" name="Printed"/>' +
  "</bpmn:process></bpmn:definitions>"

/** One version's element statistics: its runs at the user task, its incidents at the render. */
function elementStatistics(version: Version) {
  const incidents = [{ incidentType: "failedJob", incidentCount: version.incidents }]
  return [
    { id: "check", instances: version.running, failedJobs: 0, incidents: [] },
    { id: "render", instances: version.incidents, failedJobs: 0, incidents },
  ]
}

/** An incident at the render of `version`, raised its index in VERSIONS minutes past 10. */
function incidentOf(version: Version) {
  const minute = VERSIONS.indexOf(version)
  return {
    id: `inc-${version.id}`,
    incidentType: "failedJob",
    activityId: "render",
    processDefinitionId: version.id,
    processInstanceId: `pi-${version.id}`,
    incidentMessage: `printer offline in ${version.tenantId ?? "none"}`,
    incidentTimestamp: `2026-11-24T10:${String(minute).padStart(2, "0")}:00.000+0000`,
    rootCauseIncidentId: `inc-${version.id}`,
    tenantId: version.tenantId,
  }
}

/** Per path, the runtime's answer to a query. */
const ANSWERS: Readonly<Record<string, (query: Record<string, string>) => unknown>> = {
  "/process-definition": () =>
    VERSIONS.map(({ id, version, tenantId }) => ({
      id,
      key: "label",
      name: null,
      version,
      tenantId,
    })),
  "/process-definition/statistics": () =>
    VERSIONS.map((v) => ({
      id: v.id,
      instances: v.running,
      failedJobs: 0,
      incidents: [{ incidentType: "failedJob", incidentCount: v.incidents }],
      definition: { id: v.id, key: "label", version: v.version, tenantId: v.tenantId },
    })),
  "/process-instance/count": (query) => ({
    count: sum(inTenant(query), (v) => (query.withIncident ? v.incidents : v.running)),
  }),
  "/process-instance": () => [{ id: "running-1" }],
  "/job/count": (query) => ({ count: sum(inTenant(query), (v) => v.incidents) }),
  // A task per run at the user task, none at the render, whose tokens wait at failed jobs.
  "/task/count": (query) => ({
    count: query.taskDefinitionKey === "render" ? 0 : sum(inTenant(query), (v) => v.running),
  }),
  "/task": () => [{ id: "t-1", created: "2026-11-20T08:00:00.000+0000" }],
  "/history/process-instance/count": () => ({ count: 0 }),
  "/history/process-instance": () => [{ id: "running-1" }],
  "/incident": (query) =>
    inTenant(query)
      .filter((v) => v.incidents > 0)
      .map((v) => incidentOf(v)),
}

/** The fake engine of the tenant world. */
export function tenantNumbersWorld(request: RecordedRequest): FakeReply {
  const { path, query } = request
  if (/^\/process-definition\/.+\/xml$/.test(path)) return { body: { bpmn20Xml: XML } }
  const statistics = /^\/process-definition\/(.+)\/statistics$/.exec(path)
  const version = VERSIONS.find((v) => v.id === decodeURIComponent(statistics?.[1] ?? ""))
  if (version !== undefined) return { body: elementStatistics(version) }
  const answer = ANSWERS[path]
  if (answer !== undefined) return { body: answer(query) }
  return { status: 404, body: { type: "NotFoundException", message: `no ${path}` } }
}
