/**
 * The web app's instance list of a process screen over the engine a call resolved, in any dialect:
 * a page of 50 instances of one version by its filter (a scope, an element, the exact business key,
 * variable conditions) and its cursor, and on the first page the counts of the scopes, by the
 * screens' builder (`InstanceList` of @miragon/pulse-screens/builder) over the engine contract's
 * runtime of the engine (`runtimeOf`), serialized by `ScreenJson`: the same JSON the editors'
 * adapters build from the same answers (D2). The rows and the counts are the list, so a failure of
 * either is the read's. A condition of a kind the engine refuses (Camunda 8: an ordering or a
 * date) is a refusal no retry changes (`REFUSED_CONDITION`), before anything is read. On a Camunda 7
 * engine a list by variable conditions reads the history's variables of the instances it finds, so
 * it guards the engine for every path that lists (the feed, `engine_get_screen`), one rule each
 * (#980): it is refused (`REFUSED_CONDITION`) before anything is read without a version or a
 * process to narrow it, and past `C7_VARIABLE_CONDITIONS_MOST` conditions; it reads one at a time
 * per engine (`variableTurn`), whoever asks, its 30 s on the floor running from its turn; and its
 * counts stop at c7-core's `VARIABLE_COUNT_MOST` as lower bounds (the server's runtime,
 * `engine-runtime.ts`). The search and the history counts load the engine's database, so the first
 * page stands on the floor of 30 s per caller and arguments (`screen-floor.ts`), which a Refresh
 * repeats; a later page is read each time, since its cursor belongs to the first page read before it
 * (on Camunda 7 an offset every first page names alike), and a later page kept from an older read
 * would leave a gap after a newer first page. The model's `engine_get_screen` (`screen` `instances`,
 * `instance-list-form.ts`) reads a version's list here on the same floor, and without a version the
 * whole engine's (`buildEngineInstanceListData`, `InstanceList.readEngine`) or a process's across its
 * versions in its tenant (`buildProcessInstanceListData`, `InstanceList.readProcess`, the process its
 * key names where no tenant is asked, `listed-process.ts`), each row naming its version, each on a
 * floor of its own; the feed always names a version.
 */

import { DefinitionId, PageCursor, type ProcessRuntime } from "@miragon/pulse-engine-core"
import {
  VariableConditionTypes,
  type EngineInstanceListData,
  type InstanceListData,
  type ProcessInstanceListData,
  type InstanceListFilterData,
  type InstanceScopeCode,
  type VariableConditionData,
  type VariableConditionKindCode,
} from "@miragon/pulse-screens"
import { InstanceList, ScreenJson } from "@miragon/pulse-screens/builder"
import { createTurn } from "../../lib/engine/per-engine.js"
import { C7_VARIABLE_CONDITIONS_MOST } from "../../lib/shared/variable-conditions-most.js"
import { partOf, sharedSince } from "../../lib/engine/runtime-parts.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { listedProcessOf, type ProcessRequestData } from "./listed-process.js"
import { type ScreenFloor, screenFloor } from "./screen-floor.js"

/** What the feed takes: the version, the list's filter and the cursor of a later page. */
export interface InstanceListRequestData {
  readonly definitionId: string
  readonly scope: InstanceScopeCode
  readonly element?: string | undefined
  readonly businessKey?: string | undefined
  readonly variables?: readonly VariableConditionData[] | undefined
  readonly after?: string | undefined
}

/** What the whole engine's list takes, the model's alone: the list's filter and the cursor. */
export type EngineInstanceListRequestData = Omit<InstanceListRequestData, "definitionId">

/** What a process's list takes, the model's alone: the process, the list's filter and the cursor. */
export type ProcessInstanceListRequestData = EngineInstanceListRequestData & ProcessRequestData

/** The refusal of conditions the engine refuses: no retry changes it. */
class RefusedConditionError extends Error {
  readonly code = "REFUSED_CONDITION" as const

  constructor(message: string) {
    super(message)
    this.name = "RefusedConditionError"
  }
}

/** The refusal of a condition of a kind the engine refuses. */
function refusedKind(
  condition: VariableConditionData,
  kind: VariableConditionKindCode,
  engineId: string,
): RefusedConditionError {
  const what = kind === "date" ? "a date" : "greater or less than"
  return new RefusedConditionError(
    `Engine "${engineId}" can't compare a variable by ${what}, so the condition on "${condition.name}" finds nothing it can read.`,
  )
}

/** Whether `request` holds a variable condition. */
function byVariables(request: EngineInstanceListRequestData): boolean {
  return (request.variables?.length ?? 0) > 0
}

/**
 * The refusal of a Camunda 7 list by variable conditions that no version or process narrows
 * (`scoped` false), or of more than `C7_VARIABLE_CONDITIONS_MOST` conditions; none on a cluster.
 */
