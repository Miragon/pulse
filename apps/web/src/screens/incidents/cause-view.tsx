import { useState } from "react"
import {
  CauseIncidents,
  type CauseIncidentRow,
  type CauseIncidentsProps,
  type InboxSlots,
} from "@miragon/pulse-blocks"
import type { CauseCountData, CauseListData, CauseListsData } from "@miragon/pulse-screens"
import { Button, Icon } from "@miragon/pulse-ui"
import {
  isPermanentError,
  isSessionEnded,
  useToolQueries,
} from "@miragon/pulse-widget-shell/widgets"
import { RefreshCw } from "lucide-react"
import { useT } from "../../messages/index.js"
import type { IncidentsFilter } from "../../router/incidents-address.js"
import { READ_AGAIN_AFTER_MS } from "../read-on-return.js"
import { CAUSES_FEED, CAUSES_KEY, causeArgsOf } from "./incident-reads.js"

/** A cause's later page asked of an engine: the cursor its page before named. */
interface Asked {
  readonly engine: string
  readonly after: string
}

/** One engine's pages of a cause's incidents read so far, its first page first. */
type Pages = readonly CauseListData[]

/** Each engine's pages: its first page, then each later one that answered, in their order. */
function pagesOf(
  firsts: readonly CauseListData[],
  asked: readonly Asked[],
  later: readonly (CauseListData | undefined)[],
): Map<string, Pages> {
  const pages = new Map<string, CauseListData[]>(firsts.map((first) => [first.engine, [first]]))
  asked.forEach(({ engine }, index) => {
    const page = later[index]
    if (page !== undefined) pages.get(engine)?.push(page)
  })
  return pages
}

/** The cursor of an engine's next page, none where its last page read is its last. */
const nextOf = (pages: Pages): string | null => pages.at(-1)?.cause?.next ?? null

/**
 * The cause's incidents read so far, newest first across the engines, each once (a refreshed first
 * page may hold a row a later page held).
 */
function rowsOf(pages: ReadonlyMap<string, Pages>): CauseIncidentRow[] {
  const rows = new Map<string, CauseIncidentRow>()
  for (const [engine, read] of pages) {
    for (const incident of read.flatMap((page) => page.cause?.rows ?? [])) {
      rows.set(JSON.stringify([engine, incident.id]), { engine, incident })
    }
  }
  return [...rows.values()].sort(
    (left, right) => Date.parse(right.incident.createdAt) - Date.parse(left.incident.createdAt),
  )
}

/**
 * A further page that failed: said beside Load more, with Try again unless no retry changes it; a
 * page's ended session the frame's notice says, once, so the rows and Load more stay without it.
 */
function MoreFailed({
  error,
  onRetry,
}: {
  readonly error: Error | null
  readonly onRetry: () => void
}) {
  const t = useT()
  if (error === null || isSessionEnded(error)) return null
  return (
    <span className="text-muted-foreground inline-flex items-center gap-2" role="alert">
      {t("screen.incidents.more.failed")}
      {!isPermanentError(error) && (
        <Button type="button" variant="ghost" size="sm" onClick={onRetry}>
          <Icon icon={RefreshCw} />
          {t("action.tryAgain")}
        </Button>
      )}
    </span>
  )
}

/**
 * A cause's incidents read so far on every engine and its Load more: each engine's first page,
 * then each later page asked in its lane, newest first across the engines; Load more asks each
 * engine that has one for its next page, a further page that failed said beside it with its Try
 * again, nothing while no engine has one and none is read.
 */
function useCausePages(filter: IncidentsFilter, firsts: readonly CauseListData[]) {
  const [asked, setAsked] = useState<readonly Asked[]>([])
  const later = useToolQueries<CauseListData>(
    asked.map(({ engine, after }) => ({
      key: CAUSES_KEY,
      tool: CAUSES_FEED,
      args: causeArgsOf(engine, filter, after),
    })),
    { staleTime: READ_AGAIN_AFTER_MS },
  )
  const pages = pagesOf(
    firsts,
    asked,
    later.map(({ data }) => data),
  )
  const next = [...pages].flatMap(([engine, read]) => {
    const after = nextOf(read)
    const sent = asked.some((page) => page.engine === engine && page.after === after)
    return after === null || sent ? [] : [{ engine, after }]
  })
  const failed = later.find(({ error }) => error !== null)
  const busy = later.some(({ isFetching }) => isFetching)
  const more: CauseIncidentsProps["more"] =
    next.length > 0 || busy || failed !== undefined
      ? {
          busy,
          onMore: () => {
            if (failed !== undefined) void failed.refetch()
            setAsked((before) => [...before, ...next])
          },
          beside: (retry) => <MoreFailed error={failed?.error ?? null} onRetry={retry} />,
        }
      : undefined
  return { rows: rowsOf(pages), more }
}

/**
 * A cause's incidents (2.4, the screen's cause mode): `CauseIncidents` over the engines' first pages
 * at the cause merged (`causes`), each engine's count at the cause's element of its type, and the
 * cause's incidents of every engine newest first, 50 a page per engine with Load more, which reads
 * the next page of each engine that has one, in its lane; a further page that failed is said beside
 * Load more with its Try again. An engine still reading is named, and counted among the engines in
 * view until it answers. Mounted anew for each cause, so its pages start over.
 */
export function CauseView({
  filter,
  firsts,
  causes,
  reading,
  elementName,
  slots,
}: {
  readonly filter: IncidentsFilter
  /** Each engine's first page at the cause that answered. */
  readonly firsts: readonly CauseListData[]
  readonly causes: CauseListsData
  /** The engines whose first page at the cause is still out. */
  readonly reading: readonly string[]
  readonly elementName: string | undefined
  readonly slots: InboxSlots
}) {
  const { rows, more } = useCausePages(filter, firsts)
  const atElement = new Map<string, CauseCountData | null>(
    firsts.map((first) => [first.engine, first.cause?.atElement ?? null]),
  )
  return (
    <CauseIncidents
      causes={causes}
      atElement={atElement}
      rows={rows}
      reading={reading}
      elementName={elementName}
      more={more}
      slots={slots}
    />
  )
}
