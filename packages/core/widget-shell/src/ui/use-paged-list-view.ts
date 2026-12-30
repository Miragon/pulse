import { useMemo, useState } from "react"
import { useDebouncedValue } from "@miragon/pulse-ui"
import { type PagedViewOptions, type Paging, usePagedRows } from "./paged-view-core.js"
import { BY_OFFSET, type PagedViewData } from "./use-paged-view-data.js"

export interface PagedListView<TItem, TData> {
  paged: PagedViewData<TItem, TData>
  search: string
  setSearch: (next: string) => void
  debouncedSearch: string
  /** Stays the previous result's while `paged.stale`: no "no match" for a search that has not answered. */
  interacted: boolean
}

/** The cursor a page names for the page after it: null on the last, undefined where it names none. */
type SelectNext<TData> = (data: TData) => string | null | undefined

/**
 * Paging by the cursor a page names, else by offset, for a feed that pages the engines it reads
 * two ways (the cockpit's instance list: a Camunda 7 engine by offset, a Camunda 8 cluster by the
 * cursor of the page before): a page that names its `next` (null on the last) is followed by the
 * page `after` it, one that names none by the row after those shown. Page 0 asks from the first
 * row either way, which a feed paged by cursor takes as its first page.
 */
function byCursorWhereNamed<TData>(selectNext: SelectNext<TData>): Paging<TData> {
  return {
    page0: BY_OFFSET.page0,
    next: (page, rows) => {
      const after = selectNext(page)
      if (after === undefined) return BY_OFFSET.next(page, rows)
      return after === null ? null : { after }
    },
  }
}

/**
 * The paged rows of `opts` by offset, or with `selectNext` by the cursor a page names where it
 * names one; a list whose first page names a cursor counts no fewer than it shows, and one more
 * while a page follows, as `useCursorViewData` does, a list paged by offset its first page's total.
 */
function useListRows<TItem, TData>(
  opts: PagedViewOptions<TItem, TData>,
  selectNext: SelectNext<TData> | undefined,
): PagedViewData<TItem, TData> {
  const paging = useMemo<Paging<TData>>(
    () => (selectNext === undefined ? BY_OFFSET : byCursorWhereNamed(selectNext)),
    [selectNext],
  )
  const rows = usePagedRows<TItem, TData>(opts, paging)
  const first = rows.firstPage
  if (selectNext === undefined || first === null || selectNext(first) === undefined) return rows
  const proven = rows.items.length + (rows.hasMore ? 1 : 0)
  return { ...rows, total: Math.max(rows.total, proven) }
}

/**
 * Search box, 300 ms debounce and the server-side search arg; the search is a
 * feed param so it covers the whole result set, not the loaded page. Paged by
 * offset; with `selectNext`, by the cursor a page names where it names one,
 * the total then raised to what the list proves, as `useCursorViewData` does.
 */
export function usePagedListView<TItem, TData>(opts: {
  initialData: TData | null | undefined
  key: ReadonlyArray<unknown>
  tool: string
  args: object
  /** Omit for lists without a search box. */
  searchArg?: string
  /** Non-search filters that must also drop the handed-in unfiltered page 0. */
  filtersActive?: boolean
  pageSize: number
  ready: boolean
  selectItems: (data: TData) => TItem[]
  selectTotal: (data: TData) => number
  /**
   * The cursor of the page after `data` (the feed's `next`), null on the last; undefined where the
   * feed pages that answer by offset. Omit for a list paged by offset alone.
   */
  selectNext?: SelectNext<TData>
  /** A refusal of the list's own that no retry changes ({@link PagedViewOptions.isRefusal}). */
  isRefusal?: (error: unknown) => boolean
}): PagedListView<TItem, TData> {
  const {
    initialData,
    key,
    tool,
    args,
    searchArg,
    filtersActive = false,
    pageSize,
    ready,
    selectItems,
    selectTotal,
    selectNext,
    isRefusal,
  } = opts
  const [search, setSearch] = useState("")
  const debouncedSearch = useDebouncedValue(search.trim(), 300)

  const requested = debouncedSearch !== "" || filtersActive
  const effectiveArgs =
    searchArg && debouncedSearch !== "" ? { ...args, [searchArg]: debouncedSearch } : args

  const paged = useListRows<TItem, TData>(
    {
      // Standalone data is only the unfiltered first page.
      initialData: requested ? null : initialData,
      key,
      tool,
      args: effectiveArgs,
      pageSize,
      ready,
      selectItems,
      selectTotal,
      isRefusal,
    },
    selectNext,
  )

  // The rows on screen answer the last SETTLED request.
  const [shownRequested, setShownRequested] = useState(requested)
  if (!paged.stale && shownRequested !== requested) setShownRequested(requested)
  const interacted = paged.stale ? shownRequested : requested

  return { paged, search, setSearch, debouncedSearch, interacted }
}
