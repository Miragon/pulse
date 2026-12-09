import { useMemo } from "react"
import type { CauseListData } from "@miragon/pulse-screens"
import { useToolQueries } from "@miragon/pulse-widget-shell/widgets"
import { refusalOf, useEngineList } from "../../engine-list.js"
import type { IncidentsFilter } from "../../router/incidents-address.js"
import { READ_AGAIN_AFTER_MS } from "../read-on-return.js"

/**
 * The cause list's feed (the engine module's `SCREEN_FEEDS`, #671 S5): an engine's open root
 * incidents by process and cause, grouped from its newest, and a cause's incidents 50 a page, an
 * app-only read of the engine contract in every dialect, one engine per call, which the page's
 * forward admits (`test/page-reads.test.ts`).
 */
export const CAUSES_FEED = "engine_screen_causes_data"

/**
 * The cause list's cache key, beside each call's arguments: one read per engine and filter, a
 * cause's later page beside its cursor.
 */
export const CAUSES_KEY = ["web:causes"] as const

/**
 * The feed's arguments for `filter` on `engine`, in the names the feed takes them by, and the
 * cursor of a cause's later page (`after`); a field the filter leaves out is no argument.
 */
export function causeArgsOf(
  engine: string,
  filter: IncidentsFilter,
  after?: string,
): Readonly<Record<string, string>> {
  const args: Record<string, string | undefined> = {
    engine,
    process: filter.bpmnProcessId,
    tenantId: filter.tenantId,
    activityId: filter.elementId,
    incidentType: filter.type,
    messageSignature: filter.signature,
    incidentTimestampBefore: filter.before,
    q: filter.search,
    after,
  }
  return Object.fromEntries(
    Object.entries(args).filter((entry): entry is [string, string] => entry[1] !== undefined),
  )
}

/** One engine's cause list: what it answered, or why it could not, and its own Try again. */
export interface EngineCauses {
  readonly engine: string
  readonly list: CauseListData | undefined
  /** Why it could not, from its first failed attempt on, while the query client retries. */
  readonly error: Error | null
  /** Neither an answer nor a failure yet. */
  readonly pending: boolean
  readonly fetching: boolean
  /** Reads this engine again, its lane alone; none for a refused profile, read nothing of. */
  readonly retry?: () => void
}

/** What the incident screen's read of an engine holds: TanStack's query result. */
interface CausesQuery {
  readonly data: CauseListData | undefined
  readonly error: Error | null
  readonly failureReason: Error | null
  readonly isPending: boolean
  readonly isFetching: boolean
  readonly refetch: () => Promise<unknown>
}

/**
 * One engine's cause list from its read: its failure from its first failed attempt on, as the
 * query client retries quietly behind it, so an engine that is down says so at once, as on the
 * start page; an answer of a later attempt replaces the failure.
 */
function causesOf(engine: string, query: CausesQuery): EngineCauses {
  const error = query.error ?? query.failureReason
  return {
    engine,
    list: query.data,
    error,
    pending: query.isPending && error === null,
    fetching: query.isFetching,
    retry: () => {
      void query.refetch()
    },
  }
}

/**
 * The incident screen's reads: the frame's one read of the engine list, then each engine's cause
 * list by `filter` (every dialect's), each its own call made at once beside the others, one at a
 * time per engine (the page's `engineLanes`), so each engine's failure is its own and never holds
 * back the others; a refused profile is read nothing of, its refusal the list's reason in the
 * server's words (after the engines).
 */
export function useIncidentReads(filter: IncidentsFilter) {
  const list = useEngineList()
  const engines = useMemo(() => (list.data?.engines ?? []).map(({ id }) => id), [list.data])
  const queries = useToolQueries<CauseListData>(
    engines.map((engine) => ({
      key: CAUSES_KEY,
      tool: CAUSES_FEED,
      args: causeArgsOf(engine, filter),
    })),
    { staleTime: READ_AGAIN_AFTER_MS },
  )
  const refused = (list.data?.refused ?? []).map(({ id, reason }): EngineCauses => ({
    engine: id,
    list: undefined,
    error: refusalOf(id, reason),
    pending: false,
    fetching: false,
  }))
  const reads = [...engines.map((engine, index) => causesOf(engine, queries[index])), ...refused]
  const refetch = () => {
    void list.refetch()
    for (const query of queries) void query.refetch()
  }
  // The reads the reader's return reads again, each by its own last read (`useReadsOnReturn`).
  return { list, reads, refetch, returned: queries }
}
