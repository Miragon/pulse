/**
 * The incidents `pulse retry` plans over: an instance tree's, the named ones, or a key's, which
 * `--tenant-id` and `--without-tenant-id` narrow to one process, the key's versions in that tenant
 * (c7-core's `tenantPortQuery`), each version's incidents read by its id, since `GET /incident`
 * takes no `withoutTenantId`.
 */

import {
  activeTree,
  field,
  mapLimit,
  PARALLEL,
  type Rec,
  records,
  type RetryFilter,
  type RetryMode,
  tenantPortQuery,
} from "@miragon/pulse-c7-core"
import type { EnginePort } from "../engine-port/engine-port.js"
import { PulseCliError } from "../errors.js"
import { instanceMissing } from "./error-text.js"
import { processText } from "./retry-plan.js"
import { type Selection, selectInstance } from "./select.js"

/** What a retry selects its incidents by. */
export interface RetrySource {
  readonly selection: Selection
  readonly incidentIds: readonly string[]
  readonly filter: RetryFilter
  /**
   * The process of a retry by key: its tenant, null for the key's versions without a tenant;
   * undefined retries the key in every tenant.
   */
  readonly tenantId?: string | null
}

export interface Loaded {
  readonly incidents: readonly Rec[]
  readonly truncated: boolean
  /** The selected instance (instance mode). */
  readonly instanceId?: string
}

/** Incidents of `retry --process-definition-key` beyond this are not loaded, per version too. */
const DEFINITION_CAP = 1000

export async function incidentById(port: EnginePort, id: string): Promise<Rec | undefined> {
  return records([await port.find("getIncident", { pathArgs: [id], query: {} })])[0]
}

/** The running instance; undefined once it ended, NOT_FOUND for an id nobody knows. */
async function runningInstance(port: EnginePort, id: string, named: boolean) {
  const input = { pathArgs: [id], query: {} }
  const runtime = records([await port.find("getProcessInstance", input)])[0]
  if (runtime !== undefined || !named) return runtime
  // a typo'd id must not look like "nothing to retry"
  const history = await port.find("getHistoricProcessInstance", input)
  if (history === undefined) throw instanceMissing(id)
  return undefined
}

async function instanceIncidents(port: EnginePort, selection: Selection): Promise<Loaded> {
  const instanceId = await selectInstance(port, selection, "retry")
  const runtime = await runningInstance(port, instanceId, selection.id !== undefined)
  // an ended instance has no tree and no open incidents
  const tree = await activeTree(port, runtime ?? {})
  const pages = await mapLimit(tree.nodes, PARALLEL, (node) =>
    port.list("getIncidents", { processInstanceId: node.id }),
  )
  return { incidents: pages.flatMap((page) => page.items), truncated: false, instanceId }
}

async function namedIncidents(port: EnginePort, ids: readonly string[]): Promise<Loaded> {
  const incidents = await mapLimit(ids, PARALLEL, async (id) => {
    const incident = await incidentById(port, id)
    if (incident === undefined) {
      throw new PulseCliError("NOT_FOUND", `Incident ${id} does not exist`, {
        hint: "List the open incidents with `pulse incident list`; resolved incidents are gone.",
      })
    }
    return incident
  })
  return { incidents, truncated: false }
}

/** The ids of the key's versions in `tenantId`; NOT_FOUND where it has none there. */
async function versionIds(port: EnginePort, key: string, tenantId: string | null) {
  const query = { key, ...tenantPortQuery(tenantId) }
  const { items } = await port.list("getProcessDefinitions", query)
  if (items.length > 0) return items.map((version) => field(version, "id"))
  throw new PulseCliError("NOT_FOUND", `No version of ${processText(key, tenantId)}`, {
    hint: `List the versions and their tenants with: pulse process-definition list --key ${key}`,
  })
}

/** The incidents of a key, or of one of its processes where a tenant is named. */
async function definitionIncidents(port: EnginePort, source: RetrySource): Promise<Loaded> {
  const key = source.selection.processDefinitionKey ?? ""
  const { activityId, incidentType } = source.filter
  const filter = { activityId, incidentType }
  if (source.tenantId === undefined) {
    const query = { processDefinitionKeyIn: key, ...filter }
    const page = await port.list("getIncidents", query, DEFINITION_CAP)
    return { incidents: page.items, truncated: page.truncated }
  }
  const ids = await versionIds(port, key, source.tenantId)
  const pages = await mapLimit(ids, PARALLEL, (processDefinitionId) =>
    port.list("getIncidents", { processDefinitionId, ...filter }, DEFINITION_CAP),
  )
  return {
    incidents: pages.flatMap((page) => page.items),
    truncated: pages.some((page) => page.truncated),
  }
}

/** The incidents of the retry's selection. */
export async function loadIncidents(
  port: EnginePort,
  mode: RetryMode,
  source: RetrySource,
): Promise<Loaded> {
  if (mode === "instance") return instanceIncidents(port, source.selection)
  if (mode === "incidents") return namedIncidents(port, source.incidentIds)
  return definitionIncidents(port, source)
}
