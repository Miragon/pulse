/**
 * The screens and boards as JSON for the model and for any page that renders them with
 * @miragon/pulse-blocks (owner decision 2026-11-24, #666): read-only model tools that return the
 * JSON form of a web app's screen or of a built board with the form's version, data only, no view
 * (`data/json-forms.ts`, over the builders and floors of the feeds). D10 holds for the screens as
 * UI: the web app's pages still read the app-only `SCREEN_FEEDS`, and new engine UI of the chat is
 * a cockpit route. Their marks are the feeds': every dialect, a screen through the engine contract
 * (`resolveRuntimeEngine`, a failed read with the contract's failure as its code), a board over the
 * engines it names, each by its name. The model's lists on a Camunda 8 cluster are screens too
 * (owner decision Q5 of #767, 2026-11-30): an instance list, a search and an incident list, in the
 * names the model's other tools give a version, an element, a business key, while the
 * `engine_list_*` tools stay Camunda 7's; and its open jobs, every one or those without retries
 * (#841, slice M6), in the name the cockpit's jobs view takes them by (`failedOnly`), and its open
 * user tasks, the oldest first (slice U6), each at an element or of an instance in the names the
 * model's other tools give them (`activityId`, `processInstanceId`; the jobs' since #941). A job
 * list narrowed to a process, a version, an element or an instance holds only jobs in an instance,
 * so on Camunda 7 no timer start event's job and no signal start event's asynchronous one, which
 * the whole engine's list alone holds and the description says in one clause (#941). A list of a
 * process across its versions takes its key and its tenant as the process screen does, in a
 * version's place (#767 B7), each a filter of the engine contract. An instance list takes the
 * instance list feed's variable conditions (#980), which its builder refuses where the engine's
 * dialect cannot hold them (instance-list-data.ts: a cluster an ordering or a date, Camunda 7 a list
 * no version or process narrows, or more than three). A version's id or a list's
 * cursor the engine's dialect cannot hold is refused before anything is read
 * (`dialect-arguments.ts`): a BPMN process id, which Camunda 8's own API calls processDefinitionId,
 * would list nothing and count exact zeros, and a cursor no search of the list handed out would
 * read its first page again on a cluster.
 *
 * The incident list narrows by an instance, an element, a type and a window of when they were
 * raised, in the names `engine_list_incidents` takes them by (#841, slice M5), its processes'
 * counts on the whole engine's unfiltered first page alone; a filter the engine's dialect cannot
 * hold (a Camunda 7 instance's id on a cluster, a type no cluster names) its builder refuses before
 * anything is read, for the tool and the feed alike.
 *
 * The cause list (#671, slice S5) groups an engine's open root incidents by process and cause from
 * its newest, narrowed as the incident list is by a process in its tenant, an element, a type and a
 * time they were raised before, and by a message's signature, which no engine filters by; where an
 * element, a type and a signature name one cause, that cause's incidents 50 a page by its own
 * cursor. Its builder refuses a type the dialect cannot hold and a cursor that is none of a
 * cause's, for the tool and the feed; a tenant without a process this tool refuses, as it does for
 * the lists.
 */

import type { BoardFiles } from "../board-files.js"
import { namedReads } from "../data/feeds.js"
import { readBoardForm, readScreenForm, type ScreenFormTarget } from "../data/json-forms.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  resolveRuntimeEngine,
  type RuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { dialectArgumentsOf, refuseForeignId } from "../lib/engine/dialect-arguments.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import {
  getBoardInput,
  getScreenInput,
  type InstanceScope,
  type ScreenKind,
  type VariableConditionInput,
} from "../schemas/index.js"
import { ENGINE_GET_BOARD, ENGINE_GET_SCREEN } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

/** What a call asks of a screen: the screen and the ids and filters of the tool's input. */
interface ScreenArgs {
  readonly screen: ScreenKind
  readonly processDefinitionKey?: string | undefined
  readonly tenantId?: string | undefined
  readonly version?: number | undefined
  readonly processInstanceId?: string | undefined
  readonly processDefinitionId?: string | undefined
  readonly scope?: InstanceScope | undefined
  readonly activityId?: string | undefined
  readonly businessKey?: string | undefined
  readonly variables?: readonly VariableConditionInput[] | undefined
  readonly incidentType?: string | undefined
  readonly incidentTimestampAfter?: string | undefined
  readonly incidentTimestampBefore?: string | undefined
  readonly failedOnly?: boolean | undefined
  readonly messageSignature?: string | undefined
  readonly after?: string | undefined
  readonly text?: string | undefined
}

type ScreenParam = Exclude<keyof ScreenArgs, "screen">

