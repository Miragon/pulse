/**
 * What an engine's dialect can hold of what a model's call types, checked before anything is read,
 * each by its dialect core's own rule, so a call a retry cannot mend is refused instead of read: a
 * version's id and a page's cursor of the instance search, of the incident search and of the job
 * search. On Camunda 8 a version's id is a key (c8-core's `Keys`), the version's numeric
 * processDefinitionKey, never the BPMN process id, which Camunda 8's own API calls
 * processDefinitionId and which its reads take for no version, so a list by it would count exact
 * zeros; a cursor of any search is one a search handed out (`PageCursors`), where its reads start
 * any other at the first page. On Camunda 7 a version's id is an engine id (`isEngineId`), a cursor
 * of the instance search an offset (`isOffsetCursor`), whose search fails any other only once it
 * asks for its window, one of the incident search an offset with its place within incidents raised
 * at once (`isIncidentCursor`), and one of the job search a row's place in its order without ties
 * (`isJobCursor`). Camunda 7 gives a version whose `key:version:id` would pass 64 characters its
 * generated id alone, so a process key there can't be told from a version's id without a read, and
 * lists nothing. An instance's id is a key on Camunda 8 too, so an id Camunda 7 gives an instance
 * (a UUID, say) is refused on a cluster before anything is read (`engine_inspect_process_instance`,
 * #841 M1, and `engine_get_process_instance_variables`, M3); on Camunda 7 it is an engine id
 * (`isEngineId`). So is an incident's, so a Camunda 7 incident's id is refused on a cluster alike
 * (`engine_format_incident_issue`, #841 M4): one rule, `refuseForeignId`.
 */

import {
  isEngineId,
  isIncidentCursor,
  isJobCursor,
  isOffsetCursor,
} from "@miragon/pulse-c7-core/runtime"
import { Keys, PageCursors } from "@miragon/pulse-c8-core"
import { PageCursor } from "@miragon/pulse-engine-core"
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
  /** True for a cursor the dialect's incident search hands out. */
  readonly incidentCursor: (value: string) => boolean
  /** True for an id the dialect gives an instance. */
  readonly instanceId: (value: string) => boolean
  /** An instance's id in the dialect, for a refusal to say what the call takes. */
  readonly instanceIdIs: string
  /** True for an id the dialect gives an incident. */
  readonly incidentId: (value: string) => boolean
  /** An incident's id in the dialect, for a refusal to say what the call takes. */
  readonly incidentIdIs: string
  /** True for a cursor the dialect's job search hands out. */
  readonly jobCursor: (value: string) => boolean
}

const clusterCursor = (value: string): boolean => PageCursors.holds(PageCursor(value))

const DIALECT_ARGUMENTS: Readonly<Record<EngineDialect, DialectArguments>> = {
  c7: {
    versionId: (value) => isEngineId(value),
    versionIdIs: "the engine's id of a version (order:3:1f2…)",
    cursor: (value) => isOffsetCursor(value),
    incidentCursor: (value) => isIncidentCursor(value),
    instanceId: (value) => isEngineId(value),
    instanceIdIs: "the engine's id of an instance",
    incidentId: (value) => isEngineId(value),
    incidentIdIs: "the engine's id of an incident",
    jobCursor: (value) => isJobCursor(value),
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
  },
}

/** The rules of the dialect `engine` speaks. */
export function dialectArgumentsOf(engine: RuntimeEngine): DialectArguments {
  return DIALECT_ARGUMENTS["client" in engine ? "c7" : engine.dialect]
}

/** An id a call types: its parameter, the dialect's rule for it and what a refusal says it takes. */
interface ForeignIdRule {
  readonly parameter: string
  readonly holds: (dialect: DialectArguments, value: string) => boolean
  readonly takes: (dialect: DialectArguments) => string
}

/** The rule of each id a call types, by what it names. */
const FOREIGN_IDS = {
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
} satisfies Record<string, ForeignIdRule>

/**
 * Refuses `id` where `engine`'s dialect gives no `kind` such an id, before anything is read: the
 * refusal says what the call takes (INVALID_SELECTION), then `more` where the call says where its
 * ids are listed. No id, or one the dialect gives, passes.
 */
export function refuseForeignId(
  engine: RuntimeEngine,
  kind: keyof typeof FOREIGN_IDS,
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
