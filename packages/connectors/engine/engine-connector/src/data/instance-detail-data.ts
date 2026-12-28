import type { Client } from "@miragon/pulse-c7-client"
import { elementOfActivity, incidentRecovery, rootIdOfCopy } from "@miragon/pulse-c7-core"
import type { IncidentRootCause, InstanceDetailData, TaskData } from "../view-models.js"
import { getHistoricProcessInstance } from "@miragon/pulse-c7-client/sdk"
import { buildTaskFormSchema } from "../lib/bpmn/task-form-schema.js"
import { collectActiveActivityIds, collectIncidentActivityIds } from "../lib/bpmn/activity-tree.js"
import { bpmnProcessNameOf, readBpmnNames } from "@miragon/pulse-widget-shell/server"
import { buildInstanceCockpitUrl } from "../lib/engine/cockpit-url.js"
import { enrichment } from "../lib/engine/floor.js"
import type { EngineProvider } from "../engine-provider.js"
import {
  type DefinitionById,
  definitionKeyInId,
  definitionVersionFromId,
  fetchDefinitionsById,
  fetchDefinitionXml,
} from "./definition-info.js"
import { fetchRootCauses } from "./incident-scan.js"
import { type HistoricHead, type InstanceReads, readInstance } from "./instance-reads.js"

/** Where the view's links lead: the engine, its cockpit and its vendor's routes. */
type InstanceUrls = { baseUrl: string; cockpitUrl?: string; provider: EngineProvider }

/**
 * ENRICHMENT, the instance's caller and start from its history, one read (as the webview reads
 * them): on history level none, or when the read fails, both are null, never a guess.
 */
async function readHistoricInstance(client: Client, id: string): Promise<HistoricHead> {
  const historic = await enrichment(getHistoricProcessInstance({ client, path: { id } }))
  return {
    callerInstanceId: historic?.superProcessInstanceId || null,
    startTime: historic?.startTime || null,
  }
}

/** Null when the read fails; the forms are then UNKNOWN. */
async function readBpmnXml(
  client: Client,
  definitionId: string | undefined,
): Promise<{ bpmnXml: string | null; unreadable: boolean }> {
  if (!definitionId) return { bpmnXml: null, unreadable: false }
  const read = await enrichment(
    fetchDefinitionXml(client, definitionId).then((bpmnXml) => ({ bpmnXml, unreadable: false })),
  )
  return read ?? { bpmnXml: null, unreadable: true }
}

/**
 * The version an instance runs on: its process's key, its tenant where it has one, and its number
 * where its id or its read by id names one.
 */
interface InstanceProcess {
  key: string | null
  tenantId?: string
  version: number | null
}

/**
 * ENRICHMENT, for the drill to the process, the version in the bar and the cockpit links: a bare
 * generated id costs one read of that one definition (never the engine-wide statistics, since an
 * instance has one key), which names its key and its number (#348); a failed read is no drill, no
 * number and no link, never the UUID as a key. The process's tenant is its version's, never the
 * instance's (a shared version runs instances a tenant id provider gave a tenant): an instance of
 * no tenant runs a version of none, and only an instance that names one costs that read of its
 * version, so an engine without tenants and long keys is asked nothing more; a failed read names
 * no tenant, so the drill names the key alone.
 */
async function instanceProcess(
  client: Client,
  definitionId: string | undefined,
  instanceTenantId: string | null | undefined,
): Promise<InstanceProcess> {
  if (!definitionId) return { key: null, version: null }
  const inId = {
    key: definitionKeyInId(definitionId),
    version: definitionVersionFromId(definitionId),
  }
  if (inId.key !== null && !instanceTenantId) return inId
  const byId = await enrichment(fetchDefinitionsById(client, [definitionId]))
  return processOfRead(byId?.get(definitionId), inId)
}

/** The process its version's read by id names, over what its id names; none read, the id's alone. */
function processOfRead(
  read: DefinitionById | undefined,
  inId: { key: string | null; version: number | null },
): InstanceProcess {
  const process = { key: inId.key ?? (read?.key || null), version: read?.version || inId.version }
  return read?.tenantId ? { ...process, tenantId: read.tenantId } : process
}

/** What the view names of the instance's process: its key, its tenant and its version's number. */
function processFieldsOf({ key, tenantId, version }: InstanceProcess) {
  return {
    definitionKey: key,
    ...(tenantId === undefined ? {} : { tenantId }),
    ...(version === null ? {} : { definitionVersion: version }),
  }
}

/**
 * The diagram's name of the element `activityId` stands for: a multi-instance body's is the
 * activity it repeats (c7-core's `elementOfActivity`), whose row keeps the body's own id; null
 * without a diagram, an activity or a name.
 */
function elementNameOf(
  names: ReturnType<typeof readBpmnNames> | null,
  activityId: string | null | undefined,
): string | null {
  const element = activityId ? elementOfActivity(activityId) : undefined
  return names && element && Object.hasOwn(names.elements, element)
    ? (names.elements[element] ?? null)
    : null
}

