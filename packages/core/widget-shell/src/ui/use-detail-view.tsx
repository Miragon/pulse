import type { ReactElement, ReactNode } from "react"
import { StatusStrip, useLocale, WidgetHeader } from "@miragon/pulse-ui"
import { RefreshCw } from "lucide-react"
import { describeError, isPermanentError, isSessionEnded } from "./describe-error.js"
import { kitLabels } from "./kit-labels.js"
import { useViewData } from "./tool-query.js"
import { viewRefreshState } from "./view-refresh-state.js"
import { ViewDataState } from "./view-data-state.js"
import { WidgetShell } from "./widget-shell.js"

/**
 * `notice` reports a failed REFETCH over shown data, which may be stale: a `StatusStrip` for the
 * view's header, docked under its bar, with Try again unless the failure is a refusal no retry
 * changes. It says what happened in the kit's words; the raw engine text waits under its Details.
 * A page's ended session gets none (`isSessionEnded`): the page's frame says it.
 * `loadError` lets a section on a composed page hide itself when the feed's tool is not on this
 * server. `guard` keeps the view's `title` in its bar while the view loads, fails or finds
 * nothing, so the page keeps its one heading (and the document its title) through every state.
 */
export function useDetailView<TData>(opts: {
  initialData: TData | null | undefined
  /** Stable cache-key (e.g. ["engine:instance-detail", engine, id]). */
  key: ReadonlyArray<unknown>
  tool: string
  args: Record<string, unknown>
  ready: boolean
  emptyText: string
  loadingText?: string
  skeleton?: ReactNode
  retryText?: string
  /** Title of the stale-data notice (default: the active locale's "Couldn't refresh this view"). */
  refreshErrorTitle?: string
  /** The view's title in the guard's bar, what is known before its data: none without it. */
  title?: string
  /**
   * A refusal of the view's own that no retry changes (`ViewDataOptions.isRefusal`): never
   * retried, and its notice offers no Try again; the view renders its own state for it where the
   * guard would stand.
   */
  isRefusal?: (error: unknown) => boolean
}): {
  data: TData | null
  guard: ReactElement | null
  notice: ReactElement | null
  refreshError: Error | null
  loadError: unknown
} {
  const locale = useLocale()
  const { initialData, key, tool, args, ready, emptyText, loadingText, skeleton, retryText } = opts
  const { isRefusal } = opts
  // The handed-in result SEEDS the feed: a write's invalidation or a Retry re-reads the view.
  const options = isRefusal === undefined ? {} : { isRefusal }
  const view = useViewData<TData>(initialData, key, tool, args, ready, options)
  const { data, loading, error, refetch } = view
  const retry = () => void refetch()
  const { refreshError } = viewRefreshState(view)
  const guard = data ? null : (
    <WidgetShell header={opts.title && <WidgetHeader title={opts.title} />}>
      <ViewDataState
        loading={loading}
        error={error}
        loadingText={loadingText}
        skeleton={skeleton}
        emptyText={emptyText}
        onRetry={retry}
        retryLabel={retryText}
      />
    </WidgetShell>
  )
  // A page's ended session is its frame's to say, once: the view keeps what it showed, silently.
  const notice =
    refreshError && !isSessionEnded(refreshError)
      ? refreshNotice(refreshError, locale, { ...opts, retry })
      : null
  return { data, guard, notice, refreshError, loadError: data ? null : (error ?? null) }
}

/**
 * The strip of a failed refetch over shown data in the kit's words, with Try again unless the
 * failure is a refusal no retry changes (`isPermanentError`, or the view's own `isRefusal`).
 */
function refreshNotice(
  refreshError: Error,
  locale: string,
  opts: {
    retry: () => void
    retryText?: string
    refreshErrorTitle?: string
    isRefusal?: (error: unknown) => boolean
  },
): ReactElement {
  const defaults = kitLabels(locale)
  const described = describeError(refreshError, locale)
  const refused = isPermanentError(refreshError) || opts.isRefusal?.(refreshError) === true
  return (
    <StatusStrip
      tone="warning"
      title={opts.refreshErrorTitle ?? defaults.refreshFailed}
      detail={`${described.title}. ${defaults.refreshStale}`}
      details={described.details ?? undefined}
      actions={
        refused
          ? []
          : [{ label: opts.retryText ?? defaults.retry, icon: RefreshCw, onClick: opts.retry }]
      }
    />
  )
}
