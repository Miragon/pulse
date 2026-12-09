/**
 * The cockpit's instance of a Camunda 8 cluster (#767, slice C5; owner decision Q4 a): the web
 * app's instance screen (cluster-instance-read.ts) mapped into the cockpit's instance view model,
 * whose Camunda 7 builder (instance-detail-data.ts) stays as it was. Its head, its caller, its
 * incidents, its waits, its markers and its variables are the screen's, so the chat and the web app
 * show one instance alike (D2):
 * - the incidents are the root incidents of its tree, its own and those of the instances it called
 *   (a cluster copies none), each at its element by its diagram's name; one in a called instance is
 *   shaped as Camunda 7's copy at the call activity, its message and element its root's
 *   (`rootCause`), so its row names and opens that called instance; their count a lower bound where
 *   the cluster cut them;
 * - the waits are where it and the instances it called wait (`waits`), a user task's since its
 *   task's creation with its task's key and priority where the cluster names them; its own user
 *   tasks its open tasks, each by its key, its creation and its priority where the cluster names
 *   them (a job-worker user task's key its job's, and no priority), none with a form (null), and
 *   none completes here, their count a lower bound where the cluster cut the waits;
 * - the diagram marks where it runs (its path's active steps, a call activity whose called instance
 *   runs among them, as Camunda 7's activity instances) and where an incident lies (at the call
 *   activity the screen marks for one in a called instance); a diagram the cluster no longer
 *   answers is said (`diagramUnread`), never drawn from another version;
 * - the variables are those of its own scope, as Camunda 7's are a process instance's, a value the
 *   cluster cut off marked (`truncated`), the list marked where the cluster read fewer than it holds.
 * A cluster keeps no activity instances: `activityTree` is null, never a made-up value. Its own
 * incident's remedy is the contract's retry where the retry takes it (`clusterRecovery`, #842 S6),
 * else null, as is the remedy of one in a called instance, whose own instance offers it; whether
 * the cluster takes writes, the widgets' gate says. An ended instance reads as ended; one the
 * cluster does not know fails with the screen's refusal (`UNKNOWN_INSTANCE`).
 */

import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import type {
  IncidentCardData,
  InstanceScreenData,
  VariableRowData,
  WaitRowData,
} from "@miragon/pulse-screens"
import { clusterRecovery } from "../../lib/engine/cluster-recovery.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type {
  IncidentInstance,
  InstanceDetailData,
  InstanceWait,
  OpenUserTask,
  VariableValue,
} from "../../view-models.js"
import {
  activeElements,
  diagramRead,
  type ElementNames,
  incidentElements,
  nameIn,
  readClusterInstance,
} from "./cluster-instance-read.js"

/** The call activity of this instance that called `instanceId`, where it called it directly. */
function callOf(screen: InstanceScreenData, instanceId: string): string | null {
  const call = screen.calls.find(
    (link) => link.kind === "instances" && link.instances.some(({ id }) => id === instanceId),
  )
  return call?.elementId ?? null
}

/** A root incident of the tree as the cockpit's incident row. */
function incidentOf(
  card: IncidentCardData,
  screen: InstanceScreenData,
  names: ElementNames,
): IncidentInstance {
  const { id, businessKey } = screen.instance
  const row = {
    id: card.rootIncident.id,
    processInstanceId: id,
    businessKey: businessKey ?? null,
    incidentType: card.type,
    incidentTimestamp: card.createdAt,
    recovery: null,
    cockpitInstanceUrl: null,
  }
  if (card.liesIn === null) {
    const activityName = nameIn(names, card.elementId)
    return {
      ...row,
      recovery: clusterRecovery(card),
      incidentMessage: card.message,
      activityId: card.elementId,
      activityName,
    }
  }
  // At the call activity, as Camunda 7's copy: its message and element its root's.
  const activityId = callOf(screen, card.liesIn.instanceId)
  return {
    ...row,
    incidentMessage: null,
    activityId,
    activityName: activityId === null ? null : nameIn(names, activityId),
    rootIncidentId: card.rootIncident.id,
    rootCause: {
      incidentId: card.rootIncident.id,
      message: card.message,
      activityId: card.elementId,
      activityName: null,
      processInstanceId: card.liesIn.instanceId,
    },
  }
}

/** A value the screen leaves out where it has none, as null. */
const orNull = <T>(value: T | undefined): T | null => value ?? null

/** What a wait waits for besides its kind, as the engine names it; at most one is set. */
const detailOf = ({ taskType, messageName, signalName, description }: WaitRowData) =>
  orNull(taskType ?? messageName ?? signalName ?? description)

