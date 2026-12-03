/**
 * The cockpit's instance list of a Camunda 8 cluster (#767, slice C3; owner decision Q4 a): the
 * shared screens' instance list (`InstanceList` of @miragon/pulse-screens/builder, A3) mapped into
 * the cockpit's view model, read by the builders and on the floors the web app's and the model's
 * lists read (`instance-list-data.ts`, per engine on a cluster), so its rows and counts are theirs
 * (D2). A key's list spans its process's versions in one tenant (#767, B7): the tenant the view
 * names (`onlyTenant`, null for none), else the one the key names on every surface
 * (`listedProcessOf`: none where the key has a version without one, else its first tenant by id),
 * which the answer names where the key holds several, since a cluster's list of a key reads one
 * tenant; a tenant the key has no version in is refused (`UNKNOWN_PROCESS`). Without a key the list
 * is the whole engine's. The All chip lists and counts the running instances, With incident those
 * with an open incident; a count the cluster stopped at is a lower bound (`atLeast`), and the
 * suspended count is null, as Pulse does not count a cluster's suspension (its meaning on 8.10 is
 * unknown). The search matches a whole business key, as the contract matches one on every dialect.
 * What a cluster cannot answer, a business key fragment (`businessKeyLike`), a narrowing by
 * suspension (`active`, `suspended`), an offset (`firstResult` past the first page, or beside
 * `after`) and a page of another size than the list's 50, is refused with words before anything is
 * read, never dropped. The list pages by the cursor of the page before (`after`, from its `next`);
 * it counts on its first page alone, so a later page's counts are null, and a later page reads its
 * rows, and which process its key names only past the floor its first page filled. The engine
 * screen's processes (on their floor, which the overview shares) name a key's process and tell a
 * cluster that lists no process to the server (none deployed, or a client without read rights,
 * which gets empty lists, not an error) from one that runs none: there the list says nothing, no
 * row, every count null, never a 0, and no key called not deployed, as the overview and the
 * incidents say it. They are no part of the list's rows or counts, so where their read fails a
 * key's list reads on (invariant 7). The whole engine's list asks for them only where it holds no
 * row and counts none, and there their failure is the list's: without them it cannot tell a cluster
 * that lists no process from one that runs none or a search that matches nothing.
 */

import {
  RuntimeError,
  type DefinitionSummary,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import type {
  EngineInstanceListData,
  InstanceScopeCode,
  ProcessInstanceListData,
  ScopeCountsData,
} from "@miragon/pulse-screens"
import { InstanceList } from "@miragon/pulse-screens/builder"
import type { ProcessInstancesFeedArgs } from "../../feed-contracts.js"
import { runtimeOf } from "../../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type {
  InstancesCount,
  ListTenant,
  ProcessInstanceRow,
  ProcessInstancesData,
} from "../../view-models.js"
import { readEngineProcesses } from "../screens/engine-screen-data.js"
import {
  buildEngineInstanceListData,
  buildProcessInstanceListData,
} from "../screens/instance-list-data.js"
import { UnknownProcessError } from "../screens/listed-process.js"

/** The scopes the cockpit's list reads on a cluster: its All chip's and its With incident chip's. */
type ListedScope = Extract<InstanceScopeCode, "running" | "withIncident">

/** What a cluster's list says of its counts: each count, unread as null, and which are lower bounds. */
type Counted = Pick<
  ProcessInstancesData,
  "totalCount" | "allCount" | "withIncidentCount" | "suspendedCount" | "atLeast"
>

/** The counts of a page that read none: a later page's, a cluster's that lists no process. */
const UNCOUNTED: Counted = {
  totalCount: null,
  allCount: null,
  withIncidentCount: null,
  suspendedCount: null,
}

/** The refusal of what the cluster `engine` cannot answer: no retry changes it. */
function refusal(engine: ResolvedContractEngine, what: string): RuntimeError {
  return new RuntimeError(
    "unsupported",
    `Engine "${engine.engineId}" is a Camunda 8 cluster, which ${what}.`,
  )
}

const PAGE = String(InstanceList.PAGE_SIZE)

/** Refuses what the cluster cannot answer, before anything is read. */
function refuseUnanswerable(engine: ResolvedContractEngine, args: ProcessInstancesFeedArgs) {
  if (args.businessKeyLike !== undefined) {
    throw refusal(
      engine,
      "matches a business key whole, never a part of it: search for the whole key, without businessKeyLike",
    )
  }
  if (args.active !== undefined || args.suspended !== undefined) {
    throw refusal(
      engine,
      "lists its running instances without telling suspended ones apart: its list is read without active and suspended",
    )
  }
  if (args.firstResult !== undefined && (args.after !== undefined || args.firstResult > 0)) {
    throw refusal(
      engine,
      "pages its instances by the cursor of the page before: a later page is read with after, from the next of the page before, never with firstResult",
    )
  }
  if (args.maxResults !== undefined && args.maxResults !== InstanceList.PAGE_SIZE) {
    throw refusal(engine, `lists its instances ${PAGE} a page: maxResults is ${PAGE} or left out`)
  }
}

