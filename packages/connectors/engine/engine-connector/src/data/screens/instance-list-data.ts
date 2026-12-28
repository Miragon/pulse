/**
 * The web app's instance list of a process screen over the engine a call resolved, in any dialect:
 * a page of 50 instances of one version by its filter (a scope, an element, the exact business key,
 * variable conditions) and its cursor, and on the first page the counts of the scopes, by the
 * screens' builder (`InstanceList` of @miragon/pulse-screens/builder) over the engine contract's
 * runtime of the engine (`runtimeOf`), serialized by `ScreenJson`: the same JSON the editors'
 * adapters build from the same answers (D2). The rows and the counts are the list, so a failure of
 * either is the read's. A condition of a kind the engine refuses (Camunda 8: an ordering or a date)
 * is a refusal no retry changes (`REFUSED_CONDITION`), before anything is read. On a Camunda 7
 * engine a list by variable conditions reads the history's variables of the instances it finds, so
 * it guards the engine for every path that lists (the feed, `engine_get_screen`), one rule each
 * (#980): it is refused (`REFUSED_CONDITION`) before anything is read without a version or a
 * process to narrow it, and past `C7_VARIABLE_CONDITIONS_MOST` conditions; it reads one at a time
 * per engine (`variableTurns`), whoever asks, its 30 s on the floor running from its turn; and its
 * counts stop at c7-core's `VARIABLE_COUNT_MOST` as lower bounds (the server's runtime,
 * `engine-runtime.ts`). The search and the history counts load the engine's database, so the first
 * page stands on the floor of 30 s per caller and arguments (`floor`), which a Refresh repeats and
 * which it keeps through a write; a later page is read each time, since its cursor belongs to the
 * first page read before it (on Camunda 7 an offset every first page names alike), and a later page
 * kept from an older read would leave a gap after a newer first page. The model's
 * `engine_get_screen` (`screen` `instances`, `instance-list-form.ts`) reads a version's list here
 * on the same floor, and without a version the whole engine's (`buildEngineInstanceListData`,
 * `InstanceList.readEngine`) or a process's across its versions in its tenant
 * (`buildProcessInstanceListData`, `InstanceList.readProcess`, the process its key names where no
 * tenant is asked, `listed-process.ts`), each row naming its version, each on a floor of its own;
 * the feed always names a version.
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
import { floor, type Reading, view } from "../../lib/engine/floor.js"
import { createOwnerGate } from "../../lib/engine/per-engine.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { partOf } from "../../lib/engine/runtime-parts.js"
import { C7_VARIABLE_CONDITIONS_MOST } from "../../lib/shared/variable-conditions-most.js"
import { listedProcessOf, type ProcessRequestData } from "./listed-process.js"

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
  if (!("client" in engine)) return
  if (!scoped) {
    throw new RefusedConditionError(
      `Engine "${engine.engineId}" lists instances by variable conditions within one process only: name a version (processDefinitionId) or a process (processDefinitionKey).`,
    )
  }
  const conditions = request.variables?.length ?? 0
  if (conditions > C7_VARIABLE_CONDITIONS_MOST) {
    throw new RefusedConditionError(
      `Engine "${engine.engineId}" takes at most ${String(C7_VARIABLE_CONDITIONS_MOST)} variable conditions, so a list by ${String(conditions)} reads nothing.`,
    )
  }
}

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

/** Whether a version or a process narrows a list. */
export interface Listed {
  readonly scoped: boolean
  /** The call's runtime, through which every build of the call reads without it too. */
  readonly called?: ProcessRuntime | undefined
}

/**
 * Refuses the list of `request` on `engine`, before anything is read and before it waits for a
 * turn, where the request holds a condition of a kind the engine refuses, or conditions a Camunda 7
 * engine refuses (`refuseOnCamunda7`; `scoped` where a version or a process narrows the list). Each
 * list here asks it first, and a caller that reads more before its list (the cockpit's instance
 * list, `cluster-instances.ts`).
 */
