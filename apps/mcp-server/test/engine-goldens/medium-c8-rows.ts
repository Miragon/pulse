import { total } from "./medium-segments.js"
import {
  type ClusterTake,
  type ClusterVersion,
  ELEMENT_AT,
  passedBefore,
  startedAt,
  UNBOUND_TAG,
} from "./medium-c8-processes.js"
import { RUN_DIAGRAM, runIncidentRow, runStatistics } from "./medium-c8-settlement.js"
import {
  type ClusterInstance,
  type MediumCluster,
  type OpenIncident,
  ownsIncident,
  PART,
  showsIncident,
  tenantOf,
} from "./medium-c8-world.js"
import { TIMES } from "./medium-world.js"

/**
 * The rows of the medium Camunda 8 cluster (medium-c8-world.ts), shaped like a cluster's answers
 * under `/v2` on 8.9 (c8-core's recorded screen engine): each made from its instance alone, so a
 * row reads the same in every answer that holds it. The settlement run's lines are
 * medium-c8-settlement.ts'.
 */

/** A cluster's date: `2026-10-09T13:55:00.000Z`. */
export const clusterDate = (time: number) => new Date(time).toISOString()

/** The processes the cluster names by a word: `Billing`; the medium engine's by number. */
const NAMED = new Set(["billing", "payment", "shipping", "settlement", "refund"])

/** A version's name: `Process 28`, `Billing`, `Payment`. */
function nameOf({ key }: ClusterVersion): string {
  if (NAMED.has(key)) return key[0].toUpperCase() + key.slice(1)
  return `Process ${key.slice(-2)}`
}

/** A deployed version as `/process-definitions/search` lists it. */
export function definitionRow(cluster: MediumCluster, version: ClusterVersion) {
  return {
    name: nameOf(version),
    resourceName: `${version.key}.bpmn`,
    version: version.version,
    versionTag: null,
    processDefinitionId: version.key,
    tenantId: tenantOf(version),
    processDefinitionKey: cluster.definitionKeyOf(version),
    hasStartForm: false,
    ...(version.deleted ? { state: "DELETED" } : {}),
  }
}

/** When an instance started: a running one by its number, an ended one an hour before its end. */
export function startOf({ version, n, ended }: ClusterInstance): number {
  return ended ? TIMES.ended(version, n) - TIMES.duration : startedAt(version, n)
}

/** The root of an instance's tree: its caller, else itself. */
const rootOf = (cluster: MediumCluster, instance: ClusterInstance) =>
  cluster.keyOf(cluster.callerOf(instance) ?? instance)

/** An instance's business id: its own key's, a called one its caller's, as a cluster hands it on. */
export const businessIdOf = (cluster: MediumCluster, instance: ClusterInstance) =>
  `bk-${rootOf(cluster, instance)}`

/** An instance as `/process-instances/search` lists it and `/process-instances/{key}` gives it. */
export function instanceRow(cluster: MediumCluster, instance: ClusterInstance) {
  const { version, n, ended } = instance
  const caller = cluster.callerOf(instance)
  return {
    processDefinitionId: version.key,
    processDefinitionName: nameOf(version),
    processDefinitionVersion: version.version,
    processDefinitionVersionTag: null,
    startDate: clusterDate(startOf(instance)),
    endDate: ended ? clusterDate(TIMES.ended(version, n)) : null,
    state: ended ? "COMPLETED" : "ACTIVE",
    hasIncident: !ended && showsIncident(cluster.factOf(instance)),
    tenantId: tenantOf(version),
    processInstanceKey: cluster.keyOf(instance),
    processDefinitionKey: cluster.definitionKeyOf(version),
    parentProcessInstanceKey: caller === undefined ? null : cluster.keyOf(caller),
    parentElementInstanceKey: caller === undefined ? null : cluster.keyOf(caller, PART.callBilling),
    rootProcessInstanceKey: rootOf(cluster, instance),
    tags: [],
    businessId: businessIdOf(cluster, instance),
  }
}

