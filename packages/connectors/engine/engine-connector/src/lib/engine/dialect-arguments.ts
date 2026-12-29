/**
 * What an engine's dialect can hold of what a model's call types, checked before anything is read,
 * each by its dialect core's own rule, so a call a retry cannot mend is refused instead of read: a
 * version's id and a page's cursor of the instance search, of the incident search, of the job
 * search and of the task search. On Camunda 8 a version's id is a key (c8-core's `Keys`), the
 * version's numeric processDefinitionKey, never the BPMN process id, which Camunda 8's own API
 * calls processDefinitionId and which its reads take for no version, so a list by it would count
 * exact zeros; a cursor of any search is one a search handed out (`PageCursors`), where its reads
 * start any other at the first page. On Camunda 7 a version's id is an engine id (`isEngineId`), a
 * cursor of the instance search an offset (`isOffsetCursor`), whose search fails any other only
 * once it asks for its window, one of the incident search an offset with its place within incidents
 * raised at once (`isIncidentCursor`), one of the job search a row's place in its order without
 * ties (`isJobCursor`), and one of the task search an offset again (`isOffsetCursor`), which its
 * pages fill from (`FillingPages`). Camunda 7 gives a version whose `key:version:id` would pass 64
 * characters its generated id alone, so a process key there can't be told from a version's id
 * without a read, and lists nothing. An instance's id is a key on Camunda 8 too, so an id Camunda 7
 * gives an instance (a UUID, say) is refused on a cluster before anything is read
 * (`engine_inspect_process_instance`, #841 M1, `engine_get_process_instance_variables`, M3, and
 * `engine_get_screen`'s task list, U6); on Camunda 7 it is an engine id (`isEngineId`). So is an
 * incident's, so a Camunda 7 incident's id is refused on a cluster alike
 * (`engine_format_incident_issue`, #841 M4): one rule, `refuseForeignId`.
 *
 * The incident list narrows by an instance by the same rule and by an incident type (#841 M5):
 * Camunda 7 holds any type, its own (failedJob, failedExternalTask) or one a process raises, where
 * a cluster answers a type none of its versions names with 400 (c8-core's `IncidentTypes`), so such
 * a type is refused before anything is read in the words a cluster takes. A type a later version
 * adds than the cluster runs (8.10's on 8.9) it answers with 400 too, so that one is refused once
 * the cluster's version is read and before the search, in the words of that version
 * (`refuseIncidentTypeOfLaterVersion`): a cluster reads its version before any other read
 * (c8-core's version floor), so this asks nothing more. Camunda 7's incident and job searches page
 * an element's list by a cursor of their own (`isIncidentCursor` and `isJobCursor` with the
 * element).
 */

import {
  isEngineId,
  isIncidentCursor,
  isJobCursor,
  isOffsetCursor,
} from "@miragon/pulse-c7-core/runtime"
import { IncidentTypes, Keys, PageCursors } from "@miragon/pulse-c8-core"
import { ElementId, PageCursor, type ProcessRuntime } from "@miragon/pulse-engine-core"
import type { EngineDialect } from "../../view-models.js"
import { WorkflowToolError } from "../core-adapter/workflow-errors.js"
import type { RuntimeEngine } from "./resolve-engine.js"

/** The rules of a dialect for what a call types, and how it names a version's id. */
export interface DialectArguments {
  /** True for an id the dialect gives a version. */
  readonly versionId: (value: string) => boolean
  /** A version's id in the dialect, for a refusal to say what the call takes. */
  readonly versionIdIs: string
  /** True for a cursor the dialect's instance search hands out. */
  readonly cursor: (value: string) => boolean
  /** True for a cursor the dialect's incident search hands out, at the element where one is asked. */
  readonly incidentCursor: (value: string, elementId?: string) => boolean
  /** True for an id the dialect gives an instance. */
  readonly instanceId: (value: string) => boolean
  /** An instance's id in the dialect, for a refusal to say what the call takes. */
  readonly instanceIdIs: string
  /** True for an id the dialect gives an incident. */
  readonly incidentId: (value: string) => boolean
  /** An incident's id in the dialect, for a refusal to say what the call takes. */
  readonly incidentIdIs: string
  /** True for a cursor the dialect's job search hands out, at the element where one is asked. */
  readonly jobCursor: (value: string, elementId?: string) => boolean
  /** True for an incident type the dialect can hold. */
  readonly incidentType: (value: string) => boolean
  /** An incident type in the dialect, for a refusal to say what the call takes. */
  readonly incidentTypeIs: string
  /** The incident types an engine of the dialect names at `version`, where they depend on it. */
  readonly incidentTypesAt?: (version: string) => readonly string[]
  /** True for a cursor the dialect's task search hands out. */
  readonly taskCursor: (value: string) => boolean
}

const clusterCursor = (value: string): boolean => PageCursors.holds(PageCursor(value))

