import type { Client } from "@miragon/pulse-c7-client"
import { elementOfActivity, isRootIncident } from "@miragon/pulse-c7-core"
import { type DiagramBadge, DiagramBadges } from "@miragon/pulse-board/builder"
import { ElementId } from "@miragon/pulse-engine-core"
import {
  DiagramDecorations,
  type ElementBadgeData,
  type ElementDecorationData,
} from "@miragon/pulse-screens"
import { bpmnProcessNameOf, readBpmnNames } from "@miragon/pulse-widget-shell/server"
import { createCallerCache } from "../lib/engine/per-engine.js"
import { boundFailureText } from "../lib/mcp/failure-text.js"
import { placeOnDiagram } from "./activity-diagram.js"
import { type WatchedAnswer, withPartsWatched } from "./answer-parts.js"
import {
  type OpenTasks,
  openTasksOf,
  taskElementsOf,
  type TaskScope,
} from "./activity-open-tasks.js"
import {
  type CountScope,
  countScopeOf,
  countedVersions,
  numberedVersions,
  tenantsCounted,
  type TenantsCounted,
} from "./counted-process.js"
import {
  type DefinitionVersion,
  fetchDefinitionVersions,
  fetchDefinitionXml,
} from "./definition-info.js"
import { type ElementCounts, readElementCountsWithHolders } from "./element-counts.js"
import { optional } from "./engine-reads.js"
import {
  fetchRootIncidents,
  type IncidentRow,
  mergedScans,
  scanIncidents,
} from "./incident-scan.js"
import { SCREEN_FLOOR_MS } from "./screens/screen-floor.js"

/**
 * A key's counts per activity (`engine_activity_counts`), the element counts the cockpit reads too:
 * with no version, every deployed version of the key in every tenant summed onto its newest
 * version's diagram, of its process in one tenant alone where `tenantId` names one, its newest
 * version's diagram that tenant's (`counted-process.ts`; the process flow's "Running" sums one
 * process's, a key in one tenant, so the two agree with the tenant named); with one, that version's
 * on its own diagram, the tenant's where named, as the web app's process screen reads it, else that
 * number in each tenant that has it, the tenants named, on the first one's diagram (the version of
 * none first, then by tenant). Per element the tokens without those a root incident raised there holds, the
 * open root incidents raised there and, apart, the incidents of the instances it called, its jobs
 * without retries (`readElementCountsWithHolders`, on its floor of 30 s per caller), and its open
 * user tasks with the oldest (a count per element whose token may wait at one, `taskElementsOf`:
 * a user task of the diagram or an element it cannot tell, a root incident's token among them, and
 * an element where another version's tokens lie). The decorations are the screens'
 * diagram form (`DiagramDecorations` over `DiagramBadges`, an incident inside a collapsed
 * subprocess on its shape too) without call links. No XML: the definition id names the diagram.
 * This is Camunda 7's read; a Camunda 8 cluster answers in the same form through the engine
 * contract (`contract/activity-counts.ts`), its counts the contract does not hold null, a container
 * it left undivided marked so (`undivided`, engine-core's rule for such a row), its jobs without
 * retries a lower bound where it stopped counting or a job names no element (`failedJobsAtLeast`),
 * its open user tasks one where it stopped counting (`openTasksAtLeast`).
 */

/** An incident's message and when it was raised. */
export interface IncidentNote {
  message: string | null
  at: string
}