/** The error of a failed charge: the outage's gateway, or a card the bank declined. */
const chargeError = (cluster: MediumCluster, version: ClusterVersion) =>
  cluster.isOutage(version)
    ? "io.grpc.StatusRuntimeException: UNAVAILABLE: card gateway unreachable"
    : "Card declined: insufficient funds"

/** Each incident's type, message and the element instance and job it stands at, by state. */
function failureOf(cluster: MediumCluster, instance: ClusterInstance, state: string) {
  if (state === "unbound") {
    const errorMessage = `Expected to call process 'billing' with version tag '${UNBOUND_TAG}', but no such process found`
    return { errorType: "CALLED_ELEMENT_ERROR", errorMessage, part: PART.callBilling, job: null }
  }
  const charge = state === "chargeFailed"
  return {
    errorType: charge ? "JOB_NO_RETRIES" : "UNHANDLED_ERROR_EVENT",
    errorMessage: charge
      ? chargeError(cluster, instance.version)
      : "Unhandled error event MAIL_REFUSED",
    part: charge ? PART.charge : PART.notify,
    job: cluster.keyOf(instance, charge ? PART.chargeJob : PART.notifyJob),
  }
}

/**
 * An open incident: the one an instance raised itself, at charge, notify or a call it cannot bind,
 * or a failed line of the settlement run; undefined for none.
 */
export function incidentRow(cluster: MediumCluster, { instance, line }: OpenIncident) {
  const run = cluster.runOf(instance)
  if (run !== undefined) return line === undefined ? undefined : runIncidentRow(run, line)
  const fact = cluster.factOf(instance)
  if (instance.ended || !ownsIncident(fact)) return undefined
  const { version } = instance
  const { part, job, ...failure } = failureOf(cluster, instance, fact.state)
  return {
    processDefinitionId: version.key,
    ...failure,
    elementId: ELEMENT_AT[fact.state],
    creationTime: clusterDate(startOf(instance) + TIMES.incidentAfter),
    state: "ACTIVE",
    tenantId: tenantOf(version),
    incidentKey: cluster.keyOf(instance, PART.incident),
    processDefinitionKey: cluster.definitionKeyOf(version),
    processInstanceKey: cluster.keyOf(instance),
    rootProcessInstanceKey: rootOf(cluster, instance),
    elementInstanceKey: cluster.keyOf(instance, part),
    jobKey: job,
  }
}

const ELEMENTS: Readonly<Record<string, { name: string; type: string; part: number }>> = {
  start: { name: "Received", type: "START_EVENT", part: PART.start },
  review: { name: "Review", type: "USER_TASK", part: PART.review },
  charge: { name: "Charge", type: "SERVICE_TASK", part: PART.charge },
  callBilling: { name: "Bill", type: "CALL_ACTIVITY", part: PART.callBilling },
  notify: { name: "Notify", type: "SERVICE_TASK", part: PART.notify },
  end: { name: "Done", type: "END_EVENT", part: PART.end },
}

/** The elements an ended instance passed, in order. */
const endedPath = (version: ClusterVersion) => [
  "start",
  "review",
  "charge",
  ...(version.caller ? ["callBilling"] : []),
  "notify",
  "end",
]

/** The elements an instance passed and the one it waits at, each with its state, in order. */
function stepsOf(cluster: MediumCluster, instance: ClusterInstance) {
  if (instance.ended) return endedPath(instance.version).map((id) => ({ id, active: false }))
  const { state } = cluster.factOf(instance)
  const passed = passedBefore(state).map((id) => ({ id, active: false }))
  return [...passed, { id: ELEMENT_AT[state], active: true }]
}

/**
 * An instance's element instances as `/element-instances/search` lists them, in start order: the
 * elements it passed and the one it waits at, a second apart (a cluster lists no row of the process
 * itself, nor of a sequence flow).
 */
