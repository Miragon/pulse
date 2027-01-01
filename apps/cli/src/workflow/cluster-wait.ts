/**
 * `pulse wait` on a Camunda 8 cluster (#963): looks at the instance until a condition holds, by
 * c8-core's `InstanceWatch` behind the cluster's port, in Camunda 7's rhythm (c7-core's `poll`),
 * then reads the view of `pulse inspect`, also for the errors of exit code 9.
 *
 * The watch says which outcome is settled and which the lag of the cluster's export may fake; that
 * one ends the wait once the watch settles it, or at the deadline, where nothing better is known.
 * The view comes from other indices than the looks, so one that lags behind them is read again.
 * `--dry-run` sends nothing and shows the requests of the first look.
 */

import { conditionLabel, poll } from "@miragon/pulse-c7-core"
import type { ClusterInspected } from "../engine-port/cluster-inspection.js"
import type { ClusterPort } from "../engine-port/cluster-port.js"
import type {
  ClusterCondition,
  ClusterLook,
  ClusterWaitOutcome,
} from "../engine-port/cluster-waiting.js"
import type { PulseCliError } from "../errors.js"
import { compact } from "../util.js"
import { clusterRefusal, foreignInstanceId } from "./cluster-error-text.js"
import { type ClusterInstanceView, clusterView } from "./cluster-inspect.js"
import type { ClusterResult } from "./cluster-status.js"
import {
  clusterEnded,
  clusterIncident,
  clusterTimeout,
  selectsTheNewest,
  unknownActivities,
} from "./cluster-wait-text.js"
import { checkSelection, type Selection } from "./select.js"
import { type WaitClock, waitingNotice } from "./wait.js"

/** What a `--dry-run` cannot show: what the answers shape, the further looks and the view. */
export const FOLLOWING_LOOKS =
  "The wait repeats its look at the instance until the condition holds, for --until activity:<id> also at the instances it called and at which of them entered the activity, and then reads the instance as `pulse inspect` does."

export interface ClusterWaitOptions {
  readonly selection: Selection
  readonly until: readonly ClusterCondition[]
  readonly failOnIncident: boolean
  readonly timeoutMs: number
  readonly variables: boolean
  readonly dryRun: boolean
}

export interface ClusterWaitDeps extends WaitClock {
  readonly cluster: ClusterPort
}

/** The outcomes that name an instance to show. */
type Shown = Extract<ClusterWaitOutcome, { kind: "held" | "incident" | "ended" | "pending" }>

interface Waiting {
  readonly outcome: ClusterWaitOutcome
  readonly settled: boolean
  readonly polls: number
  readonly elapsedMs: number
}

function checkWaitSelection(cluster: ClusterPort, selection: Selection): void {
  const { id, businessKey, latest } = selection
  if (latest || (id === undefined && businessKey === undefined)) throw selectsTheNewest()
  checkSelection(selection)
  if (id !== undefined && !cluster.isInstanceKey(id)) throw foreignInstanceId(id)
}

/** Looks until an outcome is settled; at the deadline the last one counts as it is. */
async function follow(deps: ClusterWaitDeps, options: ClusterWaitOptions): Promise<Waiting> {
  const { timeoutMs, until } = options
  const watch = deps.cluster.watch(options, deps.now)
  let last: ClusterLook = { settled: false, outcome: { kind: "selection-not-found" } }
  const { polls, elapsedMs } = await poll(
    async () => {
      last = await watch.look()
      return last.settled ? last : undefined
    },
    {
      now: deps.now,
      sleep: deps.sleep,
      timeoutMs,
      waiting: () =>
        deps.notice?.(waitingNotice(until.map(conditionLabel).join(" or "), timeoutMs)),
    },
  )
  return { ...last, polls, elapsedMs }
}

/** `outcome`, unless it leaves no instance to show. */
function shownOf(outcome: ClusterWaitOutcome, selection: Selection): Shown {
  switch (outcome.kind) {
    case "held":
    case "incident":
    case "ended":
    case "pending":
      return outcome
    case "elements-unknown":
      throw unknownActivities(outcome)
    default:
      throw clusterRefusal(outcome, selection, "wait")
  }
}

/** The error of exit code 9 where the condition did not hold. */
function failureOf(
  outcome: Shown,
  view: ClusterInstanceView,
  { until, timeoutMs }: ClusterWaitOptions,
  waiting: Waiting,
): PulseCliError | undefined {
  const { settled } = waiting
  switch (outcome.kind) {
    case "held":
      return undefined
    case "incident":
      return clusterIncident(view, settled)
    case "ended":
      return clusterEnded(view.id, outcome.state, { until, truncated: outcome.truncated, settled })
    case "pending":
      return clusterTimeout(
        view,
        { until, truncated: outcome.truncated },
        { ...waiting, timeoutMs },
      )
  }
}

/**
 * Whether the view lags behind what the wait saw: it knows no such instance, shows one that ended
 * as running, or no wait of a running one that just entered the activity.
 */
function isBehind(inspected: ClusterInspected, outcome: Shown): boolean {
  if (inspected.kind !== "inspected") return true
  const { endTime, waitingAt } = inspected.instance
  if (endTime !== undefined) return false
  const saw = outcome.kind === "held" ? outcome.until.kind : outcome.kind
  return saw === "ended" || (saw === "activity" && waitingAt.length === 0)
}

/** The instance of `outcome`, read again while it lags, for as long as the export may. */
async function inspectedAfter(
  { cluster, now, sleep }: ClusterWaitDeps,
  outcome: Shown,
  variables: boolean,
): Promise<ClusterInspected> {
  const selection = { id: outcome.id, latest: false }
  let inspected: ClusterInspected = { kind: "instance-missing", id: outcome.id }
  await poll(
    async () => {
      inspected = await cluster.inspect({ selection, variables, history: false, stacktrace: false })
      return isBehind(inspected, outcome) ? undefined : inspected
    },
    { now, sleep, timeoutMs: cluster.exportLagMs },
  )
  return inspected
}

export async function clusterWait(
  deps: ClusterWaitDeps,
  options: ClusterWaitOptions,
): Promise<ClusterResult<ClusterInstanceView>> {
  const { cluster } = deps
  const { selection, variables } = options
  checkWaitSelection(cluster, selection)
  if (options.dryRun) {
    const requests = await cluster.watchRequests(options)
    return { kind: "dry-run", requests, notes: [FOLLOWING_LOOKS] }
  }
  const waiting = await follow(deps, options)
  const { polls, elapsedMs } = waiting
  const outcome = shownOf(waiting.outcome, selection)
  const inspected = await inspectedAfter(deps, outcome, variables)
  if (inspected.kind !== "inspected") throw clusterRefusal(inspected, selection, "wait")
  const view = clusterView(inspected.instance)
  if (outcome.kind === "held") {
    const waited = { until: conditionLabel(outcome.until), elapsedMs, polls }
    return { kind: "view", view: { ...view, waited } }
  }
  return { kind: "view", view, ...compact({ failure: failureOf(outcome, view, options, waiting) }) }
}