function refuseOnCamunda7(
  engine: RuntimeEngine,
  request: EngineInstanceListRequestData,
  scoped: boolean,
): void {
  const conditions = request.variables?.length ?? 0
  if (!("client" in engine) || conditions === 0) return
  if (!scoped) {
    throw new RefusedConditionError(
      `Engine "${engine.engineId}" lists instances by variable conditions within one process only: name a version (processDefinitionId) or a process (processDefinitionKey).`,
    )
  }
  if (conditions > C7_VARIABLE_CONDITIONS_MOST) {
    throw new RefusedConditionError(
      `Engine "${engine.engineId}" takes at most ${String(C7_VARIABLE_CONDITIONS_MOST)} variable conditions, so a list by ${String(conditions)} reads nothing.`,
    )
  }
}

/**
 * The turn of a Camunda 7 engine's list by variable conditions (`createTurn`): one at a time per
 * engine, whoever asks, while every other read passes. The list begins as its turn comes, having
 * sent nothing before, so its floor's 30 s run from there.
 */
const variableTurn = createTurn()

/** The kind of `condition` an engine may refuse: an ordering, a date; none for the rest. */
function kindOf(condition: VariableConditionData): VariableConditionKindCode | undefined {
  if (condition.operator === "like") return undefined
  if (VariableConditionTypes.of(condition) === "date") return "date"
  return condition.operator === "greaterThan" || condition.operator === "lessThan"
    ? "ordering"
    : undefined
}

/** The list's filter as the builder takes it, without the parts the request leaves out. */
export function filterOf({
  scope,
  element,
  businessKey,
  variables,
}: EngineInstanceListRequestData): InstanceListFilterData {
  return {
    scope,
    ...(element === undefined ? {} : { elementId: element }),
    ...(businessKey === undefined ? {} : { businessKey }),
    ...(variables === undefined || variables.length === 0 ? {} : { variables }),
  }
}

/** How a list is read: when its first page began, and the runtime of the call. */
interface ListRead {
  readonly now?: () => Date
  /** The call's runtime, which its other reads share; without it a runtime of its own. */
  readonly runtime?: ProcessRuntime
}

/**
 * The runtime the list of `request` reads on `engine`, the call's where it names one, refused
 * before anything is read where the request holds a condition of a kind the engine refuses, or
 * conditions a Camunda 7 engine refuses (`refuseOnCamunda7`; `scoped` where a version or a process
 * narrows the list).
 */
function listRuntimeOf(
  engine: RuntimeEngine,
  request: EngineInstanceListRequestData,
  scoped: boolean,
  called?: ProcessRuntime,
) {
  refuseOnCamunda7(engine, request, scoped)
  const runtime = partOf(engine, called)
  const refused = new Set(runtime.refusedVariableConditions?.() ?? [])
  for (const condition of request.variables ?? []) {
    const kind = kindOf(condition)
    if (kind !== undefined && refused.has(kind)) {
      throw refusedKind(condition, kind, engine.engineId)
    }
  }
  return runtime
}

/**
 * Refuses before anything is read what the list of `request` on `engine` refuses
 * (`listRuntimeOf`, through the call's runtime), for a caller that reads more before the list (the
 * cockpit's instance list, `cluster-instances.ts`); `scoped` where a version or a process narrows
 * the list.
 */
export function refuseListConditions(
  engine: RuntimeEngine,
  request: EngineInstanceListRequestData,
  { scoped, called }: Listed,
): void {
  listRuntimeOf(engine, request, scoped, called)
}

/** What a list is narrowed by (a version or a process) and the call's runtime, where it names one. */
export interface Listed {
  readonly scoped: boolean
  readonly called?: ProcessRuntime | undefined
}

/**
 * `read` through the runtime the list of `request` reads on `engine` (`listRuntimeOf`, which
 * refuses first), a Camunda 7 engine's list by variable conditions in its engine's turn
 * (`variableTurn`).
 */
async function readListed<List>(
  engine: RuntimeEngine,
  request: EngineInstanceListRequestData,
  { scoped, called }: Listed,
  read: (runtime: ProcessRuntime) => Promise<List>,
): Promise<List> {
  const runtime = listRuntimeOf(engine, request, scoped, called)
  if (!("client" in engine) || !byVariables(request)) return read(runtime)
  return variableTurn(engine.client, () => read(runtime))
}

/** The builder's request of the list `request` asks for, without its version. */
function listedBy(request: EngineInstanceListRequestData) {
  return {
    filter: filterOf(request),
    ...(request.after === undefined ? {} : { after: PageCursor(request.after) }),
  }
}

/**
 * A list and when the oldest count it took from another part of its call was sent (a capped
 * count's statistics, `sharedSince`), which its floor ages from where that is older than its start.
 */
interface Floored<List> {
  readonly list: List
  readonly readAt: number
}