export function elementRows(cluster: MediumCluster, instance: ClusterInstance) {
  const start = startOf(instance)
  const fact = instance.ended ? undefined : cluster.factOf(instance)
  return stepsOf(cluster, instance).map(({ id, active }, at) => {
    const element = ELEMENTS[id]
    const failed = active && fact !== undefined && ownsIncident(fact)
    return {
      processDefinitionId: instance.version.key,
      startDate: clusterDate(start + at * TIMES.step),
      endDate: active ? null : clusterDate(start + (at + 1) * TIMES.step),
      elementId: id,
      elementName: element.name,
      type: element.type,
      state: active ? "ACTIVE" : "COMPLETED",
      hasIncident: active && fact !== undefined && showsIncident(fact),
      tenantId: tenantOf(instance.version),
      elementInstanceKey: cluster.keyOf(instance, element.part),
      processInstanceKey: cluster.keyOf(instance),
      rootProcessInstanceKey: rootOf(cluster, instance),
      processDefinitionKey: cluster.definitionKeyOf(instance.version),
      incidentKey: failed ? cluster.keyOf(instance, PART.incident) : null,
    }
  })
}

/** The job of the service task an instance waits at: failed for good where it raised its incident. */
export function jobRows(cluster: MediumCluster, instance: ClusterInstance) {
  if (instance.ended) return []
  const fact = cluster.factOf(instance)
  const element = ELEMENT_AT[fact.state]
  if (element !== "charge" && element !== "notify") return []
  const failed = ownsIncident(fact)
  return [
    {
      jobKey: cluster.keyOf(instance, element === "charge" ? PART.chargeJob : PART.notifyJob),
      type: element === "charge" ? "charge-payment" : "notify-customer",
      worker: "",
      state: failed ? "FAILED" : "CREATED",
      kind: "BPMN_ELEMENT",
      retries: failed ? 0 : 3,
      processDefinitionId: instance.version.key,
      processDefinitionKey: cluster.definitionKeyOf(instance.version),
      processInstanceKey: cluster.keyOf(instance),
      elementId: element,
      elementInstanceKey: cluster.keyOf(instance, PART[element]),
      tenantId: tenantOf(instance.version),
      creationTime: clusterDate(startOf(instance) + TIMES.jobAfter),
    },
  ]
}

/** The user task of an instance in review. */
export function taskRows(cluster: MediumCluster, instance: ClusterInstance) {
  if (instance.ended || cluster.factOf(instance).state !== "review") return []
  return [
    {
      userTaskKey: cluster.keyOf(instance, PART.task),
      name: "Review",
      state: "CREATED",
      assignee: instance.n % 3 === 0 ? "demo" : null,
      elementId: "review",
      elementInstanceKey: cluster.keyOf(instance, PART.review),
      processDefinitionId: instance.version.key,
      processDefinitionKey: cluster.definitionKeyOf(instance.version),
      processDefinitionVersion: instance.version.version,
      processInstanceKey: cluster.keyOf(instance),
      tenantId: tenantOf(instance.version),
      creationDate: clusterDate(startOf(instance) + TIMES.taskAfter),
      priority: 50,
    },
  ]
}

/** The variables every instance holds, its order's: values as JSON text, as a cluster keeps them. */
export function variableRows(cluster: MediumCluster, instance: ClusterInstance) {
  const values = {
    orderId: JSON.stringify(businessIdOf(cluster, instance)),
    amount: String(100 + (instance.n % 900)),
    customer: JSON.stringify(`Customer ${String(instance.n % 97)}`),
  }
  return Object.entries(values).map(([name, value], at) => ({
    value,
    isTruncated: false,
    name,
    tenantId: tenantOf(instance.version),
    variableKey: cluster.keyOf(instance, PART.variables + at),
    scopeKey: cluster.keyOf(instance),
    processInstanceKey: cluster.keyOf(instance),
    rootProcessInstanceKey: rootOf(cluster, instance),
  }))
}

/** The running instances of `version` that `take` takes. */
const counted = (cluster: MediumCluster, version: ClusterVersion, take: ClusterTake) =>
  total(cluster.running(version, take))

/**
 * The element statistics of a version: per element its active instances without an incident there,
 * those with one (a caller's at its call activity, where the instance it called failed), and how
 * many passed it; the settlement run's by its lines.
 */
