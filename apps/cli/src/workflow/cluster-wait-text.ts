/**
 * What `pulse wait` refuses on a Camunda 8 cluster and how a wait there fails, as the CLI's errors:
 * the codes and exits of Camunda 7's (outcomes.ts), in words that hold on a cluster. Its jobs wait
 * for workers and it answers as exported, so nothing tells that it is idle, a timeout says that the
 * condition may hold by now, and no hint names a command that refuses a cluster. Pure.
 */

import { conditionLabel } from "@miragon/pulse-c7-core"
import type { ClusterCondition, ClusterUnknownElements } from "../engine-port/cluster-waiting.js"
import { type PulseCliError, usageError } from "../errors.js"
import type { ClusterInstanceView } from "./cluster-inspect.js"
import { endedError, incidentError, timeoutError } from "./outcomes.js"
import { unknownElements } from "./until-check.js"

const ACTIVITY = "activity:"
const CONDITIONS =
  "Name what to wait for: --until ended, --until incident or --until activity:<id>."
const NEVER_IDLE =
  "A cluster shows no moment at which nothing more will happen: its jobs wait for workers and it answers as exported."
const ACTIVITY_IDS = "Activity ids are the ids of the BPMN elements."
const TASKS_LAG = "A cluster may show a completed task as open."
const TREE_CUT =
  " It called more instances than a wait looks into, so the activity may lie in one of the others."
const NOT_SETTLED =
  " The cluster showed this for less than 10 s, so it may be the lag of its export: wait again to be sure."
const CALLER =
  "It ended, but the cluster does not show the instance that called it, which the business key may mean: it may not be exported yet, or the login may not read it. Wait for at least 10 s, or for the key of the instance you mean."
const LISTED_WAITS = 3

/** Why `--until raw` is none of a cluster's conditions. */
function reasonOf(raw: string): string {
  if (raw === "idle") return `${NEVER_IDLE} `
  if (raw === "task" || raw.startsWith("task:")) return `${TASKS_LAG} `
  return raw.includes("#") ? "A multi-instance body has the id of its activity there. " : ""
}

/** The condition of an `--until` value on a cluster; anything else is a usage error. */
export function clusterCondition(raw: string): ClusterCondition {
  if (raw === "ended" || raw === "incident") return { kind: raw }
  const id = raw.startsWith(ACTIVITY) ? raw.slice(ACTIVITY.length) : ""
  if (id !== "" && !id.includes("#")) return { kind: "activity", id }
  throw usageError(
    `pulse wait cannot wait until "${raw}" on a Camunda 8 cluster`,
    `${reasonOf(raw)}${CONDITIONS}`,
  )
}

/** USAGE for a wait without `--until`, whose default on Camunda 7 is `idle`. */
export function nothingToWaitFor(): PulseCliError {
  return usageError(
    "pulse wait needs --until on a Camunda 8 cluster",
    `${NEVER_IDLE} ${CONDITIONS}`,
  )
}

/** USAGE for the options `names`, which only a Camunda 7 engine serves. */
export function onlyOnCamunda7(names: readonly string[]): PulseCliError {
  return usageError(
    `pulse wait takes no ${names.join(" and no ")} on a Camunda 8 cluster`,
    "Workers run the jobs of a cluster, it has no batches of Camunda 7, and pulse only reads it.",
  )
}

/** USAGE for a selection that takes the newest instance, which may be the one before. */
export function selectsTheNewest(): PulseCliError {
  return usageError(
    "pulse wait needs a process instance key or --business-key on a Camunda 8 cluster, and takes no --latest",
    "Right after a start the newest instance a cluster shows is often the one before. --process-definition-key narrows a --business-key.",
  )
}

/** USAGE for activities that no process of the instance has. */
export function unknownActivities(found: ClusterUnknownElements): PulseCliError {
  const [first = "", ...more] = found.unknown
  const wanted = (id: string) => ({ label: `${ACTIVITY}${id}`, id })
  const known = { ids: found.elementIds, keys: found.bpmnProcessIds }
  return unknownElements([wanted(first), ...more.map(wanted)], known, ACTIVITY_IDS)
}

/** INCIDENT with what the view shows, which may not list the incident yet. */
export function clusterIncident(
  { id, incidents }: ClusterInstanceView,
  settled: boolean,
): PulseCliError {
  const hint =
    "Fix the cause and resolve the incident on the cluster, which pulse only reads; --no-fail-on-incident keeps waiting despite incidents."
  return incidentError(id, incidents, settled ? hint : `${hint}${NOT_SETTLED}`)
}

export interface ClusterWaitEnd {
  readonly until: readonly ClusterCondition[]
  readonly truncated: boolean
}

/** INSTANCE_ENDED in `state` before the condition held. */
export function clusterEnded(
  id: string,
  state: string,
  end: ClusterWaitEnd & { readonly settled: boolean },
): PulseCliError {
  const note = `${end.truncated ? TREE_CUT : ""}${end.settled ? "" : NOT_SETTLED}`
  return endedError(id, end.until.map(conditionLabel), state, note)
}

/** Where the cluster shows the instance waiting, as a sentence; empty where it shows no wait. */
function waitingAt({ waitingAt: waits }: ClusterInstanceView): string {
  if (waits.length === 0) return ""
  const places = waits
    .slice(0, LISTED_WAITS)
    .map(({ activityId, kind }) => `${activityId} (${kind})`)
  return `It waits at ${places.join(", ")}${waits.length > LISTED_WAITS ? ", ..." : ""}. `
}

interface Spent {
  readonly timeoutMs: number
  readonly elapsedMs: number
  readonly polls: number
}

interface Repeated {
  readonly options?: readonly string[] | undefined
}

/**
 * The command that looks again: for an activity the same wait, with the words of its `options`
 * (`Selection.options`), since the view shows no path.
 */
function lookAgain(id: string, { until, options = [] }: ClusterWaitEnd & Repeated): string {
  if (!until.some(({ kind }) => kind === "activity")) {
    return `\`pulse inspect ${id}\` reads it again.`
  }
  return `\`${["pulse wait", id, ...options].join(" ")}\` looks again. ${ACTIVITY_IDS}`
}

/** WAIT_TIMEOUT: an unknown outcome, since the cluster may be ahead of what it shows. */
export function clusterTimeout(
  view: ClusterInstanceView,
  end: ClusterWaitEnd & Repeated,
  { timeoutMs, elapsedMs, polls }: Spent,
): PulseCliError {
  const hint = `${waitingAt(view)}A cluster answers as exported, so the condition may hold by now: ${lookAgain(view.id, end)}${end.truncated ? TREE_CUT : ""}`
  return timeoutError(view.id, end.until.map(conditionLabel), timeoutMs, { elapsedMs, polls, hint })
}

/** WAIT_TIMEOUT for an instance that ended and whose caller the cluster does not know. */
export function clusterCallerUnknown(
  id: string,
  until: readonly ClusterCondition[],
  { timeoutMs, elapsedMs, polls }: Spent,
): PulseCliError {
  return timeoutError(id, until.map(conditionLabel), timeoutMs, { elapsedMs, polls, hint: CALLER })
}