const DIALECT_ARGUMENTS: Readonly<Record<EngineDialect, DialectArguments>> = {
  c7: {
    versionId: (value) => isEngineId(value),
    versionIdIs: "the engine's id of a version (order:3:1f2…)",
    cursor: (value) => isOffsetCursor(value),
    incidentCursor: (value, elementId) =>
      isIncidentCursor(value, elementId === undefined ? {} : { elementId: ElementId(elementId) }),
    instanceId: (value) => isEngineId(value),
    instanceIdIs: "the engine's id of an instance",
    incidentId: (value) => isEngineId(value),
    incidentIdIs: "the engine's id of an incident",
    jobCursor: (value, elementId) =>
      isJobCursor(value, elementId === undefined ? {} : { elementId: ElementId(elementId) }),
    incidentType: () => true,
    incidentTypeIs: "failedJob, failedExternalTask or a custom type",
    taskCursor: (value) => isOffsetCursor(value),
  },
  c8: {
    versionId: (value) => Keys.isKey(value),
    versionIdIs: "the version's numeric processDefinitionKey, never the BPMN process id",
    cursor: clusterCursor,
    incidentCursor: clusterCursor,
    instanceId: (value) => Keys.isKey(value),
    instanceIdIs: "the instance's numeric processInstanceKey",
    incidentId: (value) => Keys.isKey(value),
    incidentIdIs: "an incident's numeric key",
    jobCursor: clusterCursor,
    incidentType: (value) => IncidentTypes.holds(value),
    incidentTypeIs: `a cluster's word: ${IncidentTypes.WORDS.join(", ")} (${IncidentTypes.FROM_8_10.join(", ")} from 8.10 on)`,
    incidentTypesAt: (version) => IncidentTypes.of(version),
    taskCursor: clusterCursor,
  },
}

/** The rules of the dialect `engine` speaks. */
export function dialectArgumentsOf(engine: RuntimeEngine): DialectArguments {
  return DIALECT_ARGUMENTS["client" in engine ? "c7" : engine.dialect]
}

/** What a call types: its parameter, the dialect's rule for it and what a refusal says it takes. */
interface ForeignIdRule {
  readonly parameter: string
  readonly holds: (dialect: DialectArguments, value: string) => boolean
  readonly takes: (dialect: DialectArguments) => string
}

/** The rule of each id a call types, by what it names. */
const FOREIGN_IDS = {
  version: {
    parameter: "processDefinitionId",
    holds: (dialect, value) => dialect.versionId(value),
    takes: (dialect) => `${dialect.versionIdIs}, the process screen's data.selected.id`,
  },
  instance: {
    parameter: "processInstanceId",
    holds: (dialect, value) => dialect.instanceId(value),
    takes: (dialect) => dialect.instanceIdIs,
  },
  incident: {
    parameter: "incidentId",
    holds: (dialect, value) => dialect.incidentId(value),
    takes: (dialect) => `${dialect.incidentIdIs}, the id of an incident's row`,
  },
  "incident type": {
    parameter: "incidentType",
    holds: (dialect, value) => dialect.incidentType(value),
    takes: (dialect) => dialect.incidentTypeIs,
  },
} satisfies Record<string, ForeignIdRule>

/** What an id a call types names. */
export type ForeignIdKind = keyof typeof FOREIGN_IDS

/**
 * Refuses `id` where `engine`'s dialect gives no `kind` such an id, before anything is read: the
 * refusal says what the call takes (INVALID_SELECTION), then `more` where the call says where its
 * ids are listed. No id, or one the dialect gives, passes.
 */
export function refuseForeignId(
  engine: RuntimeEngine,
  kind: ForeignIdKind,
  id: string | undefined,
  more?: string,
): void {
  const dialect = dialectArgumentsOf(engine)
  const rule = FOREIGN_IDS[kind]
  if (id === undefined || rule.holds(dialect, id)) return
  throw new WorkflowToolError(
    "INVALID_SELECTION",
    `${rule.parameter} "${id}" is no ${kind} on engine "${engine.engineId}": it takes ` +
      `${rule.takes(dialect)}.${more === undefined ? "" : ` ${more}`}`,
  )
}

/**
 * Refuses the page cursor `after` where the search of `engine`'s dialect hands out none such, by
 * `holds`, before anything is read (INVALID_SELECTION): a cluster would read its first page again
 * for it. No cursor passes.
 */
export function refuseForeignCursor(
  engine: RuntimeEngine,
  after: string | undefined,
  holds: (dialect: DialectArguments, after: string) => boolean,
): void {
  if (after === undefined || holds(dialectArgumentsOf(engine), after)) return
  throw new WorkflowToolError(
    "INVALID_SELECTION",
    `after "${after}" is no page cursor of engine "${engine.engineId}": it takes the next of the ` +
      "page before, as given.",
  )
}

/**
 * Refuses `type` where `engine` names it only from a later version than the one `runtime` reads it
 * at (a cluster before 8.10 and `SECRET_RESOLUTION_ERROR`), once that version is read and before
 * the search the engine would answer with 400: the refusal says what that version takes
 * (INVALID_SELECTION). A dialect whose types depend on no version (Camunda 7) reads no version for
 * it, and no type passes.
 */
export async function refuseIncidentTypeOfLaterVersion(
  engine: RuntimeEngine,
  runtime: Pick<ProcessRuntime, "describeEngine">,
  type: string | undefined,
): Promise<void> {
  const typesAt = dialectArgumentsOf(engine).incidentTypesAt
  if (type === undefined || typesAt === undefined) return
  const { version } = await runtime.describeEngine()
  const types = typesAt(version)
  if (types.includes(type)) return
  throw new WorkflowToolError(
    "INVALID_SELECTION",
    `incidentType "${type}" is no incident type on engine "${engine.engineId}", a cluster of ` +
      `${version}: it takes a word of that version: ${types.join(", ")}.`,
  )
}
