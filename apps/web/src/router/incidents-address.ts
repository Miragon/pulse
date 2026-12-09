import type { CauseFilterData } from "@miragon/pulse-screens"
import { PAGES } from "../pages.js"
import type { PageScreen } from "./page-screen.js"
import { isSegment, withQuery } from "./paths.js"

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
 * The incident screen's address for `filter`: across engines `/app/incidents`, narrowed to
 * `engine` that engine's incidents (`/app/engines/<engine>/incidents`, #671 S7b), the filter in the
 * query, the defaults (no filter) left out, a process's tenant after its key; read back by
 * `incidentsFilterOf`.
 */
export function incidentsUrlOf(filter: IncidentsFilter, engine?: string): string {
  const query = new URLSearchParams()
  for (const [name, field] of PARAMS) {
    const value = valueOf(field, filter[field] ?? null)
    if (value === undefined) continue
    query.set(name, value)
    if (field === "bpmnProcessId" && filter.tenantId !== undefined) {
      query.set(TENANT, filter.tenantId)
    }
  }
  const path =
    engine === undefined
      ? PAGES.allIncidents
      : PAGES.incidents.replace(":engine", encodeURIComponent(engine))
  return withQuery(path, query)
}

/**
 * The old address of a cause's incidents (`/app/engines/<engine>/incidents/cause`, the cockpit's
 * cause view until #671 S7b) by the screen's parameters: its `activity` the element, its type and
 * its message's signature as they were (2.12). Read until one minor version after the release that
 * ships the screen in its place (S10).
 */
const OLD_CAUSE: readonly (readonly [string, string])[] = [
  ["activity", "element"],
  ["type", "type"],
  ["signature", "signature"],
]

/**
 * The filter the old cause address's query names: its element, type and signature, the cause the
 * screen shows (without a signature the element and type, which may hold several causes); any
 * other parameter is left out, as the screen's own address drops one.
 */
export function oldCauseFilterOf(search: string): IncidentsFilter {
  const old = new URLSearchParams(search)
  const query = new URLSearchParams(
    OLD_CAUSE.flatMap(([from, to]) => {
      const value = old.get(from)
      return value === null ? [] : [[to, value]]
    }),
  )
  return incidentsFilterOf(`?${query.toString()}`)
}

/** A place of the cockpit, as routes.ts's `Place` names it. */
type Place = Readonly<Record<string, unknown>>

/** The cockpit's views the incident screen shows (2.12). */
type ClaimedView = "incidents" | "cluster-detail"

/**
 * The filter's field each argument of those views carries: an engine's incidents (`incidents`,
 * which an old address of the cockpit's query narrowed by a process and a type) and a cause
 * (`cluster-detail`: an element, a type and a message's signature).
 */
const PLACE_FIELDS: Readonly<Record<ClaimedView, ReadonlyMap<string, Field>>> = {
  incidents: new Map<string, Field>([
    ["processDefinitionKey", "bpmnProcessId"],
    ["incidentType", "type"],
  ]),
  "cluster-detail": new Map<string, Field>([
    ["activityId", "elementId"],
    ["incidentType", "type"],
    ["messageSignature", "signature"],
  ]),
}

/** Whether `view` is one of the cockpit's views the incident screen shows. */
const isClaimedView = (view: unknown): view is ClaimedView =>
  view === "incidents" || view === "cluster-detail"

/** The word of each field in the screen's address (`PARAMS`). */
const NAMES = Object.fromEntries(PARAMS.map(([name, field]) => [field, name])) as Readonly<
  Record<Field, string>
>

/**
 * How an argument of a place rides in its address's query (routes.ts's `QueryParam`): its name
 * there and its value both ways, null where the address leaves it out, undefined for a value the
 * address does not carry.
 */
export interface IncidentsParam {
  readonly id: string
  readonly name: string
  readonly write: (value: unknown) => string | null | undefined
  readonly read: (text: string) => unknown
}

/**
 * The query of the incident screen's address for the cockpit's `view` (routes.ts's addresses of an
 * engine's incidents and of a cause, #671 S7b): each argument in the screen's word for its field,
 * its text, an empty one left out as the screen reads it (`engineIncidentsOf`), so a place the page
 * claims has the screen's canonical address; a value that is no text the address does not carry,
 * which keeps the cockpit's query.
 */
export function incidentsQueryOf(view: ClaimedView): readonly IncidentsParam[] {
  return [...PLACE_FIELDS[view]].map(([id, field]) => ({
    id,
    name: NAMES[field],
    write: (value) => (typeof value !== "string" ? undefined : value === "" ? null : value),
    read: (text) => (text === "" ? undefined : text),
  }))
}

/** An engine's incidents the incident screen shows: the engine and what it is narrowed to. */
export interface EngineIncidents {
  readonly engine: string
  readonly filter: IncidentsFilter
}

/**
 * The filter a place's arguments name, each the text of a field its view carries, an empty one
 * none (as the cockpit reads an empty message's signature, and the screen's address an empty
 * parameter); none where one is another argument or no text.
 */
function filterOfIds(ids: Place, fields: ReadonlyMap<string, Field>): IncidentsFilter | undefined {
  const filter: Partial<Record<Field, string>> = {}
  for (const [id, value] of Object.entries(ids)) {
    const field = fields.get(id)
    if (field === undefined || typeof value !== "string") return undefined
    if (value !== "") filter[field] = value
  }
  return filter
}

/**
 * The incident screen narrowed to an engine at a place of the cockpit's that it replaces on the page
 * (#671 S7b, 2.12): the engine's incidents (`{ view: "incidents", engine }`, an old address's
 * process and type too) and a cause (`{ view: "cluster-detail", engine, activityId, incidentType,
 * messageSignature }`), which the page claims, so the cockpit embedded elsewhere (a board's tile,
 * its drill) renders nothing there. An argument that is empty or left out narrows nothing, as on
 * the old address of a cause (`oldCauseFilterOf`): a cause without its message's signature is its
 * element and type, which may hold several causes. None for another place, an engine that can be
 * no segment, an argument the screen does not carry or one that is no text, so the cockpit refuses
 * it and says why.
 */
export function engineIncidentsOf(place: Place): EngineIncidents | undefined {
  const { view, engine, ...ids } = place
  if (!isClaimedView(view) || !isSegment(engine)) return undefined
  const filter = filterOfIds(ids, PLACE_FIELDS[view])
  return filter === undefined ? undefined : { engine, filter }
}

/**
 * The incident screen at a place of the cockpit's it replaces on the page (`engineIncidentsOf`),
 * narrowed to the place's engine; none for any other place.
 */
export function engineIncidentsScreenOf(place: Place): PageScreen | undefined {
  const shown = engineIncidentsOf(place)
  return shown === undefined ? undefined : { kind: "incidents", ...shown }
}
