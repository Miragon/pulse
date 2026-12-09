import type { CauseFilterData } from "@miragon/pulse-screens"
import { PAGES } from "../pages.js"
import { withQuery } from "./paths.js"

/**
 * The incident screen's filter (#671, D10's point 11): a process by its key in a tenant (every
 * tenant of the key without one), an element, an incident type in the engine's own word, a
 * message's signature, a time the incidents were raised before ("Show older") and a search, which
 * narrows the causes and the rows, never a count. Element, type and signature together name a
 * cause, which the screen shows with its incidents.
 */
export type IncidentsFilter = Omit<CauseFilterData, "tenantId"> & { readonly tenantId?: string }

/**
 * The view of the incident screen's place across engines: the page's own, which no view of the
 * cockpit has, reports or claims (the cockpit's incidents without an engine are its own place).
 */
export const ALL_INCIDENTS_VIEW = "all-incidents"

/**
 * The place of the incident screen across engines, every engine's: the navigation's entry
 * Incidents under Start is current there, whatever the filter, and there alone.
 */
export const ALL_INCIDENTS_PLACE = { view: ALL_INCIDENTS_VIEW } as const

type Field = Exclude<keyof IncidentsFilter, "tenantId">

/**
 * The query parameters of the screen's address and the filter's field each carries, in the
 * address's order: the words the process screen and the jobs use for a process and an element,
 * today's cause address's for a type and a signature, the engine screen's search.
 */
const PARAMS: readonly (readonly [string, Field])[] = [
  ["process", "bpmnProcessId"],
  ["element", "elementId"],
  ["type", "type"],
  ["signature", "signature"],
  ["before", "before"],
  ["q", "search"],
]

/** The tenant's parameter: only beside a process, whose tenant it names. */
const TENANT = "tenant"

/**
 * The most characters the screen's search has, trimmed: the cause list's feed takes no longer one
 * (`engine_screen_causes_data`'s `q`, which `test/search-limits.test.ts` holds this to).
 */
export const INCIDENTS_SEARCH_MOST = 256

/**
 * A time in the forms the page writes (the oldest incident read, "Show older"): a date, or a date
 * and time with its seconds and `Z` or a `±HH:MM` offset, its clock at most 23:59:59 and its offset
 * at most 23:59. Its date is a day of the calendar too (`isTime`).
 */
const INSTANT =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/

/**
 * Whether the cause list's feed takes `value` as `incidentTimestampBefore`: the feed's rule
 * (c7-core's `isEngineDateInput`, which the page does not import) over the page's forms, a day as
 * `Date.UTC` reads it, which rolls 2026-02-30 over to March. `test/search-limits.test.ts` holds the
 * two rules to each other; the feed also takes forms the page never writes, which it drops.
 */
function isTime(value: string): boolean {
  const [, year, month, day] = INSTANT.exec(value) ?? []
  if (day === undefined) return false
  const probe = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)))
  return probe.getUTCMonth() === Number(month) - 1 && probe.getUTCDate() === Number(day)
}

/** Whether the feed takes `value` for `field`: a search no longer than its most, a real time. */
function takes(field: Field, value: string): boolean {
  if (field === "search") return value.length <= INCIDENTS_SEARCH_MOST
  return field !== "before" || isTime(value)
}

/**
 * A parameter's value as the filter holds it: none for an empty one, a search trimmed, and none
 * for a value the feed would refuse (a longer search, a time that is none, such as a day the
 * calendar does not have or an hour 24), so a hand-made address reads every engine instead of
 * having each refuse it.
 */
function valueOf(field: Field, given: string | null): string | undefined {
  const value = field === "search" ? given?.trim() : (given ?? undefined)
  return value === undefined || value === "" || !takes(field, value) ? undefined : value
}

/**
 * The filter the address's query names: each parameter it knows that holds a value the feed
 * takes, the search trimmed, a tenant beside a process alone; any other parameter is left out, so
 * the canonical address drops it.
 */
export function incidentsFilterOf(search: string): IncidentsFilter {
  const query = new URLSearchParams(search)
  const filter: Partial<Record<Field | "tenantId", string>> = {}
  for (const [name, field] of PARAMS) {
    const value = valueOf(field, query.get(name))
    if (value !== undefined) filter[field] = value
  }
  const tenant = query.get(TENANT)
  if (filter.bpmnProcessId !== undefined && tenant !== null && tenant !== "") {
    filter.tenantId = tenant
  }
  return filter
}

/**
 * The incident screen's address across engines for `filter`: `/app/incidents` with the filter in
 * the query, the defaults (no filter) left out, a process's tenant after its key; read back by
 * `incidentsFilterOf`.
 */
export function incidentsUrlOf(filter: IncidentsFilter): string {
  const query = new URLSearchParams()
  for (const [name, field] of PARAMS) {
    const value = valueOf(field, filter[field] ?? null)
    if (value === undefined) continue
    query.set(name, value)
    if (field === "bpmnProcessId" && filter.tenantId !== undefined) {
      query.set(TENANT, filter.tenantId)
    }
  }
  return withQuery(PAGES.allIncidents, query)
}