export interface ActivityCountsRow {
  activityId: string
  /** Its name in the diagram counted on; null where the diagram does not name it. */
  name: string | null
  /** False where only another version has it; null where the diagram could not be read. */
  inDiagram: boolean | null
  /** Tokens without those a root incident raised here holds; a lower bound where `undivided`. */
  running: number
  /**
   * Open user tasks here; on a Camunda 8 cluster counted through the engine contract, the
   * job-worker ones among them (#841 U3), a lower bound where `openTasksAtLeast`, null where a
   * Camunda user task runs a token while the cluster lists no task there (a grant it lacks, or its
   * exporter lagging) and where the cockpit's process on a cluster reads them as an enrichment and
   * a count failed.
   */
  openTasks: number | null
  /** Set where a Camunda 8 cluster stopped counting them (past 10,000). Camunda 7 never sets it. */
  openTasksAtLeast?: true
  /**
   * When its oldest open task was created; null without one, and on a Camunda 8 cluster where it
   * counts job-worker user tasks, which its task search does not list.
   */
  oldestOpenTask: string | null
  /**
   * Open root incidents raised here; where `undivided`, its own incidents together with those of
   * the instances it called and, from each version that left it undivided, those inside it: a
   * version that split it counts its inside incidents at the elements inside, and its instances
   * waiting there in `running`.
   */
  incidents: number
  /**
   * Open incidents of the instances it called: copies, counted in the called process; null where
   * `undivided`, since how `incidents` splits is unknown there.
   */
  incidentsInCalledInstances: number | null
  /**
   * Open jobs without retries here; on a Camunda 8 cluster counted where a version counted shows
   * an incident raised there, else none (#841 J6), a lower bound where `failedJobsAtLeast`. The
   * tool's answer always counts them (a failed count fails the call); null only where the
   * cockpit's process on a cluster reads them as an enrichment and a count failed.
   */
  failedJobs: number | null
  /**
   * Set where a Camunda 8 cluster's count is a lower bound: it stopped counting (past 10,000), or a
   * version counted holds jobs without retries that name no element (8.9 with Elasticsearch or
   * OpenSearch). Camunda 7 never sets it.
   */
  failedJobsAtLeast?: true
  /**
   * The newest of its incidents of each kind; null where it holds none, or where its newest lies
   * past the newest 200 incidents of the process (`INCIDENT_SCAN_LIMIT`), as in the cockpit.
   */
  latestIncident: IncidentNote | null
  /**
   * Its message is the called instance's root incident's, which the copy stands for; null on a
   * Camunda 8 cluster, whose search by process holds no incident of a called instance.
   */
  latestIncidentInCalledInstances: IncidentNote | null
  /**
   * Set where a Camunda 8 cluster left the container undivided in a version counted (its search of
   * the incidents raised there stopped counting): `incidents` holds them together, the split is
   * unknown, `running` a lower bound (engine-core's rule for such a row). Camunda 7 never sets it.
   */
  undivided?: true
  /** Where `undivided`, the root incidents known to be raised here (a version that split it). */
  ownIncidentsAtLeast?: number
}

/** A row of Camunda 7's, every count of which the engine knows. */
interface CountedRow extends ActivityCountsRow {
  incidentsInCalledInstances: number
}

export type ActivityCountsData = ActivityCounts & TenantsCounted

interface ActivityCounts {
  engine: string
  processDefinitionKey: string
  processDefinitionName: string | null
  /** When the oldest of its reads was sent, one kept from an earlier call among them (ISO). */
  asOf: string
  /**
   * The version whose diagram the counts go on: the one asked for (without a tenant, the first of
   * that number in its tenants), else the latest.
   */
  definitionId: string
  version: number
  /** The versions summed: the one asked for (one per tenant that has it), else every deployed one. */
  versionsCounted: number
  decorations: ElementDecorationData[]
  activities: ActivityCountsRow[]
}

export interface ActivityCountsArgs {
  processDefinitionKey: string
  /** A process's tenant: that process alone; without it the key in every tenant. */
  tenantId?: string
  version?: number
}

/** The answers kept per engine and caller at most; past it the caller's least recently used one goes. */
const COUNTS_FLOOR_ENTRIES = 4

/**
 * Callers whose answers an engine keeps; past it the least recently active caller's go. Per engine
 * at most COUNTS_FLOOR_CALLERS × COUNTS_FLOOR_ENTRIES (128) answers.
 */
const COUNTS_FLOOR_CALLERS = 32

/** An answer, and when the element counts it sums were read (`ElementCountsRead.readAt`). */
interface Answer {
  readonly data: ActivityCountsData
  readonly readAt: number
}

/**
 * The floor under the counts: a caller's same call within SCREEN_FLOOR_MS (30 s) gets the answer
 * read before, its 30 s running from the oldest of the element counts under it, which stand on a
 * floor of their own (`readElementCounts`). Per engine client and CALLER; a failed read is not
 * kept, nor an answer that misses a part (`withPartsWatched`), and a write on the engine drops every
 * caller's (`dropOnWrite`), as on a cluster, so the model counts what its write did.
 */
const countsFloor = createCallerCache<WatchedAnswer<Answer>>({
  maxEntries: COUNTS_FLOOR_ENTRIES,
  maxCallers: COUNTS_FLOOR_CALLERS,
  ttlMs: SCREEN_FLOOR_MS,
  now: () => Date.now(),
  keep: ({ complete }) => complete,
  readAt: ({ value }) => value.readAt,
  dropOnWrite: true,
})

interface LatestIncidents {
  own?: IncidentRow
  called?: IncidentRow
}

/**
 * Per element, the newest incident of each kind the scan (newest first) holds, one at a
 * multi-instance body at the activity it repeats, where the counts lie (`elementOfActivity`).
 */
