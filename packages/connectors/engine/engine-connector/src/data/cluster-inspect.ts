/**
 * `engine_inspect_process_instance` on a Camunda 8 cluster (#841 M1, decision 8): where one
 * instance waits and why, with the keys of Camunda 7's answer (cluster-inspect-view.ts), read only
 * through the engine contract of the call (`runtimeOf`), every failed read the contract's tool error
 * (`contractToolError`). It lives here until the CLI inspects a cluster, as the status moved to
 * c8-core (#841 J1). Read anew each call, as the instance screen is: no floor.
 *
 * - The selection is Camunda 7's (c7-core's `checkSelection`, its reasons in the tools' words,
 *   `asToolError`, a NOT_FOUND saying the cluster answers as exported): an id, which must be a
 *   cluster's key (`dialectArgumentsOf`, refused before anything is read), or a business key and
 *   a BPMN process id. Those read 11 running and 11 ended candidates, running before ended, the
 *   most recently started first, so one match is taken and more name the first 10, `more` past
 *   them; with `latest` it reads the 11 most recently started and takes the first candidate.
 * - A candidate is a match no other match called (`rootsOf`): a cluster hands a called instance
 *   its caller's business id, so a business key matches an order and each instance it called, and
 *   selects the order, whose inspection names the running ones it called. Where the cluster holds
 *   more matches than it handed over, the callers past them that match too are asked, a level of
 *   calls a read, and a single candidate proves nothing: the selection names it with `more`, as
 *   `latest` names the candidates past its 11 where another match called each of those. Both
 *   refusals say so (`ONE_OF_MORE`, `ALL_CALLED`) and offer a candidate's id or the filter not
 *   given, never `latest`, which takes the same candidate or refuses again.
 * - The instance is `getInstanceDetail`'s: the instance the cluster does not know is a NOT_FOUND.
 * - An incident shown whose row lacks its details whole reads them (`getIncidentDetails`), at most
 *   10; a cluster's rows carry the whole message, so it reads none.
 */