/** The ids and filters each screen takes. */
const TAKES: Readonly<Record<ScreenKind, readonly ScreenParam[]>> = {
  engine: [],
  process: ["processDefinitionKey", "tenantId", "version"],
  instance: ["processInstanceId"],
  instances: [
    "processDefinitionId",
    "processDefinitionKey",
    "tenantId",
    "scope",
    "activityId",
    "businessKey",
    "variables",
    "after",
  ],
  find: ["text"],
  incidents: [
    "processDefinitionId",
    "processDefinitionKey",
    "tenantId",
    "processInstanceId",
    "activityId",
    "incidentType",
    "incidentTimestampAfter",
    "incidentTimestampBefore",
    "after",
  ],
  jobs: [
    "processDefinitionId",
    "processDefinitionKey",
    "tenantId",
    "processInstanceId",
    "activityId",
    "failedOnly",
    "after",
  ],
  tasks: [
    "processDefinitionId",
    "processDefinitionKey",
    "tenantId",
    "processInstanceId",
    "activityId",
    "after",
  ],
  causes: [
    "processDefinitionKey",
    "tenantId",
    "activityId",
    "incidentType",
    "incidentTimestampBefore",
    "messageSignature",
    "after",
  ],
}

/** The screens that list a version or a process across its versions, never both. */
const LISTS: readonly ScreenKind[] = ["instances", "incidents", "jobs", "tasks"]

/** The screens that take a tenant with a process's key alone. */
const TENANTED: readonly ScreenKind[] = [...LISTS, "causes"]

/** Every id and filter of the tool's input, each once, in the order a refusal names them. */
const SCREEN_PARAMS: readonly ScreenParam[] = [...new Set(Object.values(TAKES).flat())]

/** Arguments a screen does not take, or without the id it needs: no retry changes them. */
class ScreenSelectionError extends Error {
  readonly code = "INVALID_SELECTION" as const

  constructor(message: string) {
    super(message)
    this.name = "ScreenSelectionError"
  }
}

/** The value `args` must give `param` for their screen, or the refusal that it is missing. */
function needed<P extends ScreenParam>(args: ScreenArgs, param: P): NonNullable<ScreenArgs[P]> {
  const value = args[param]
  if (value === undefined) throw new ScreenSelectionError(`Screen ${args.screen} needs ${param}.`)
  return value
}

/** Each screen's target from arguments that name only what it takes. */
const TARGETS: Readonly<Record<ScreenKind, (args: ScreenArgs) => ScreenFormTarget>> = {
  engine: () => ({ screen: "engine" }),
  process: (args) => ({
    screen: "process",
    process: needed(args, "processDefinitionKey"),
    tenantId: args.tenantId,
    version: args.version,
  }),
  instance: (args) => ({ screen: "instance", instanceId: needed(args, "processInstanceId") }),
  // The instance list feed's request, field for field, so one caller's tool call and feed call
  // share the floor (it keeps per caller).
  instances: (args) => ({
    screen: "instances",
    list: {
      definitionId: args.processDefinitionId,
      scope: needed(args, "scope"),
      element: args.activityId,
      businessKey: args.businessKey,
      variables: args.variables,
      after: args.after,
      process: args.processDefinitionKey,
      tenantId: args.tenantId,
    },
  }),
  find: (args) => ({ screen: "find", text: needed(args, "text") }),
  // The incident list feed's request, field for field, so the model and a page share one floor.
  incidents: (args) => ({
    screen: "incidents",
    list: {
      definitionId: args.processDefinitionId,
      processInstanceId: args.processInstanceId,
      activityId: args.activityId,
      incidentType: args.incidentType,
      incidentTimestampAfter: args.incidentTimestampAfter,
      incidentTimestampBefore: args.incidentTimestampBefore,
      after: args.after,
      process: args.processDefinitionKey,
      tenantId: args.tenantId,
    },
  }),
  // The job list feed's request, field for field, so the model and a page share one floor.
  jobs: (args) => ({
    screen: "jobs",
    list: {
      definitionId: args.processDefinitionId,
      element: args.activityId,
      instance: args.processInstanceId,
      failedOnly: args.failedOnly,
      after: args.after,
      process: args.processDefinitionKey,
      tenantId: args.tenantId,
    },
  }),
  // The task list feed's request, field for field, so the model and a page share one floor.
  tasks: (args) => ({
    screen: "tasks",
    list: {
      definitionId: args.processDefinitionId,
      element: args.activityId,
      instance: args.processInstanceId,
      after: args.after,
      process: args.processDefinitionKey,
      tenantId: args.tenantId,
    },
  }),
  // The cause list feed's request, field for field, so the model and a page share its reads'
  // floors.
  causes: (args) => ({
    screen: "causes",
    causes: {
      process: args.processDefinitionKey,
      tenantId: args.tenantId,
      activityId: args.activityId,
      incidentType: args.incidentType,
      messageSignature: args.messageSignature,
      incidentTimestampBefore: args.incidentTimestampBefore,
      after: args.after,
    },
  }),
}

