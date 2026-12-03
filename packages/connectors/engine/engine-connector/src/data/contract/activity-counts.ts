/**
 * `engine_activity_counts` on an engine the server reads through the engine contract, a Camunda 8
 * cluster (#767, slice B2), in the form Camunda 7's answer takes (activity-counts-data.ts), read
 * through one runtime a call (`runtimeOf`, c8-core's `C8Runtime`), the caller's where it hands its
 * own (the cockpit's process, cluster-process.ts). What it counts, its versions
 * in each tenant or the one `tenantId` names, is `countedVersionsOf`'s. Per element the counts the
 * web app's process screen draws for one version, summed over the versions that run something
 * (`readContractElementCounts`, D2), and the newest incident raised there among the newest 200 of
 * what is counted (`INCIDENT_SCAN_LIMIT`): the key's, or with `tenantId` or `version` the newest
 * 200 within each counted version that runs an incident, so a scan holds only what is counted
 * (Camunda 7 scans the key's newest 200, in the tenant, and keeps the counted versions' rows).
 * What the contract does not hold is null, never 0: open user tasks and the oldest, jobs without
 * retries, the latest incident of a called instance (a cluster's search by process holds none of a
 * called instance's). A container the cluster left undivided follows engine-core's rule for such a
 * row: its incidents together, their split null, its running a lower bound, all marked
 * `undivided`; summed with a version that split it, that version adds its own and called
 * incidents, and its instances waiting on an incident inside count as running. The versions and the element statistics are primary; the diagram and the newest
 * incidents are enrichments, null where their read failed, the caller's cancellation failing the
 * call, and an answer that misses one is kept for no one. The answer stands on a floor of 30 s per
 * configured engine and arguments that every caller shares (owner decision Q9 of #767: everyone
 * reads a cluster through the server's one client), its versions' statistics read with it alone.
 */

