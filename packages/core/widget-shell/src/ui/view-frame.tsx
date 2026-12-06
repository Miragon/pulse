import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import { ErrorState, Skeleton, useLocale, formatTime } from "@miragon/pulse-ui"
import { modelContextText } from "./ask-ai-prompt.js"
import { DisplayModeToggle, useDisplayModeControl } from "./display-mode-toggle.js"
import { kitLabels, type KitLabels } from "./kit-labels.js"
import { useShellHost } from "./shell-host.js"
import { viewCallContext, type ViewCall, type ViewPhase } from "./view-call.js"
import { FailureState } from "./view-data-state.js"
import { ViewErrorBoundary } from "./view-error-boundary.js"
import { HostModelContext, useErrorWords } from "./view-host.js"
import type { ViewComponent } from "./views.js"

/** After this long, the waiting line adds what to do. */
export const SLOW_HINT_MS = 8_000

/**
 * Where the frame says what to do, a chat's words ask in the chat, whether its host posts a
 * hand-off or copies it (a host without `message`); a page, whose host brings words of its own
 * (`pageHints`), sits in no chat, so its words say to reload the page.
 */
function frameLabels(labels: KitLabels, page: boolean): KitLabels {
  if (!page) return labels
  return { ...labels, slowHint: labels.pageSlowHint, viewMissing: labels.pageViewMissing }
}

/**
 * The view's lifecycle around ONE view component: waiting, error (the kit's words, the raw text
 * under Details, Try again where the call can run anew), cancelled, a call it cannot make, a
 * missing view, then the view itself under a toolbar that
 * carries the "Reloaded at" stamp and the fullscreen switch. No title: views carry their heading,
 * and an error or a missing view in its place is the document's one heading (`h1`). Every phase is
 * the document's one main landmark, so a view renders none of its own. Host-agnostic, so it renders
 * under `TestViewHost` too, its words for a chat or for a page. Fullscreen the view fills the
 * viewport, unless `fill` is false: a page's frame lays it out then.
 */
export function ViewFrame({
  call,
  view,
  fill = true,
}: {
  call: ViewCall
  view: ViewComponent | undefined
  fill?: boolean
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  const labels = frameLabels(kitLabels(useLocale()), useErrorWords().pageHints !== undefined)
  const { phase } = call
  // The frame stays the focus target, so a retry never drops focus to the document.
  const retry = useCallback(() => {
    frameRef.current?.focus()
    call.retry?.()
  }, [call])
  const retryable = call.retry !== undefined
  const spec = view ? viewCallContext(phase, retryable) : null
  return (
    <div ref={frameRef} tabIndex={-1} data-slot="view-frame" className="outline-none">
      {spec && <HostModelContext content={modelContextText(spec)} />}
      <FrameBody
        call={call}
        view={view}
        labels={labels}
        onRetry={retryable ? retry : undefined}
        fill={fill}
      />
    </div>
  )
}

/** Every phase before the view sits on the gutter, as the view's own content does. */
function OnGutter({ children }: { children: ReactNode }) {
  return <main className="p-gutter">{children}</main>
}

/**
 * What the frame says in place of the view: a cancel, a call it cannot make, a failure. A failure
 * without a retry (its call's arguments unknown) keeps its words and Details, and says why no Try
 * again follows and that the way out is the chat.
 */
function FrameNote({
  phase,
  labels,
  onRetry,
}: {
  phase: Exclude<ViewPhase, { phase: "waiting" | "ready" }>
  labels: KitLabels
  onRetry: (() => void) | undefined
}) {
  switch (phase.phase) {
    case "cancelled":
      return (
        <p role="status" className="text-muted-foreground text-small">
          {labels.cancelled}
        </p>
      )
    // Nothing to retry with: no Try again, the way out is the chat.
    case "noArguments":
      return (
        <ErrorState
          title={labels.viewErrorTitle}
          titleAs="h1"
          description={labels.viewArgumentsMissing}
        />
      )
    case "error":
      return (
        <div className="flex flex-col gap-3">
          <FailureState
            error={phase.error}
            onRetry={onRetry}
            title={labels.viewErrorTitle}
            titleAs="h1"
          />
          {!onRetry && (
            <p className="text-muted-foreground text-small">{labels.viewArgumentsMissing}</p>
          )}
        </div>
      )
  }
}

function FrameBody({
  call: { phase },
  view: View,
  labels,
  onRetry,
  fill,
}: {
  call: ViewCall
  view: ViewComponent | undefined
  labels: KitLabels
  onRetry: (() => void) | undefined
  fill: boolean
}) {
  if (!View) {
    return (
      <OnGutter>
        <ErrorState title={labels.viewMissing} titleAs="h1" />
      </OnGutter>
    )
  }
  if (phase.phase === "waiting") return <ViewWaiting labels={labels} />
  if (phase.phase === "ready") {
    return (
      <ViewMain reloadedAt={phase.reloadedAt} labels={labels} fill={fill}>
        <ViewErrorBoundary>
          <View data={phase.data as never} />
        </ViewErrorBoundary>
      </ViewMain>
    )
  }
  return (
    <OnGutter>
      <FrameNote phase={phase} labels={labels} onRetry={onRetry} />
    </OnGutter>
  )
}

/** No aria-busy above the live region: assistive technology may hold back the slow hint. */
function ViewWaiting({ labels }: { labels: KitLabels }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), SLOW_HINT_MS)
    return () => clearTimeout(id)
  }, [])
  return (
    <main className="gap-section p-gutter flex flex-col">
      <Skeleton aria-hidden="true" className="h-control w-48" />
      <Skeleton aria-hidden="true" className="h-32 w-full" />
      <div role="status" className="text-muted-foreground text-small flex flex-col gap-1">
        <p>{labels.loadingView}</p>
        {slow && <p data-slot="slow-hint">{labels.slowHint}</p>}
      </div>
    </main>
  )
}

/**
 * Fullscreen, the view owns the viewport and scrolls itself, unless a page's frame lays it out
 * (`fill` false: it takes its content's height under the frame's bar); inline the host sizes the
 * frame from its height. Safe-area insets pad it on mobile hosts.
 */
function ViewMain({
  reloadedAt,
  labels,
  fill,
  children,
}: {
  reloadedAt: number | null
  labels: KitLabels
  fill: boolean
  children: ReactNode
}) {
  const { safeArea } = useShellHost()
  const { displayMode, canFullscreen } = useDisplayModeControl()
  const style: CSSProperties = {
    ...(fill && displayMode === "fullscreen" ? { minHeight: "100vh", overflowY: "auto" } : null),
    paddingTop: safeArea?.top,
    paddingRight: safeArea?.right,
    paddingBottom: safeArea?.bottom,
    paddingLeft: safeArea?.left,
  }
  return (
    <main style={style}>
      {(reloadedAt !== null || canFullscreen) && (
        <div
          data-slot="view-toolbar"
          className="min-h-bar px-gutter flex items-center gap-2 py-1.5"
        >
          {reloadedAt !== null && (
            <p
              data-slot="view-reloaded-at"
              className="text-muted-foreground text-small min-w-0 truncate"
            >
              {labels.reloadedAt(
                formatTime(new Date(reloadedAt).toISOString(), { seconds: false }),
              )}
            </p>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-1">
            <DisplayModeToggle />
          </div>
        </div>
      )}
      {children}
    </main>
  )
}