/** The refusal of a list's arguments that name a version and a process, or a tenant of no process. */
function listedOnce(args: ScreenArgs): void {
  const { processDefinitionId, processDefinitionKey } = args
  if (processDefinitionId !== undefined && processDefinitionKey !== undefined) {
    throw new ScreenSelectionError(
      `Screen ${args.screen} takes processDefinitionId or processDefinitionKey, not both.`,
    )
  }
  if (!TENANTED.includes(args.screen)) return
  if (args.tenantId !== undefined && processDefinitionKey === undefined) {
    throw new ScreenSelectionError(
      `Screen ${args.screen} takes tenantId with processDefinitionKey alone.`,
    )
  }
}

/** The screen `args` ask for; refused when they name an id it does not take or lack its own. */
function targetOf(args: ScreenArgs): ScreenFormTarget {
  const others = SCREEN_PARAMS.filter(
    (param) => args[param] !== undefined && !TAKES[args.screen].includes(param),
  )
  if (others.length > 0) {
    throw new ScreenSelectionError(`Screen ${args.screen} takes no ${others.join(" or ")}.`)
  }
  listedOnce(args)
  return TARGETS[args.screen](args)
}

/** The element a list `target` names, whose cursor on Camunda 7 pages the element's two lists. */
function elementOf(target: ScreenFormTarget): string | undefined {
  if (target.screen === "incidents") return target.list.activityId
  return target.screen === "jobs" ? target.list.element : undefined
}

/**
 * `target` when `engine`'s dialect can hold the version's id, the instance's id and the cursor it
 * names; otherwise the refusal that says what the call takes, before anything is read. The incident,
 * job and task lists take a version's id by the same rule and a cursor by their own search's
 * (Camunda 7's incident cursor names a place within incidents raised at once, its job cursor a row
 * of its job search's total order, each by `TiedPages` and at an element the places of the
 * element's list and its body's, its task cursor an offset), the job and task lists an instance's
 * id by the rule every tool takes one by (`refuseForeignId`).
 */
function heldBy(engine: RuntimeEngine, target: ScreenFormTarget): ScreenFormTarget {
  if (!("list" in target)) return target
  const { definitionId, after } = target.list
  const dialect = dialectArgumentsOf(engine)
  if (definitionId !== undefined && !dialect.versionId(definitionId)) {
    throw new ScreenSelectionError(
      `processDefinitionId "${definitionId}" is no version on engine "${engine.engineId}": it takes ${dialect.versionIdIs}, the process screen's data.selected.id.`,
    )
  }
  if (target.screen === "jobs" || target.screen === "tasks") {
    refuseForeignId(engine, "instance", target.list.instance)
  }
  const cursorHeld = {
    instances: dialect.cursor,
    incidents: (value: string) => dialect.incidentCursor(value, elementOf(target)),
    jobs: (value: string) => dialect.jobCursor(value, elementOf(target)),
    tasks: dialect.taskCursor,
  }[target.screen]
  if (after !== undefined && !cursorHeld(after)) {
    throw new ScreenSelectionError(
      `after "${after}" is no page cursor of engine "${engine.engineId}": it takes the next of the page before, as given.`,
    )
  }
  return target
}

/** The screen and board tools, the board's over `boards` (none without ENGINE_BOARDS_DIR). */
export function registerScreenTools(register: EngineToolRegistrar, boards?: BoardFiles): void {
  register({
    name: ENGINE_GET_SCREEN,
    category: "screens",
    description:
      "A web app screen as JSON: engine (processes, " +
      "counts), process (versions' counts, one version's badges), instance (incidents, waits, " +
      "path, variables), find (by id; 20 by business key); lists, 50 a page: instances (scope " +
      "counts on page 1), incidents (open root; processes' counts on the unfiltered " +
      "page 1), jobs (open, without retries first, both counts per page; start events' only " +
      "engine-wide), tasks (open user tasks, oldest first, count per page; part: may miss " +
      "rows), causes (open root incidents by process and cause, newest first, read.complete " +
      "false: lower bounds; a cause named: its incidents). Check formatVersion.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    // As the screen feeds: through the engine contract, an engine of every dialect.
    dialects: EVERY_DIALECT,
    inputSchema: { ...getScreenInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const asked = targetOf(args)
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      const target = heldBy(engine, asked)
      return await readScreenForm(engine, target).catch((error: unknown) => {
        throw contractToolError(error)
      })
    },
  })

  register({
    name: ENGINE_GET_BOARD,
    category: "screens",
    description:
      "A board as JSON, from the engines it names as engine_open_cockpit shows it. Check " +
      "formatVersion.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    // As the board feed: the board names its engines, of every dialect, each by its name.
    dialects: EVERY_DIALECT,
    inputSchema: getBoardInput.shape,
    handler: (registry: EngineRegistry, { board }, call?: EngineCallContext) =>
      readBoardForm(
        boards,
        board,
        namedReads({ registry, boards }, { dialects: EVERY_DIALECT }, call).resolve,
      ),
  })
}
