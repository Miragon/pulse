import type { Count } from "@miragon/pulse-ui"
import type { ListTenant, ProcessInstanceRow, VariableConditionData } from "../../view-models.js"
import type { HandOff, ViewContext } from "../lib/hand-off.js"

export type InstanceChip = "all" | "incidents" | "suspended"

/**
 * The feed's echo of the page on screen, never the request: while a newer query is in flight
 * or failed, the new filters next to the old count would be a pair nobody fetched.
 */
export interface InstancesListFilters {
  active?: boolean
  suspended?: boolean
  withIncidents?: boolean
  /** Quoted, never inlined. */
  businessKeyLike?: string
  /** Quoted, never inlined. */
  search?: string
  /** The exact business key (#980). Quoted, never inlined. */
  businessKey?: string
  /** The variable conditions, all of which hold (#980). Quoted, never inlined. */
  variables?: readonly VariableConditionData[]
}

export function instancesFilterFacts(filters: InstancesListFilters) {
  return {
    active: filters.active,
    suspended: filters.suspended,
    withIncidents: filters.withIncidents,
    variableConditions: filters.variables?.length,
  }
}

/**
 * The list's text filters as the operator or a call typed them, each quoted, never inlined: the
 * business key fragment, the search, the exact business key and the variable conditions as JSON.
 */
export function instancesFilterTexts(filters: InstancesListFilters) {
  const { variables } = filters
  return [
    { label: "businessKeyLike", text: filters.businessKeyLike },
    { label: "search", text: filters.search },
    { label: "businessKey", text: filters.businessKey },
    {
      label: "variables",
      text:
        variables === undefined || variables.length === 0 ? undefined : JSON.stringify(variables),
    },
  ]
}

/**
 * The instances the list matches as the model's facts: the count, unread as null, and where a
 * Camunda 8 cluster stopped counting, the fact that it is a lower bound.
 */
export function matchingFacts(total: Count) {
  if (typeof total === "object" && total !== null) {
    return { matchingInstances: total.atLeast, matchingInstancesAtLeast: true }
  }
  return { matchingInstances: total ?? null }
}

/** The business key is the starter's text: quoted. */
export function rootCauseHandOff(
  row: ProcessInstanceRow,
  processDefinitionKey: string | null,
  engine: string | undefined,
): HandOff {
  return {
    intent: "askAi.instances.rootCause",
    ids: {
      engine,
      processInstanceId: row.id,
      processDefinitionKey: processDefinitionKey ?? row.processDefinitionKey,
    },
    facts: { version: row.version },
    untrusted: [{ label: "businessKey", text: row.businessKey }],
  }
}

const PREVIOUS_RESULT_NOTE =
  " The operator has changed the search or filter, but the new result has not loaded (still loading, or failed): the list still shows its PREVIOUS result, which the numbers and filters below describe."

/**
 * The process name, business-key filter and search are quoted, never inlined. The tenant the list
 * reads, where its answer names one, as the cockpit's context names a list's: `onlyTenant`, the
 * runs in none `withoutTenantId`, since an absent id names nothing.
 */
export function describeInstancesView({
  loadedCount,
  total,
  scopedKey,
  tenant,
  processName,
  engine,
  filters,
  previousResult,
}: {
  loadedCount: number
  total: Count
  scopedKey: string | null
  tenant?: ListTenant | undefined
  processName: string | null
  engine: string | undefined
  filters: InstancesListFilters
  previousResult: boolean
}): ViewContext {
  const view = scopedKey
    ? "The operator is viewing the running instances of one process definition."
    : "The operator is viewing the running instances across ALL process definitions."
  return {
    summary: previousResult ? view + PREVIOUS_RESULT_NOTE : view,
    ids: { engine, processDefinitionKey: scopedKey, onlyTenant: tenant ?? undefined },
    facts: {
      ...(tenant === null ? { withoutTenantId: true } : {}),
      loaded: loadedCount,
      ...matchingFacts(total),
      ...instancesFilterFacts(filters),
    },
    untrusted: [{ label: "processName", text: processName }, ...instancesFilterTexts(filters)],
  }
}