function latestIncidents(rows: readonly IncidentRow[]): Map<string, LatestIncidents> {
  const latest = new Map<string, LatestIncidents>()
  for (const row of rows) {
    const element = elementOfActivity(row.activityId)
    const rowsOfElement = latest.get(element) ?? {}
    rowsOfElement[isRootIncident(row) ? "own" : "called"] ??= row
    latest.set(element, rowsOfElement)
  }
  return latest
}

/** An incident's note: its message (a copy's, which holds none, its root incident's) and time. */
function noteOf(
  row: IncidentRow | undefined,
  message: string | null | undefined,
): IncidentNote | null {
  if (row === undefined) return null
  return { message: message ? boundFailureText(message) : null, at: row.incidentTimestamp }
}

/** A row's figures: the element's counts and its open tasks (none where none were counted). */
function countsOf(counts: ElementCounts, open: OpenTasks | undefined) {
  return {
    running: counts.active,
    openTasks: open?.count ?? 0,
    oldestOpenTask: open?.oldest ?? null,
    incidents: counts.incidents,
    incidentsInCalledInstances: counts.incidentsInCalledInstances,
    failedJobs: counts.failedJobs,
  }
}

const holdsAny = (counts: ElementCounts) =>
  counts.active + counts.incidents + counts.incidentsInCalledInstances + counts.failedJobs > 0

/** The versions counted and their diagram, the runs their tasks and incidents are read in. */
interface Counted {
  readonly diagram: DefinitionVersion
  readonly versions: readonly DefinitionVersion[]
  /** The open tasks' scopes, summed: each version's, else the key's of the scope's runs. */
  readonly tasks: readonly TaskScope[]
  /** The incident scans' scopes: each version's, else the key's, its tenant's runs where named. */
  readonly scans: readonly Parameters<typeof scanIncidents>[1][]
  readonly tenants: TenantsCounted
}

/**
 * What the counts of `args` count. PRIMARY: an unknown key, or a tenant without it, is a not-found
 * error, never a view of zeros, and so is a version number the scope does not hold.
 */
async function countedOf(client: Client, args: ActivityCountsArgs): Promise<Counted> {
  const key = args.processDefinitionKey
  const scope: CountScope = countScopeOf(key, args.tenantId)
  const deployed = await fetchDefinitionVersions(client, key)
  const versions = countedVersions(scope, deployed)
  if (args.version !== undefined) {
    const numbered = numberedVersions(scope, versions, args.version)
    const own = numbered.map((version) => ({ processDefinitionId: version.id }))
    const tenants = tenantsCounted(scope, deployed, numbered)
    return { diagram: numbered[0], versions: numbered, tasks: own, scans: own, tenants }
  }
  const tenantIdIn = args.tenantId === undefined ? {} : { tenantIdIn: args.tenantId }
  return {
    diagram: versions[0],
    versions,
    tasks: [{ processDefinitionKey: key, ...scope.runs }],
    scans: [{ processDefinitionKeyIn: key, ...tenantIdIn }],
    tenants: tenantsCounted(scope, deployed),
  }
}

/**
 * The newest incidents of what is counted, newest first: of its versions alone, so a run of
 * another process its tenant filter lets through (a shared version's run a tenant id provider gave
 * the tenant) names no element's latest.
 */
async function scanOf(client: Client, counted: Counted) {
  const scan = mergedScans(
    await Promise.all(counted.scans.map((filter) => scanIncidents(client, filter))),
  )
  const ids = new Set(counted.versions.map((version) => version.id))
  return { ...scan, rows: scan.rows.filter((row) => ids.has(row.processDefinitionId)) }
}

/** Negative where `a` counts more than `b`: an unknown count (null) more than every known one. */
function more(a: number | null, b: number | null): number {
  if (a === b) return 0
  if (a === null || b === null) return a === null ? -1 : 1
  return b - a
}

/**
 * The rows with the most running first, then incidents, the called instances', the id; an unknown
 * split (an undivided container's on a Camunda 8 cluster) before every known one.
 */
export function byLoad(a: ActivityCountsRow, b: ActivityCountsRow): number {
  return (
    b.running - a.running ||
    b.incidents - a.incidents ||
    more(a.incidentsInCalledInstances, b.incidentsInCalledInstances) ||
    a.activityId.localeCompare(b.activityId, "en")
  )
}

