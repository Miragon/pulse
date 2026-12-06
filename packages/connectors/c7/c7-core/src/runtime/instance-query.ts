/**
 * The engine contract's instance filter (`InstanceFilter` of @miragon/pulse-engine-core) as the
 * engine reads it: the history's instance query, whose `variables` take a condition's value as the
 * engine reads it (every integer beyond 2^53 in it digit for digit, a date in the engine's format,
 * `*` of a pattern as the engine's wildcard) and whose bounds of a start or end window it holds
 * inclusive (`time-windows.ts`), and the scope of the runtime's "with incident"
 * (`with-incident.ts`), which knows no window. A tenant (`tenantId`) is the runs of one tenant as
 * both read them (`tenantIdIn`, `withoutTenantId` for those of none, `filters.ts`), a filter
 * without one sends neither. An element (`activeElementId`) is asked for with its multi-instance
 * body (`activityIdsOf`), whose token the element's counts hold. Pure.
 */

import type {
  InstanceFilter,
  VariableComparison,
  VariableCondition,
} from "@miragon/pulse-engine-core"
import { toEngineDate } from "../dates.js"
import { tenantBody } from "../filters.js"
import { activityIdsOf } from "../multi-instance-body.js"
import { compact } from "../util.js"
import type { IncidentScope } from "../with-incident.js"
import type { HistoricInstanceQuery, VariableQueryCondition } from "./historic-instances.js"
import { parseExact } from "../raw-json.js"
import { engineWindowOf, hasTimeWindow } from "./time-windows.js"

const OPERATORS: Readonly<Record<VariableComparison, VariableQueryCondition["operator"]>> = {
  equals: "eq",
  notEquals: "neq",
  greaterThan: "gt",
  lessThan: "lt",
}

/** The characters the engine's `like` reads as wildcards or as their escape. */
const SQL_WILDCARDS = /[\\%_]/g

/** A pattern with `*` as the engine's `%`, the engine's own wildcards and escape escaped. */
function likeOf(pattern: string): string {
  return pattern
    .split("*")
    .map((part) => part.replace(SQL_WILDCARDS, "\\$&"))
    .join("%")
}

function conditionOf(condition: VariableCondition): VariableQueryCondition {
  if (condition.operator === "like") {
    return { name: condition.name, operator: "like", value: likeOf(condition.pattern) }
  }
  return {
    name: condition.name,
    operator: OPERATORS[condition.operator],
    value:
      "at" in condition ? toEngineDate(new Date(condition.at)) : parseExact(condition.valueJson),
  }
}

/** The history's query of the instances `filter` finds; "with incident" is not the history's. */
export function historicQueryOf(filter: InstanceFilter): HistoricInstanceQuery {
  const started = engineWindowOf(filter.startedAfter, filter.startedBefore, "inclusive")
  const ended = engineWindowOf(filter.endedAfter, filter.endedBefore, "inclusive")
  return compact({
    processDefinitionId: filter.definitionId,
    processDefinitionKey: filter.bpmnProcessId,
    processInstanceIds: filter.instanceIds,
    processInstanceBusinessKey: filter.businessKey,
    unfinished: filter.lifecycle === "running" ? (true as const) : undefined,
    finished: filter.lifecycle === "ended" ? (true as const) : undefined,
    activityIdIn:
      filter.activeElementId === undefined ? undefined : activityIdsOf(filter.activeElementId),
    variables: filter.variables?.map((condition) => conditionOf(condition)),
    startedAfter: started.after,
    startedBefore: started.before,
    finishedAfter: ended.after,
    finishedBefore: ended.before,
    ...(filter.tenantId === undefined ? {} : tenantBody(filter.tenantId)),
  })
}

/**
 * Where `filter` looks for instances with an open incident: its version, process, tenant and
 * business key.
 */
export function incidentScopeOf(filter: InstanceFilter): IncidentScope {
  return compact({
    processDefinitionId: filter.definitionId,
    processDefinitionKey: filter.bpmnProcessId,
    tenantId: filter.tenantId,
    businessKey: filter.businessKey,
  })
}

/**
 * Whether the runtime's count of instances with an open incident answers `filter` whole: running
 * instances in its scope, without given ids, an element, variable conditions or a time window,
 * none of which the runtime's count is asked by.
 */
export function runtimeKnowsWhole(filter: InstanceFilter): boolean {
  return (
    filter.lifecycle !== "ended" &&
    filter.instanceIds === undefined &&
    filter.activeElementId === undefined &&
    (filter.variables?.length ?? 0) === 0 &&
    !hasTimeWindow(filter)
  )
}