export function elementStatistics(cluster: MediumCluster, version: ClusterVersion) {
  if (version.key === "settlement") return runStatistics()
  const ids = Object.keys(ELEMENTS).filter((id) => id !== "callBilling" || version.caller)
  return ids
    .map((elementId) => {
      const waits = (incident: boolean) =>
        counted(
          cluster,
          version,
          (fact) => ELEMENT_AT[fact.state] === elementId && showsIncident(fact) === incident,
        )
      const passed = counted(cluster, version, (fact) =>
        passedBefore(fact.state).includes(elementId),
      )
      const ended = endedPath(version).includes(elementId) ? version.ended : 0
      return {
        elementId,
        active: waits(false),
        canceled: 0,
        incidents: waits(true),
        completed: passed + ended,
      }
    })
    .filter(({ active, incidents, completed }) => active + incidents + completed > 0)
}

/** A version's running instances without and with an incident they show. */
export function versionCounts(cluster: MediumCluster, version: ClusterVersion) {
  return {
    activeInstancesWithIncidentCount: counted(cluster, version, showsIncident),
    activeInstancesWithoutIncidentCount: counted(cluster, version, (fact) => !showsIncident(fact)),
  }
}

/**
 * A process's statistics over its versions in one tenant, as `/statistics/process-instances` lists
 * them: a row per process and tenant.
 */
export function processStatistics(cluster: MediumCluster, process: string, tenantId: string) {
  const versions = cluster.versionsOf(process, tenantId)
  const counts = versions.map((version) => versionCounts(cluster, version))
  const sum = (key: keyof (typeof counts)[number]) =>
    counts.reduce((all, count) => all + count[key], 0)
  return {
    processDefinitionId: process,
    tenantId,
    latestProcessDefinitionName: nameOf(versions[0]),
    hasMultipleVersions: versions.length > 1,
    activeInstancesWithoutIncidentCount: sum("activeInstancesWithoutIncidentCount"),
    activeInstancesWithIncidentCount: sum("activeInstancesWithIncidentCount"),
  }
}

/** A version's statistics, as `/statistics/process-instances-by-version` lists them. */
export function versionStatistics(cluster: MediumCluster, version: ClusterVersion) {
  return {
    processDefinitionId: version.key,
    processDefinitionKey: cluster.definitionKeyOf(version),
    processDefinitionName: nameOf(version),
    tenantId: tenantOf(version),
    processDefinitionVersion: version.version,
    ...versionCounts(cluster, version),
  }
}

const task = (id: string, name: string, type: string) =>
  `<bpmn:serviceTask id="${id}" name="${name}"><bpmn:extensionElements>` +
  `<zeebe:taskDefinition type="${type}" retries="3"/></bpmn:extensionElements></bpmn:serviceTask>`

/** A caller's call activity: bound to billing's latest, or eu's shipping's to a tag (UNBOUND_TAG). */
function callOf(version: ClusterVersion): string {
  const binding =
    version.key === "shipping"
      ? `bindingType="versionTag" versionTag="${UNBOUND_TAG}"`
      : 'propagateAllChildVariables="false"'
  return (
    '<bpmn:callActivity id="callBilling" name="Bill"><bpmn:extensionElements>' +
    `<zeebe:calledElement processId="billing" ${binding}/>` +
    "</bpmn:extensionElements></bpmn:callActivity>"
  )
}

/** A version's diagram as a cluster serves it: a Zeebe process, a caller's with its call activity. */
export function diagramOf(version: ClusterVersion): string {
  if (version.key === "settlement") return RUN_DIAGRAM
  return (
    '<?xml version="1.0" encoding="UTF-8"?>' +
    '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" ' +
    'xmlns:zeebe="http://camunda.org/schema/zeebe/1.0" id="d" targetNamespace="t">' +
    `<bpmn:process id="${version.key}" name="${nameOf(version)}" isExecutable="true">` +
    '<bpmn:startEvent id="start" name="Received"/>' +
    '<bpmn:userTask id="review" name="Review"><bpmn:extensionElements><zeebe:userTask/>' +
    "</bpmn:extensionElements></bpmn:userTask>" +
    task("charge", "Charge", "charge-payment") +
    (version.caller ? callOf(version) : "") +
    task("notify", "Notify", "notify-customer") +
    '<bpmn:endEvent id="end" name="Done"/>' +
    "</bpmn:process></bpmn:definitions>"
  )
}