import type { DiagramBadge } from "@miragon/pulse-board/builder"
import {
  BpmnProcessId,
  DefinitionId,
  type Incident,
  type IncidentFilter,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { bpmnProcessNameOf, readBpmnNames } from "@miragon/pulse-widget-shell/server"
import { diagramXmlOf } from "../../lib/engine/diagram-xml.js"
import { partOf, sharedSince } from "../../lib/engine/runtime-parts.js"
import { createOwnerCache } from "../../lib/engine/per-engine.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import { boundFailureText } from "../../lib/mcp/failure-text.js"
import { placeOnDiagram } from "../activity-diagram.js"
import {
  type ActivityCountsArgs,
  type ActivityCountsData,
  type ActivityCountsRow,
  byLoad,
  decorationsOf,
  type IncidentNote,
} from "../activity-counts-data.js"
import { INCIDENT_SCAN_LIMIT } from "../engine-reads.js"
import { SCREEN_FLOOR_MS } from "../screens/screen-floor.js"
import { type CountedVersions, countedVersionsOf } from "./counted-versions.js"
import { readContractElementCounts } from "./element-counts.js"
import { enrichment, type Missed } from "./enrichment.js"

/** Answers an engine keeps; past it the least recently used one goes. */
const COUNTS_PER_ENGINE = 32

/**
 * An answer, whether every enrichment of it was read (only such an answer stays) and when the
 * oldest count it took from another part of its call was sent (`sharedSince`), which it names
 * and its floor ages from where that is older than its own start.
 */
interface Answer {
  readonly data: ActivityCountsData
  readonly whole: boolean
  readonly readAt: number
}

/** The floor under the answers: per configured engine and arguments, every caller's. */
const countsFloor = createOwnerCache<Answer>({
  maxEntries: COUNTS_PER_ENGINE,
  maxCallers: 1,
  ttlMs: SCREEN_FLOOR_MS,
  now: () => Date.now(),
  keep: ({ whole }) => whole,
  readAt: ({ readAt }) => readAt,
  shared: true,
})

/**
 * The newest open incidents of what is counted, newest first: the key's, or, where `tenantId` or
 * `version` narrows it, each counted version's that runs an incident (a search by process spans
 * every tenant and version), of the versions counted alone.
 */
async function newestIncidents(
  runtime: ProcessRuntime,
  args: ActivityCountsArgs,
  counted: CountedVersions,
): Promise<Incident[]> {
  const filters: IncidentFilter[] =
    args.version === undefined && args.tenantId === undefined
      ? [{ bpmnProcessId: BpmnProcessId(args.processDefinitionKey) }]
      : counted.troubled.map((id) => ({ definitionId: DefinitionId(id) }))
  const pages = await Promise.all(
    filters.map((filter) => runtime.searchIncidents(filter, { limit: INCIDENT_SCAN_LIMIT })),
  )
  const ids = new Set(counted.versions.map(({ id }) => id))
  return pages
    .flatMap(({ items }) => items)
    .filter((incident) => ids.has(incident.definition.id))
    .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
}

/** The newest incident raised at each element, of the incidents newest first. */
function latestByElement(incidents: readonly Incident[]): Map<string, Incident> {
  const latest = new Map<string, Incident>()
  for (const incident of incidents) {
    if (!latest.has(incident.elementId)) latest.set(incident.elementId, incident)
  }
  return latest
}

const noteOf = (incident: Incident | undefined): IncidentNote | null =>
  incident === undefined
    ? null
    : {
        message: incident.message === "" ? null : boundFailureText(incident.message),
        at: incident.createdAt,
      }

/** An undivided container's marks: its split unknown, the root incidents known to be its own. */
function undividedOf({ undivided, ownIncidentsAtLeast }: DiagramBadge) {
  if (undivided === undefined) return {}
  return { undivided, ...(ownIncidentsAtLeast === undefined ? {} : { ownIncidentsAtLeast }) }
}

/**
 * An element's row: its counts as the engine gives them, what the contract does not hold null; an
 * undivided container's incidents together, their split null and its running a lower bound, marked.
 */
function rowOf(
  statistic: DiagramBadge,
  place: ReturnType<typeof placeOnDiagram>,
  latest: Incident | undefined,
): ActivityCountsRow {
  const { activityName, inDiagram } = place(statistic.elementId)
  return {
    activityId: statistic.elementId,
    name: activityName,
    inDiagram,
    running: statistic.active,
    openTasks: null,
    oldestOpenTask: null,
    incidents: statistic.incidents,
    incidentsInCalledInstances:
      statistic.undivided === undefined ? statistic.incidentsInCalledInstances : null,
    failedJobs: null,
    latestIncident: statistic.incidents > 0 ? noteOf(latest) : null,
    latestIncidentInCalledInstances: null,
    ...undividedOf(statistic),
  }
}

/**
 * The diagram, then the counts of the versions held, through the call's runtime: a version's
 * statistics that read the diagram for its containers then find it read.
 */
async function diagramAndCounts(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  counted: CountedVersions,
  missed: Missed,
) {
  const xml = await enrichment(diagramXmlOf(engine, counted.diagram.id, runtime), missed)
  return { xml, elements: await readContractElementCounts(runtime, counted.held) }
}

async function readActivityCounts(
  engine: ResolvedContractEngine,
  args: ActivityCountsArgs,
  nowMs: number,
  runtime: ProcessRuntime,
): Promise<Answer> {
  const missed: Missed = { part: false }
  const counted = await countedVersionsOf(engine, runtime, args)
  const { diagram } = counted
  const [{ xml, elements }, incidents] = await Promise.all([
    diagramAndCounts(engine, runtime, counted, missed),
    counted.troubled.length > 0
      ? enrichment(newestIncidents(runtime, args, counted), missed)
      : null,
  ])
  const place = placeOnDiagram(xml)
  const latest = latestByElement(incidents ?? [])
  const rows = [...elements.values()]
    .map((statistic) => ({
      statistic,
      row: rowOf(statistic, place, latest.get(statistic.elementId)),
    }))
    .sort((left, right) => byLoad(left.row, right.row))
  const key = args.processDefinitionKey
  const readAt = sharedSince(runtime)
  const data: ActivityCountsData = {
    engine: engine.engineId,
    processDefinitionKey: key,
    ...counted.tenants,
    processDefinitionName: diagram.name ?? bpmnProcessNameOf(readBpmnNames(xml ?? ""), key),
    asOf: new Date(Math.min(nowMs, readAt)).toISOString(),
    definitionId: diagram.id,
    version: diagram.version,
    versionsCounted: counted.versions.length,
    decorations: decorationsOf(
      xml,
      rows.map(({ statistic }) => statistic),
    ),
    activities: rows.map(({ row }) => row),
  }
  return { data, whole: !missed.part, readAt }
}

/** How the counts are read: when, and the runtime of the call. */
interface CountsRead {
  readonly nowMs?: number
  /** The call's runtime, which its other reads share; on a miss a runtime of its own. */
  readonly runtime?: ProcessRuntime
}

/**
 * The counts of `args` on `engine`, kept for 30 s per configured engine and arguments, the tenant
 * among them, for every caller, read through the call's `runtime` where it names one.
 */
export async function buildContractActivityCounts(
  engine: ResolvedContractEngine,
  args: ActivityCountsArgs,
  { nowMs, runtime }: CountsRead = {},
): Promise<ActivityCountsData> {
  const id = JSON.stringify([
    args.processDefinitionKey,
    args.tenantId ?? null,
    args.version ?? null,
  ])
  const answer = await countsFloor(engine.backend, id, () =>
    readActivityCounts(engine, args, nowMs ?? Date.now(), partOf(engine, runtime)),
  )
  return answer.data
}
