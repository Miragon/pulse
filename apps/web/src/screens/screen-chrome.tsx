import { Button, cn, Icon, StatusStrip, useLocale } from "@miragon/pulse-ui"
import {
  describeError,
  isPermanentError,
  isSessionEnded,
  OpenInCockpitLink,
  useErrorWords,
} from "@miragon/pulse-widget-shell/widgets"
import { Link2, RefreshCw } from "lucide-react"
import { useT } from "../messages/index.js"
import { clusterProblemOf, useClusterProblemWords } from "./cluster-problem.js"
import { usePageCopy } from "./page-copy.js"

/**
 * The bar's Refresh: reads the screen again. While it reads it keeps its focus and its place in the
 * tab order (`aria-disabled`), and a second click does nothing.
 */
export function RefreshButton({
  refreshing,
  onRefresh,
}: {
  refreshing: boolean
  onRefresh: () => void
}) {
  const t = useT()
  const label = t(refreshing ? "screen.refreshing" : "screen.refresh")
  return (
    <Button
      type="button"
      variant="toolbar"
      size="sm"
      aria-disabled={refreshing || undefined}
      title={label}
      onClick={refreshing ? undefined : onRefresh}
    >
      <Icon icon={RefreshCw} className={cn(refreshing && "motion-safe:animate-spin")} />
      {label}
    </Button>
  )
}

/**
 * The bar's Copy link: the screen's address with its state (its filter, version, tab or what it
 * searched), as the address bar shows it, which the router keeps canonical, on the clipboard with
 * a toast that says so or that the browser refused it. A link copied shows the same view again.
 */
export function CopyLinkButton() {
  const t = useT()
  const copy = usePageCopy()
  return (
    <Button
      type="button"
      variant="toolbar"
      size="sm"
      title={t("screen.copyLinkTitle")}
      onClick={() => {
        copy({ text: window.location.href, label: t("screen.link") })
      }}
    >
      <Icon icon={Link2} />
      {t("screen.copyLink")}
    </Button>
  )
}

/** A view in the engine's own web app: its address and its vendor's name. */
interface WebApp {
  readonly url: string
  readonly vendor: string
}

/**
 * A screen's actions in its bar, in the webview's order: the Refresh, Copy link and, where the
 * engine's profile or provider knows its address, the view in the engine's web app.
 */
export function ScreenActions({
  refreshing,
  onRefresh,
  webApp,
}: {
  refreshing: boolean
  onRefresh: () => void
  webApp: WebApp | null | undefined
}) {
  return (
    <>
      <RefreshButton refreshing={refreshing} onRefresh={onRefresh} />
      <CopyLinkButton />
      {webApp && <OpenInCockpitLink url={webApp.url} vendor={webApp.vendor} variant="toolbar" />}
    </>
  )
}

/**
 * A failed refresh over the numbers on screen: docked under the bar, in the kit's words, Try again
 * unless no retry changes it; a page's ended session the frame's notice says, once. A Camunda 8
 * cluster the screen cannot read as set up (`clusterProblemOf`) is said in the page's words with
 * its fix, as on a first load.
 */
export function RefreshNotice({
  error,
  onRetry,
  permanent = isPermanentError,
  engine,
}: {
  error: Error | null
  onRetry: () => void
  /** Whether no retry changes `error`: the kit's refusals, and a screen's own. */
  permanent?: (error: unknown) => boolean
  /** The screen's engine, which a Camunda 8 cluster's problem names (`clusterProblemOf`). */
  engine: string
}) {
  const t = useT()
  const locale = useLocale()
  const words = useErrorWords()
  const problemWords = useClusterProblemWords(engine)
  if (error === null || isSessionEnded(error)) return null
  const problem = clusterProblemOf(error)
  const described = describeError(error, locale, words)
  // A cluster's problem: what happened and its fix, the server's own text under Details.
  const fix = problem === undefined ? undefined : problemWords(problem)
  const said = fix === undefined ? `${described.title}.` : `${fix.title}. ${fix.detail}`
  return (
    <StatusStrip
      tone="warning"
      title={t("screen.refreshFailed")}
      detail={`${said} ${t("screen.refreshStale")}`}
      details={described.details ?? undefined}
      actions={
        permanent(error) ? [] : [{ label: t("action.tryAgain"), icon: RefreshCw, onClick: onRetry }]
      }
    />
  )
}