export function refuseListConditions(
  engine: RuntimeEngine,
  request: EngineInstanceListRequestData,
  { scoped }: Listed,
): void {
  if (!byVariables(request)) return
  refuseOnCamunda7(engine, request, scoped)
  const refused = new Set(partOf(engine).refusedVariableConditions?.() ?? [])
  for (const condition of request.variables ?? []) {
    const kind = kindOf(condition)
    if (kind !== undefined && refused.has(kind)) {
      throw refusedKind(condition, kind, engine.engineId)
    }
  }
}

/** The builder's request of the list `request` asks for, without its version. */
function listedBy(request: EngineInstanceListRequestData) {
  return {
    filter: filterOf(request),
    ...(request.after === undefined ? {} : { after: PageCursor(request.after) }),
  }
}

const now = () => new Date()

/** The instance list of a version. */
async function readVersionList(
  { engine, runtime }: Reading,
  request: InstanceListRequestData,
): Promise<InstanceListData> {
  const asked = { definitionId: DefinitionId(request.definitionId), ...listedBy(request) }
  return ScreenJson.instanceList(await InstanceList.read(engine.engineId, asked, runtime, now))
}

/** The whole engine's instance list. */
async function readEngineList(
  { engine, runtime }: Reading,
  request: EngineInstanceListRequestData,
): Promise<EngineInstanceListData> {
  const list = await InstanceList.readEngine(engine.engineId, listedBy(request), runtime, now)
  return ScreenJson.engineInstanceList(list)
}

/** The list of a process across its versions in its tenant. */
async function readProcessList(
  { engine, runtime }: Reading,
  request: ProcessInstanceListRequestData,
): Promise<ProcessInstanceListData> {
  const asked = { process: await listedProcessOf(engine, request), ...listedBy(request) }
  const list = await InstanceList.readProcess(engine.engineId, asked, runtime, now)
  return ScreenJson.processInstanceList(list)
}

/**
 * The turns of the Camunda 7 engines' lists by variable conditions, a version's and a process's
 * alike: one at a time per engine, whoever asks, while every other read passes. A call repeated
 * while its first page waits shares the read that waits, however long, and never queues the same
 * reads again; one that reads longer than 30 s from its turn answers those calls and is not kept.
 */
const variableTurns = createOwnerGate()

/** The turn a list waits for: a cluster's and one without such a condition take none. */
const turn = (request: EngineInstanceListRequestData, engine: RuntimeEngine) =>
  "client" in engine && byVariables(request) ? variableTurns : undefined

/** Asks for the page of a list; through `call`'s runtime every build of the call reads without it too. */
type AsksPage<Request, List> = (
  engine: RuntimeEngine,
  request: Request,
  call?: { readonly runtime: ProcessRuntime },
) => Promise<List>

/**
 * A list, refused where the engine refuses its conditions: its first page by `first`, one read in
 * the floor's 30 s, a later page by `later`, read each time.
 */
function listOf<Request extends EngineInstanceListRequestData, List>(
  scoped: boolean,
  first: AsksPage<Request, List>,
  later: AsksPage<Request, List>,
): AsksPage<Request, List> {
  return async (engine, request) => {
    refuseListConditions(engine, request, { scoped })
    return (request.after === undefined ? first : later)(engine, request)
  }
}

/** The instance list of a version on an engine. */
export const buildInstanceListData = listOf(
  true,
  floor(readVersionList, { turn, outlivesWrites: true }),
  view(readVersionList, { turn }),
)

/** The whole engine's instance list, which on Camunda 7 takes no variable condition. */
export const buildEngineInstanceListData = listOf(
  false,
  floor(readEngineList, { outlivesWrites: true }),
  view(readEngineList),
)

/** The instance list of a process across its versions in its tenant. */
export const buildProcessInstanceListData = listOf(
  true,
  floor(readProcessList, { turn, outlivesWrites: true }),
  view(readProcessList, { turn }),
)