/** The cockpit link of the instance's incidents tab; null without links or a process key. */
function incidentsLinkOf(
  urls: InstanceUrls | undefined,
  instanceId: string,
  { key, version }: InstanceProcess,
  definitionId: string | undefined,
): string | null {
  if (!urls || !key) return null
  const ref = { key, version, definitionId: definitionId ?? null, instanceId }
  return buildInstanceCockpitUrl(urls, ref, { tab: "incidents" })
}

/** What an incident row reads beside the incident: the diagram's names, root causes, the link. */
interface IncidentEnrichment {
  names: ReturnType<typeof readBpmnNames> | null
  rootCauses: ReadonlyMap<string, IncidentRootCause>
  cockpitInstanceUrl: string | null
}

/** The open incidents of instance `id` as its view's rows, a copy leading on to its root's cause. */
function incidentRowsOf(
  id: string,
  reads: InstanceReads,
  { names, rootCauses, cockpitInstanceUrl }: IncidentEnrichment,
): InstanceDetailData["incidents"] {
  const businessKey = (reads.instance as { businessKey?: string | null } | null)?.businessKey
  return reads.incidents.map((i) => ({
    id: i.id ?? "",
    processInstanceId: i.processInstanceId ?? id,
    businessKey: businessKey ?? null,
    incidentType: i.incidentType ?? "unknown",
    incidentMessage: i.incidentMessage ?? null,
    incidentTimestamp: i.incidentTimestamp ?? "",
    activityId: i.activityId ?? null,
    activityName: elementNameOf(names, i.activityId),
    recovery: incidentRecovery(i),
    cockpitInstanceUrl,
    rootIncidentId: rootIdOfCopy(i) ?? null,
    rootCause: i.id ? (rootCauses.get(i.id) ?? null) : null,
  }))
}

/** The open tasks with their forms, each read from the diagram the view read once. */
function withForms(
  client: Client,
  tasks: readonly TaskData[],
  { bpmnXml, unreadable }: { bpmnXml: string | null; unreadable: boolean },
): Promise<InstanceDetailData["openTasks"]> {
  return Promise.all(
    tasks.map(async (task) => ({
      ...task,
      // Null, never `{ fields: [] }` ("no form"): the widget then loads it via
      // engine_get_task_form, which fails loudly.
      formSchema: unreadable
        ? null
        : await enrichment(buildTaskFormSchema(client, task.id, { task, bpmnXml })),
    })),
  )
}

/**
 * State, tokens, variables, incidents and tasks are PRIMARY (`readInstance`, which reads an
 * instance that ended from its history); diagram, names, forms, the process key, cockpit links,
 * the caller, the start and a copy's root incident are enrichment.
 */
export async function buildInstanceDetailData(
  client: Client,
  engineId: string,
  args: { processInstanceId: string },
  urls?: InstanceUrls,
): Promise<InstanceDetailData> {
  const id = args.processInstanceId
  // When the reads began: the bar's "As of".
  const fetchedAt = new Date().toISOString()
  const reads = await readInstance(client, id)
  const { definitionId } = (reads.instance as { definitionId?: string } | null) ?? {}
  const [diagram, process, historic, rootCauses] = await Promise.all([
    readBpmnXml(client, definitionId),
    instanceProcess(client, definitionId, reads.tenantId),
    // An ended instance's comes with the history record it was read from.
    reads.historic ?? readHistoricInstance(client, id),
    // A copy at a call activity holds no message: its root incident in the called instance does.
    fetchRootCauses(client, reads.incidents),
  ])
  const { bpmnXml } = diagram
  // The diagram names the process and each incident's element (no extra read).
  const diagramNames = bpmnXml ? readBpmnNames(bpmnXml) : null
  const defKey = process.key
  const cockpitInstanceUrl = incidentsLinkOf(urls, id, process, definitionId)

  return {
    instance: reads.instance,
    // Its own name, else its pool's.
    processDefinitionName: diagramNames && defKey ? bpmnProcessNameOf(diagramNames, defKey) : null,
    ...processFieldsOf(process),
    callerInstanceId: historic.callerInstanceId,
    startTime: historic.startTime,
    activityTree: reads.activityTree,
    variables: reads.variables,
    ...(reads.variablesFromHistory ? { variablesFromHistory: true as const } : {}),
    incidents: incidentRowsOf(id, reads, { names: diagramNames, rootCauses, cockpitInstanceUrl }),
    incidentCount: reads.incidentCount,
    diagramDefinitionId: bpmnXml && definitionId ? definitionId : null,
    activeActivityIds: collectActiveActivityIds(reads.activityTree),
    incidentActivityIds: collectIncidentActivityIds(reads.incidents),
    openTasks: await withForms(client, reads.openTasks, diagram),
    openTaskCount: reads.openTaskCount,
    fetchedAt,
    engineId,
  }
}