import {
  type Candidate,
  checkSelection,
  type Selection,
  WorkflowError,
} from "@miragon/pulse-c7-core"
import {
  BpmnProcessId,
  type IncidentDetails,
  type IncidentId,
  type InstanceDetail,
  type InstanceFilter,
  InstanceId,
  type InstanceSummary,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { type InspectArgs, MAX_INCIDENTS, selectionOf } from "../lib/core-adapter/composites.js"
import {
  ambiguousSelection,
  asToolError,
  AS_EXPORTED,
  WorkflowToolError,
} from "../lib/core-adapter/workflow-errors.js"
import { dialectArgumentsOf } from "../lib/engine/dialect-arguments.js"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import { clusterInspectView, type IncidentTexts, incidentsByTime } from "./cluster-inspect-view.js"
import { STATE_WORDS } from "./contract/cluster-history.js"

/** The candidates an ambiguous selection names at most, as Camunda 7's. */
const LISTED_CANDIDATES = 10
/** One match more than the listed candidates tells whether the cluster holds more. */
const MATCH_LIMIT = LISTED_CANDIDATES + 1
/** The levels of calls above the matches handed over whose callers a selection asks at most. */
const MAX_CALL_LEVELS = 10

/** Why one candidate proves nothing where the cluster holds more matches than it handed over. */
const ONE_OF_MORE =
  "every match read is the one candidate or an instance it called, which carries its business " +
  "key, and the cluster holds more matches"
/** Why `latest` takes none of the matches it read: another match called each of them. */
const ALL_CALLED =
  `each of the ${String(MATCH_LIMIT)} most recently started is an instance a candidate called, ` +
  "which carries its business key"

/** A search's match as Camunda 7's candidate: the cluster's state word, its BPMN process id. */
function candidateOf(instance: InstanceSummary): Candidate {
  return {
    id: instance.id,
    key: instance.definition.bpmnProcessId,
    version: instance.definition.version,
    ...(instance.businessKey === undefined ? {} : { businessKey: instance.businessKey }),
    state: STATE_WORDS[instance.state],
    ...(instance.startedAt === undefined ? {} : { startTime: instance.startedAt }),
  }
}

/** The instances a selection's filters match: by business key and BPMN process id. */
function filterOf({ businessKey, processDefinitionKey }: Selection): InstanceFilter {
  return {
    ...(businessKey === undefined ? {} : { businessKey }),
    ...(processDefinitionKey === undefined
      ? {}
      : { bpmnProcessId: BpmnProcessId(processDefinitionKey) }),
  }
}

type Known = Map<InstanceId, InstanceSummary>

/** The callers of `matches` that `known` lacks and no level asked yet. */
function callersOf(matches: readonly InstanceSummary[], known: Known, asked: Set<InstanceId>) {
  const callers = new Set<InstanceId>()
  for (const { parentInstanceId } of matches) {
    if (parentInstanceId !== undefined && !known.has(parentInstanceId))
      callers.add(parentInstanceId)
  }
  return [...callers].filter((id) => !asked.has(id))
}

/**
 * Adds to `known` the callers past the matches handed over that match `filter` too, and theirs: a
 * level of calls a read, at most MAX_CALL_LEVELS.
 */
async function addMatchingCallers(runtime: ProcessRuntime, filter: InstanceFilter, known: Known) {
  const asked = new Set<InstanceId>()
  let level = [...known.values()]
  for (let depth = 0; depth < MAX_CALL_LEVELS; depth += 1) {
    const callers = callersOf(level, known, asked)
    if (callers.length === 0) return
    for (const id of callers) asked.add(id)
    const page = { limit: callers.length }
    level = [...(await runtime.searchInstances({ ...filter, instanceIds: callers }, page)).items]
    for (const caller of level) known.set(caller.id, caller)
  }
}

/**
 * The matches no other match called, with the callers past the matches handed over that match too
 * where the cluster holds more than it handed over (`whole` false); one handed over twice counts as
 * it came first.
 */
async function rootsOf(
  runtime: ProcessRuntime,
  filter: InstanceFilter,
  matches: readonly InstanceSummary[],
  whole: boolean,
): Promise<InstanceSummary[]> {
  const known: Known = new Map()
  for (const match of matches) if (!known.has(match.id)) known.set(match.id, match)
  if (!whole) await addMatchingCallers(runtime, filter, known)
  return [...known.values()].filter(
    ({ parentInstanceId }) => parentInstanceId === undefined || !known.has(parentInstanceId),
  )
}

const isRunning = ({ state }: InstanceSummary) => state === "running" || state === "suspended"
const startOf = ({ startedAt }: InstanceSummary) =>
  startedAt === undefined ? Number.NEGATIVE_INFINITY : Date.parse(startedAt)

/** Running before ended, then the most recently started first. */
const runningThenNewest = (left: InstanceSummary, right: InstanceSummary) =>
  Number(isRunning(right)) - Number(isRunning(left)) || startOf(right) - startOf(left)

/**
 * Camunda 7's refusal of a selection more than one candidate may answer, `why` what happened where
 * the instances the candidates called left it unsettled.
 */
function ambiguous(selection: Selection, roots: InstanceSummary[], whole: boolean, why?: string) {
  const candidates = roots.sort(runningThenNewest).map(candidateOf)
  return ambiguousSelection(
    {
      kind: "selection-ambiguous",
      selection,
      candidates: candidates.slice(0, LISTED_CANDIDATES),
      more: candidates.length > LISTED_CANDIDATES || !whole,
    },
    why,
  )
}

/** The match no other match called that started last, of the 11 most recently started. */
async function latestOf(runtime: ProcessRuntime, selection: Selection, filter: InstanceFilter) {
  const { items, next } = await runtime.searchInstances(filter, { limit: MATCH_LIMIT })
  const roots = await rootsOf(runtime, filter, items, next === undefined)
  const rootIds = new Set(roots.map(({ id }) => id))
  const newest = items.find(({ id }) => rootIds.has(id))
  if (newest !== undefined) return newest.id
  if (roots.length === 0) throw new WorkflowError({ kind: "selection-not-found", selection })
  throw ambiguous(selection, roots, false, ALL_CALLED)
}

/** The id of the one instance the filters of `selection` match, or Camunda 7's refusal. */
async function selectedId(runtime: ProcessRuntime, selection: Selection): Promise<string> {
  const filter = filterOf(selection)
  if (selection.latest) return latestOf(runtime, selection, filter)
  const page = { limit: MATCH_LIMIT }
  const [running, ended] = await Promise.all([
    runtime.searchInstances({ ...filter, lifecycle: "running" }, page),
    runtime.searchInstances({ ...filter, lifecycle: "ended" }, page),
  ])
  const whole = running.next === undefined && ended.next === undefined
  const roots = await rootsOf(runtime, filter, [...running.items, ...ended.items], whole)
  const [only, ...others] = roots
  if (only === undefined) throw new WorkflowError({ kind: "selection-not-found", selection })
  if (others.length > 0) throw ambiguous(selection, roots, whole)
  if (!whole) throw ambiguous(selection, roots, false, ONE_OF_MORE)
  return only.id
}

/** The refusal of an id the engine's dialect gives no instance, before anything is read. */
function refusedId(engine: ResolvedContractEngine, id: string | undefined): void {
  const dialect = dialectArgumentsOf(engine)
  if (id === undefined || dialect.instanceId(id)) return
  throw new WorkflowToolError(
    "INVALID_SELECTION",
    `processInstanceId "${id}" is no instance on engine "${engine.engineId}": it takes ${dialect.instanceIdIs}.`,
  )
}

/** The details of the incidents shown whose rows lack them whole, by their ids. */
async function textsOf(runtime: ProcessRuntime, detail: InstanceDetail): Promise<IncidentTexts> {
  const lacking = incidentsByTime(detail)
    .slice(0, MAX_INCIDENTS)
    .filter(({ details }) => details === undefined || details.truncated)
  const read = await Promise.all(
    lacking.map(async ({ id }) => [id, await runtime.getIncidentDetails(id)] as const),
  )
  return new Map(
    read.filter((entry): entry is [IncidentId, IncidentDetails] => entry[1] !== undefined),
  )
}

/** The instance `args` select on the cluster `engine`, as the model reads it. */
export async function clusterInspectForModel(engine: ResolvedContractEngine, args: InspectArgs) {
  const selection = selectionOf(args)
  const failed = (error: unknown) =>
    contractToolError(asToolError(error, engine.engineId, AS_EXPORTED))
  try {
    checkSelection(selection)
  } catch (error) {
    throw failed(error)
  }
  refusedId(engine, selection.id)
  const runtime = runtimeOf(engine)
  try {
    const id = InstanceId(selection.id ?? (await selectedId(runtime, selection)))
    const detail = await runtime.getInstanceDetail(id)
    if (detail === undefined) throw new WorkflowError({ kind: "instance-missing", id })
    return clusterInspectView(
      detail,
      {
        variables: args.includeVariables === true,
        history: args.includeHistory === true,
        stacktrace: args.includeStacktraces === true,
      },
      await textsOf(runtime, detail),
    )
  } catch (error) {
    throw failed(error)
  }
}
