/**
 * The PRIMARY reads of the cockpit's instance on a Camunda 7 engine: its runtime record, its
 * activity tree, the variables of its own scope, its open incidents and open user tasks with their
 * counts. Each failure fails the view (invariant 7), the first in that order whichever answered
 * first, with one reading: an instance the runtime no longer holds (c7-core's `isGone` at its
 * record, its tree or its variables, as once its last task completed it) reads as ended where its
 * history record says it ended (c7-core's `endedInHistory`, #574). Its version, business key,
 * caller and start then come from that record, it holds no tokens, and its variables are those of
 * its own scope as the history keeps them (c7-core's `historicScopeVariables`, as `pulse inspect`
 * reads an ended instance), marked so: below history level audit the history keeps none, so an
 * empty map counts nothing. Where the history records no end (an id the engine never held, history
 * level none) the runtime's failure stands, never a guess.
 */

import { readProcessInstanceVariables, type Client } from "@miragon/pulse-c7-client"
import { endedInHistory, historicScopeVariables } from "@miragon/pulse-c7-core"
import {
  getActivityInstanceTree,
  getHistoricProcessInstance,
  getIncidents,
  getIncidentsCount,
  getProcessInstance,
  getTasks,
  getTasksCount,
} from "@miragon/pulse-c7-client/sdk"
import { enginePortFor, isGoneResource, noneIfMissing } from "../lib/core-adapter/engine-port.js"
import type { InstanceDetailData, TaskData } from "../view-models.js"
import { countOf, rowsOf } from "./engine-reads.js"

const INCIDENT_ROWS = 100
const TASK_ROWS = 50

interface RawIncident {
  id?: string | null
  processInstanceId?: string | null
  incidentType?: string | null
  incidentMessage?: string | null
  incidentTimestamp?: string | null
  activityId?: string | null
  configuration?: string | null
  rootCauseIncidentId?: string | null
}

/** The instance's caller and start, from its history; null where it names none. */
export interface HistoricHead {
  callerInstanceId: string | null
  startTime: string | null
}

/** What the instance is: its record, the tenant it names, its tokens and its variables. */
interface OwnReads {
  instance: InstanceDetailData["instance"]
  tenantId: string | null | undefined
  activityTree: InstanceDetailData["activityTree"]
  variables: InstanceDetailData["variables"]
  /** Its caller and start where its history record was read for it: an ended instance's. */
  historic?: HistoricHead
  /** `variables` are an ended instance's as its history keeps them (`variablesFromHistory`). */
  variablesFromHistory?: true
}

/** The instance's primary reads, its open incidents and open user tasks among them. */
export interface InstanceReads extends OwnReads {
  incidents: RawIncident[]
  incidentCount: number
  openTasks: TaskData[]
  openTaskCount: number
}

/** The failure of a read the runtime answered for an instance it no longer holds. */
interface Gone {
  gone: unknown
}

/** The runtime's record, tree and variables, or the first failure that says the instance is gone. */
async function ownReads(client: Client, id: string): Promise<OwnReads | Gone> {
  const [instance, tree, variables] = await Promise.allSettled([
    getProcessInstance({ client, path: { id } }),
    getActivityInstanceTree({ client, path: { id } }),
    readProcessInstanceVariables(client, id),
  ])
  if (
    instance.status === "fulfilled" &&
    tree.status === "fulfilled" &&
    variables.status === "fulfilled"
  ) {
    return {
      instance: instance.value as unknown as InstanceDetailData["instance"],
      tenantId: (instance.value as { tenantId?: string | null } | null)?.tenantId,
      activityTree: tree.value as unknown as InstanceDetailData["activityTree"],
      variables: variables.value as unknown as InstanceDetailData["variables"],
    }
  }
  const failures = [instance, tree, variables].flatMap((read) =>
    read.status === "rejected" ? [read.reason as unknown] : [],
  )
  // Any other failure fails the view: only a gone instance reads on from its history.
  const other = failures.findIndex((failure) => !isGoneResource(failure))
  if (other >= 0) throw failures[other]
  return { gone: failures[0] }
}

/** The instance the runtime no longer holds, as its history records its end; else `gone` stands. */
async function endedReads(client: Client, id: string, { gone }: Gone): Promise<OwnReads> {
  const history = await noneIfMissing(getHistoricProcessInstance({ client, path: { id } }))
  if (!history || !endedInHistory(history)) throw gone
  const variables = await historicScopeVariables(enginePortFor(client), id)
  return {
    instance: {
      id,
      definitionId: history.processDefinitionId ?? "",
      businessKey: history.businessKey ?? null,
      suspended: false,
      ended: true,
    },
    tenantId: history.tenantId,
    activityTree: null,
    variables: variables as InstanceDetailData["variables"],
    variablesFromHistory: true,
    historic: {
      callerInstanceId: history.superProcessInstanceId || null,
      startTime: history.startTime || null,
    },
  }
}

/**
 * Every read's value once all have answered; else the failure of the first read that failed in
 * their order, never the one that happened to answer first.
 */
async function inOrder<Reads extends readonly unknown[] | []>(
  reads: Reads,
): Promise<{ -readonly [K in keyof Reads]: Awaited<Reads[K]> }> {
  const settled: readonly PromiseSettledResult<unknown>[] = await Promise.allSettled(reads)
  const failed = settled.find((read): read is PromiseRejectedResult => read.status === "rejected")
  if (failed) throw failed.reason
  return Promise.all(reads)
}

/** The instance's primary reads: running from its runtime, ended from its history. */
export async function readInstance(client: Client, id: string): Promise<InstanceReads> {
  const byInstance = { processInstanceId: id }
  const [own, incidents, incidentCount, openTasks, openTaskCount] = await inOrder([
    ownReads(client, id),
    getIncidents({ client, query: { ...byInstance, maxResults: INCIDENT_ROWS } }).then((rows) =>
      rowsOf<RawIncident>(rows),
    ),
    getIncidentsCount({ client, query: byInstance }).then(countOf),
    getTasks({
      client,
      query: { ...byInstance, maxResults: TASK_ROWS, sortBy: "created", sortOrder: "asc" },
    }).then((rows) => rowsOf<TaskData>(rows)),
    getTasksCount({ client, query: byInstance }).then(countOf),
  ])
  const reads = "gone" in own ? await endedReads(client, id, own) : own
  return { ...reads, incidents, incidentCount, openTasks, openTaskCount }
}