/** A row of the cluster's list as the cockpit shows it: its process and version by their fields. */
function rowOf(row: EngineInstanceListData["rows"][number]): ProcessInstanceRow {
  const { definition } = row
  return {
    id: row.id,
    businessKey: row.businessKey ?? null,
    processDefinitionKey: definition.bpmnProcessId,
    ...(definition.tenantId === undefined ? {} : { tenantId: definition.tenantId }),
    processDefinitionName: definition.name ?? null,
    version: definition.version,
    suspended: row.state === "suspended",
    hasIncident: row.hasIncident,
    startTime: row.startedAt ?? null,
  }
}

/** The counts a first page read (`counts`) for `scope`; a later page's none. */
function countedOf(counts: ScopeCountsData | null, scope: ListedScope): Counted {
  if (counts === null) return UNCOUNTED
  const stopped = new Set(counts.atLeast ?? [])
  const atLeast: InstancesCount[] = [
    ...(stopped.has(scope) ? (["totalCount"] as const) : []),
    ...(stopped.has("running") ? (["allCount"] as const) : []),
    ...(stopped.has("withIncident") ? (["withIncidentCount"] as const) : []),
  ]
  return {
    totalCount: counts[scope],
    allCount: counts.running,
    withIncidentCount: counts.withIncident,
    suspendedCount: null,
    ...(atLeast.length === 0 ? {} : { atLeast }),
  }
}

/** The list's question of the screens' builders, in their requests' key order (one floor). */
interface ListRequest {
  readonly scope: ListedScope
  readonly businessKey: string | undefined
  readonly after: string | undefined
}

/** A list as the cockpit shows it: the rows and counts, its process's name, its tenant. */
interface ListedPage {
  readonly list: EngineInstanceListData
  readonly name: string | null
  readonly onlyTenant?: ListTenant
}

/**
 * The engine of a call, its first page's time and its one runtime, which the list and the engine
 * screen's processes read through where their floors hold no answer.
 */
interface ListCall {
  readonly engine: ResolvedContractEngine
  readonly now: () => Date
  readonly runtime: ProcessRuntime
}

/** A key's list as the view asks for it: the key and the tenant it names, if any. */
interface KeyAsked {
  readonly key: string
  readonly onlyTenant: ListTenant | undefined
}

/** The scopes a first page counts: a count in any of them says the cluster lists a process. */
const COUNTED_SCOPES = [
  "running",
  "withIncident",
  "ended",
  "all",
] as const satisfies readonly InstanceScopeCode[]

/** Whether `list` holds no row and counts none, as a cluster that lists no process answers. */
function saysNothing({ rows, counts }: EngineInstanceListData): boolean {
  return rows.length === 0 && (counts === null || COUNTED_SCOPES.every((s) => counts[s] === 0))
}

/**
 * The engine screen's processes of `engine` on their floor (which the overview shares), read at
 * `now`; null where the read failed, since a key's list reads on without them: they name a process
 * and its tenants and tell whether the cluster lists any, never the list's rows or counts.
 */
async function processesOf({ engine, now, runtime }: ListCall) {
  try {
    return await readEngineProcesses(engine, { now, runtime })
  } catch {
    return null
  }
}

/**
 * The list of a key's process across its versions in the tenant the view names, else the one its
 * key names (`listedProcessOf`: a process without a tenant first, else its first tenant by id,
 * whose floor a later page and the model's list of the key read alike): refused where the view
 * asked for the runs in none and the key names a tenant.
 */
async function keyListOf(
  { engine, runtime }: ListCall,
  request: ListRequest,
  { key, onlyTenant }: KeyAsked,
): Promise<ProcessInstanceListData> {
  const tenantId = typeof onlyTenant === "string" ? onlyTenant : undefined
  const list = await buildProcessInstanceListData(
    engine,
    { ...request, process: key, tenantId },
    { runtime },
  )
  if (onlyTenant === null && list.process.tenantId !== undefined) {
    throw new UnknownProcessError(key, null, engine.engineId)
  }
  return list
}

/**
 * The tenant the answer names: the one the view named, else the one read (null for none) where
 * the key holds several, or where the processes went unread and it cannot tell; none where the key
 * holds one, whose list is the key's.
 */
function tenantNamed(
  onlyTenant: ListTenant | undefined,
  ofKey: readonly DefinitionSummary[] | undefined,
  read: ListTenant,
): { onlyTenant?: ListTenant } {
  if (onlyTenant !== undefined) return { onlyTenant }
  if (ofKey === undefined) return { onlyTenant: read }
  return new Set(ofKey.map(({ latest }) => latest.tenantId)).size > 1 ? { onlyTenant: read } : {}
}