/** A wait of the instance or of an instance it called, in the cockpit's words. */
function waitOf(wait: WaitRowData): InstanceWait {
  const { taskId, priority } = wait
  return {
    elementId: wait.elementId,
    elementName: orNull(wait.elementName),
    kind: wait.kind,
    since: orNull(wait.createdAt ?? wait.since),
    dueAt: orNull(wait.dueAt),
    assignee: orNull(wait.assignee),
    detail: detailOf(wait),
    retriesLeft: orNull(wait.retriesLeft),
    calledInstanceId: orNull(wait.liesIn?.instanceId),
    ...(taskId === undefined ? {} : { taskId }),
    ...(priority === undefined ? {} : { priority }),
  }
}

/**
 * A user task the instance itself waits at, as an open task: its key, its creation (else its
 * element's start) and its priority where the cluster names them, no form.
 */
function taskOf(wait: WaitRowData, screen: InstanceScreenData): OpenUserTask {
  const { id, definition } = screen.instance
  return {
    id: wait.taskId ?? null,
    name: wait.elementName ?? null,
    assignee: wait.assignee ?? null,
    created: wait.createdAt ?? wait.since ?? null,
    due: wait.dueAt ?? null,
    priority: wait.priority ?? null,
    processDefinitionId: definition.id,
    processInstanceId: id,
    taskDefinitionKey: wait.elementId,
    description: null,
    formSchema: null,
  }
}

/**
 * A variable's value: its JSON, or the text where it is no JSON (a value the cluster cut off), and
 * its text where the parse changed it (a number past 2^53), which its edit starts from (#842 S9).
 */
function valueOf({ valueJson, truncated }: VariableRowData): VariableValue {
  let value: unknown = valueJson
  try {
    value = JSON.parse(valueJson)
  } catch {
    // A cut value is no JSON: its start shows as it is.
  }
  if (truncated) return { value, truncated: true }
  return JSON.stringify(value) === valueJson ? { value } : { value, json: valueJson }
}

/** The variables of the instance's own scope, by name. */
function variablesOf(rows: readonly VariableRowData[]): Record<string, VariableValue> {
  const own = rows.filter((row) => row.scopeElementId === undefined)
  return Object.fromEntries(own.map((row) => [row.name, valueOf(row)]))
}

/** The lists the cluster cut, each as the lower bound of its count; none left out. */
function cutFlags(screen: InstanceScreenData) {
  const cut = new Set(screen.cut ?? [])
  return {
    ...(cut.has("incidents") ? { incidentCountAtLeast: true as const } : {}),
    ...(cut.has("waits") ? { openTaskCountAtLeast: true as const } : {}),
    ...(cut.has("variables") ? { variablesCut: true as const } : {}),
  }
}

/** The instance's head: its state, its version and its process, a key in its tenant. */
function headOf(screen: InstanceScreenData) {
  const { id, definition, state, businessKey, startedAt } = screen.instance
  return {
    instance: {
      id,
      definitionId: definition.id,
      businessKey: businessKey ?? null,
      suspended: state === "suspended",
      ended: state === "completed" || state === "terminated",
    },
    processDefinitionName: definition.name ?? null,
    definitionKey: definition.bpmnProcessId,
    ...(definition.tenantId === undefined ? {} : { tenantId: definition.tenantId }),
    definitionVersion: definition.version,
    callerInstanceId: screen.caller?.instanceId ?? null,
    startTime: startedAt ?? null,
  }
}

/** How the instance is read: when it began, and the runtime of the call where it holds one. */
interface InstanceRead {
  readonly now?: () => Date
  /** The runtime the call read through before (a rerouted start's); else one of its own. */
  readonly runtime?: ProcessRuntime
}

/**
 * The cockpit's instance `processInstanceId` on the cluster `engine`, read at `now` through the
 * call's `runtime` where it names one.
 */
export async function buildClusterInstanceData(
  engine: ResolvedContractEngine,
  { processInstanceId }: { processInstanceId: string },
  { now = () => new Date(), runtime }: InstanceRead = {},
): Promise<InstanceDetailData> {
  const { screen, names } = await readClusterInstance(engine, processInstanceId, now, runtime)
  const read = diagramRead(screen)
  const tasks = screen.waits
    .filter((wait) => wait.kind === "userTask" && wait.liesIn === null)
    .map((wait) => taskOf(wait, screen))
  return {
    ...headOf(screen),
    activityTree: null,
    variables: variablesOf(screen.variables),
    incidents: screen.incidents.map((card) => incidentOf(card, screen, names)),
    incidentCount: screen.incidents.length,
    diagramDefinitionId: read ? screen.instance.definition.id : null,
    ...(read ? {} : { diagramUnread: true as const }),
    activeActivityIds: activeElements(screen),
    incidentActivityIds: incidentElements(screen),
    openTasks: tasks,
    openTaskCount: tasks.length,
    ...cutFlags(screen),
    waits: screen.waits.map(waitOf),
    fetchedAt: screen.asOf,
    engineId: engine.engineId,
  }
}
