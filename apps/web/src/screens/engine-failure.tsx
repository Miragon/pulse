import { StatusStrip, useLocale, type StatusStripAction } from "@miragon/pulse-ui"
import {
  describeError,
  isPermanentError,
  isSessionEnded,
  useErrorWords,
} from "@miragon/pulse-widget-shell/widgets"
import { RefreshCw } from "lucide-react"
import { useT } from "../messages/index.js"
import { clusterProblemOf, useClusterProblemWords } from "./cluster-problem.js"

/**
 * The strip's Try again, where the screen reads the engine apart (`onRetry`) and a retry may
 * change the failure: none for a refused profile or any other refusal no retry changes.
 */
function retryOf(
  error: Error,
  onRetry: (() => void) | undefined,
  label: string,
): StatusStripAction[] {
  if (onRetry === undefined || isPermanentError(error)) return []
  return [{ label, icon: RefreshCw, onClick: onRetry }]
}

/**
 * A row of a screen's strip of failures across engines: an engine that could not be read (refused
 * by the server, unreachable, refusing the login), under the screen's title for it (`title`), in
 * the kit's words with its hint, a Camunda 8 cluster the page cannot read as set up in the page's
 * words with its fix, the server's own text under Details; beside it what the other engines gave
 * stands. Where the screen still shows what the engine gave before (`stale`), it says so. Where the
 * screen reads each engine apart (`onRetry`, the incident screen's), Try again reads that engine
 * alone, for a failure a retry may change; a refused profile and every other refusal no retry
 * changes (`isPermanentError`) offer none. A page's ended session the frame's notice says, once.
 */
export function EngineFailure({
  engine,
  error,
  title,
  stale = false,
  onRetry,
}: {
  engine: string
  error: Error
  title: string
  stale?: boolean
  /** Reads this engine again, alone. */
  onRetry?: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const words = useErrorWords()
  const problemWords = useClusterProblemWords(engine)
  if (isSessionEnded(error)) return null
  const problem = clusterProblemOf(error)
  const described = describeError(error, locale, words)
  const fix = problem === undefined ? undefined : problemWords(problem)
  const said =
    fix === undefined
      ? [`${described.title}.`, described.hint].filter((part) => part !== "").join(" ")
      : `${fix.title}. ${fix.detail}`
  return (
    <StatusStrip
      tone="warning"
      title={title}
      detail={stale ? `${said} ${t("screen.refreshStale")}` : said}
      details={described.details ?? undefined}
      actions={retryOf(error, onRetry, t("action.tryAgain"))}
    />
  )
}