/** The page of a cluster that lists no process to the server: no row, no count, read at `asOf`. */
function unlistedOf(asOf: Date, key: string | undefined, onlyTenant: ListTenant | undefined) {
  const list: EngineInstanceListData = {
    engine: "",
    asOf: asOf.toISOString(),
    rows: [],
    next: null,
    counts: null,
    refusedVariableConditions: [],
  }
  return {
    list,
    name: null,
    ...(key === undefined || onlyTenant === undefined ? {} : { onlyTenant }),
  }
}

/**
 * A key's first page: the engine screen's processes first, for its process's name, whether the key
 * holds several tenants and whether the cluster lists any (where it lists none, nothing more is
 * read and no key is called not deployed); then the list. Where the processes went unread, the
 * list reads on: its name the first row's, its tenant named.
 */
async function firstKeyPage(
  call: ListCall,
  request: ListRequest,
  { key, onlyTenant }: KeyAsked,
): Promise<ListedPage> {
  const processes = await processesOf(call)
  if (processes?.definitions.length === 0) return unlistedOf(processes.asOf, key, onlyTenant)
  const list = await keyListOf(call, request, { key, onlyTenant })
  const read = list.process.tenantId ?? null
  const ofKey = processes?.definitions.filter(({ latest }) => latest.bpmnProcessId === key)
  const named = ofKey?.find(({ latest }) => latest.tenantId === read)?.latest.name
  return {
    list,
    name: named ?? list.rows[0]?.definition.name ?? null,
    ...tenantNamed(onlyTenant, ofKey, read),
  }
}

/**
 * The whole engine's first page: the list first, and only where it holds no row and counts none
 * the engine screen's processes, to tell a cluster that lists no process (every count null) from
 * one that runs none or a search that matches nothing (its zeros). Where their read fails, it
 * cannot tell, so that failure is the list's, which a retry may change: never a cause it cannot
 * know. A list with rows never reads them.
 */
async function firstEnginePage(
  { engine, now, runtime }: ListCall,
  request: ListRequest,
): Promise<ListedPage> {
  const list = await buildEngineInstanceListData(engine, request, { now, runtime })
  if (!saysNothing(list)) return { list, name: null }
  const processes = await readEngineProcesses(engine, { now, runtime })
  if (processes.definitions.length === 0) return unlistedOf(processes.asOf, undefined, undefined)
  return { list, name: null }
}

/**
 * The page of the cluster `engine`'s list `request` asks for, its first read at `now`. A later
 * page, which counts nothing and adds rows to a first page that did, reads its rows alone, the
 * process its key names on the floor its first page filled.
 */
async function pageOf(
  call: ListCall,
  args: ProcessInstancesFeedArgs,
  request: ListRequest,
): Promise<ListedPage> {
  const { engine, now, runtime } = call
  const key = args.processDefinitionKey === "" ? undefined : args.processDefinitionKey
  const asked = key === undefined ? undefined : { key, onlyTenant: args.onlyTenant }
  if (request.after === undefined) {
    return asked === undefined ? firstEnginePage(call, request) : firstKeyPage(call, request, asked)
  }
  if (asked === undefined) {
    const list = await buildEngineInstanceListData(engine, request, { now, runtime })
    return { list, name: null }
  }
  const list = await keyListOf(call, request, asked)
  return {
    list,
    name: list.rows[0]?.definition.name ?? null,
    ...(args.onlyTenant === undefined ? {} : { onlyTenant: args.onlyTenant }),
  }
}

/** The instance list of the cluster `engine` with `args`, its first page read at `now`. */
export async function buildClusterInstancesData(
  engine: ResolvedContractEngine,
  args: ProcessInstancesFeedArgs,
  now: () => Date = () => new Date(),
): Promise<ProcessInstancesData> {
  refuseUnanswerable(engine, args)
  const trimmed = args.search?.trim()
  const search = trimmed === "" ? undefined : trimmed
  const scope: ListedScope = args.withIncidents === true ? "withIncident" : "running"
  const request: ListRequest = { scope, businessKey: search, after: args.after }
  const call: ListCall = { engine, now, runtime: runtimeOf(engine) }
  const { list, name, onlyTenant } = await pageOf(call, args, request)
  const instances = list.rows.map(rowOf)
  return {
    processDefinitionKey:
      args.processDefinitionKey === "" ? null : (args.processDefinitionKey ?? null),
    ...(onlyTenant === undefined ? {} : { onlyTenant }),
    processDefinitionName: name,
    ...countedOf(list.counts, scope),
    returnedCount: instances.length,
    next: list.next,
    instances,
    filters: { withIncidents: args.withIncidents, ...(search === undefined ? {} : { search }) },
    fetchedAt: list.asOf,
    engineId: engine.engineId,
  }
}