/** A badge in the process screen's form: an undivided one's split unknown, null (`ProcessJson`). */
function badgeOf(badge: DiagramBadge): ElementBadgeData {
  const { elementId, active: running, incidents, incidentsInCalledInstances } = badge
  if (badge.undivided === undefined) {
    return { elementId, running, incidents, incidentsInCalledInstances }
  }
  const { ownIncidentsAtLeast } = badge
  return {
    elementId,
    running,
    incidents,
    incidentsInCalledInstances: null,
    undivided: true,
    ...(ownIncidentsAtLeast === undefined ? {} : { ownIncidentsAtLeast }),
  }
}

/**
 * The counts on the diagram: the screens' badges, an incident in a collapsed subprocess on its
 * shape, a container a Camunda 8 cluster left undivided with its incidents together and its running
 * a lower bound, outlined only where root incidents are known to be raised in it.
 */
export function decorationsOf(
  xml: string | null,
  statistics: readonly DiagramBadge[],
): ElementDecorationData[] {
  const badges = DiagramBadges.of(xml ?? "", statistics).map(badgeOf)
  return DiagramDecorations.of({ badges, calls: [] })
}

/** A row's counts as the element statistics its badges are drawn from. */
const statisticOf = (row: CountedRow): DiagramBadge => ({
  elementId: ElementId(row.activityId),
  active: row.running,
  incidents: row.incidents,
  incidentsInCalledInstances: row.incidentsInCalledInstances,
})

async function readActivityCounts(
  client: Client,
  engineId: string,
  args: ActivityCountsArgs,
  nowMs: number,
): Promise<Answer> {
  const key = args.processDefinitionKey
  const counted = await countedOf(client, args)
  const { diagram } = counted
  const ids = counted.versions.map((version) => version.id)
  const [elements, xml] = await Promise.all([
    readElementCountsWithHolders(client, ids),
    // Enrichment: an unread diagram names nothing and rolls nothing up to a collapsed shape.
    optional(fetchDefinitionXml(client, diagram.id), client),
  ])
  const held = [...elements.counts].filter(([, counts]) => holdsAny(counts))
  const withIncidents = held.some(
    ([, counts]) => counts.incidents + counts.incidentsInCalledInstances > 0,
  )
  const [scan, tasksBy] = await Promise.all([
    // Enrichment: the newest incidents name each element's latest; unread, they are unknown.
    withIncidents ? optional(scanOf(client, counted), client) : Promise.resolve(null),
    openTasksOf(client, counted.tasks, taskElementsOf(elements, { id: diagram.id, xml })),
  ])
  const latestBy = latestIncidents(scan?.rows ?? [])
  // Enrichment: a copy holds no message; its root incident's, each read once, names the failure.
  const copies = [...latestBy.values()].flatMap(({ called }) => (called ? [called] : []))
  const roots = await fetchRootIncidents(client, copies)
  const place = placeOnDiagram(xml)
  const activities: CountedRow[] = held
    .map(([activityId, counts]) => {
      const { activityName, inDiagram } = place(activityId)
      const { own, called } = latestBy.get(activityId) ?? {}
      const open = tasksBy.get(activityId)
      return {
        activityId,
        name: activityName,
        inDiagram,
        ...countsOf(counts, open),
        latestIncident: counts.incidents > 0 ? noteOf(own, own?.incidentMessage) : null,
        latestIncidentInCalledInstances:
          counts.incidentsInCalledInstances > 0
            ? noteOf(called, roots.get(called?.id ?? "")?.incidentMessage)
            : null,
      }
    })
    .sort(byLoad)
  const data: ActivityCountsData = {
    engine: engineId,
    processDefinitionKey: key,
    ...counted.tenants,
    processDefinitionName: diagram.name ?? bpmnProcessNameOf(readBpmnNames(xml ?? ""), key),
    asOf: new Date(Math.min(nowMs, elements.readAt)).toISOString(),
    definitionId: diagram.id,
    version: diagram.version,
    versionsCounted: counted.versions.length,
    decorations: decorationsOf(xml, activities.map(statisticOf)),
    activities,
  }
  return { data, readAt: elements.readAt }
}

/**
 * The counts of `args` on the engine behind `client`, kept for 30 s per caller and arguments, the
 * tenant among them.
 */
export async function buildActivityCountsData(
  client: Client,
  engineId: string,
  args: ActivityCountsArgs,
  nowMs?: number,
): Promise<ActivityCountsData> {
  const id = JSON.stringify([
    args.processDefinitionKey,
    args.tenantId ?? null,
    args.version ?? null,
  ])
  const answer = await countsFloor(client, id, () =>
    withPartsWatched(client, (watched) =>
      readActivityCounts(watched, engineId, args, nowMs ?? Date.now()),
    ),
  )
  return answer.value.data
}