/** `list`, read through `runtime`, naming the oldest count it took where that is older. */
function flooredOf<List extends { readonly asOf: string }>(
  list: List,
  runtime: ProcessRuntime,
): Floored<List> {
  const readAt = sharedSince(runtime)
  if (readAt >= Date.parse(list.asOf)) return { list, readAt }
  return { list: { ...list, asOf: new Date(readAt).toISOString() }, readAt }
}

/** The instance list of `request` on `engine`, read at `now`. */
async function readInstanceList(
  engine: RuntimeEngine,
  request: InstanceListRequestData,
  now: () => Date,
): Promise<Floored<InstanceListData>> {
  return readListed(engine, request, { scoped: true }, async (runtime) => {
    const model = await InstanceList.read(
      engine.engineId,
      { definitionId: DefinitionId(request.definitionId), ...listedBy(request) },
      runtime,
      now,
    )
    return flooredOf(ScreenJson.instanceList(model), runtime)
  })
}

/** The whole engine's instance list of `request` on `engine`, read at `now`. */
async function readEngineInstanceList(
  engine: RuntimeEngine,
  request: EngineInstanceListRequestData,
  now: () => Date,
  called?: ProcessRuntime,
): Promise<Floored<EngineInstanceListData>> {
  return readListed(engine, request, { scoped: false, called }, async (runtime) => {
    const model = await InstanceList.readEngine(engine.engineId, listedBy(request), runtime, now)
    return flooredOf(ScreenJson.engineInstanceList(model), runtime)
  })
}

/** The list of `request`'s process across its versions in its tenant on `engine`, read at `now`. */
async function readProcessInstanceList(
  engine: RuntimeEngine,
  request: ProcessInstanceListRequestData,
  now: () => Date,
  called?: ProcessRuntime,
): Promise<Floored<ProcessInstanceListData>> {
  return readListed(engine, request, { scoped: true, called }, async (runtime) => {
    const process = await listedProcessOf(engine, runtime, request)
    const model = await InstanceList.readProcess(
      engine.engineId,
      { process, ...listedBy(request) },
      runtime,
      now,
    )
    return flooredOf(ScreenJson.processInstanceList(model), runtime)
  })
}

/** Each list's floor ages from its oldest read: a count another part of its call read before. */
const readAt = ({ readAt: at }: Floored<unknown>) => at

/**
 * A Camunda 7 list by variable conditions waits for its engine's turn (`variableTurn`) inside its
 * floor, so a call repeated meanwhile shares the read that waits, however long, and never queues
 * the same reads again (`waitsTurn`). One that reads longer than 30 s from its turn answers those
 * calls and is not kept. A list that takes no turn (one without such a condition, any of a cluster,
 * the whole engine's) ages from its start.
 */
const listFloor = screenFloor<Floored<InstanceListData>>({ readAt, waitsTurn: true })

const engineListFloor = screenFloor<Floored<EngineInstanceListData>>({ readAt })

const processListFloor = screenFloor<Floored<ProcessInstanceListData>>({
  readAt,
  waitsTurn: true,
})

/** The list of a first page off its floor, a later page read each time. */
async function listOf<List>(
  floor: ScreenFloor<Floored<List>>,
  engine: RuntimeEngine,
  request: { readonly after?: string },
  read: () => Promise<Floored<List>>,
): Promise<List> {
  const { list } = await (request.after === undefined ? floor(engine, request, read) : read())
  return list
}

/**
 * The instance list of `request` on `engine`, read at `now`: its first page one read in the floor's
 * 30 s, a later page read each time.
 */
export function buildInstanceListData(
  engine: RuntimeEngine,
  request: InstanceListRequestData,
  now: () => Date = () => new Date(),
): Promise<InstanceListData> {
  return listOf(listFloor, engine, request, () => readInstanceList(engine, request, now))
}

/**
 * The whole engine's instance list of `request` on `engine`, read at `now` through the call's
 * `runtime` where it names one, as a version's is: its first page one read in the floor's 30 s, a
 * later page read each time.
 */
export function buildEngineInstanceListData(
  engine: RuntimeEngine,
  request: EngineInstanceListRequestData,
  { now = () => new Date(), runtime }: ListRead = {},
): Promise<EngineInstanceListData> {
  return listOf(engineListFloor, engine, request, () =>
    readEngineInstanceList(engine, request, now, runtime),
  )
}

/**
 * The list of `request`'s process across its versions in its tenant on `engine`, read at `now`
 * through the call's `runtime` where it names one, as a version's is: its first page one read in
 * the floor's 30 s, a later page read each time.
 */
export function buildProcessInstanceListData(
  engine: RuntimeEngine,
  request: ProcessInstanceListRequestData,
  { now = () => new Date(), runtime }: ListRead = {},
): Promise<ProcessInstanceListData> {
  return listOf(processListFloor, engine, request, () =>
    readProcessInstanceList(engine, request, now, runtime),
  )
}
