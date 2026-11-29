import { HistoryIcon } from "lucide-react"
import { StatusStrip, formatCount } from "@miragon/pulse-ui"
import type { FindScreenData } from "@miragon/pulse-screens"
import { useFindWords } from "../../messages/find-words.js"

export interface FindHistoryNoticeProps {
  /**
   * What an engine found, with the gap of its history where it misses running instances and
   * whether the search read the running instances of its runtime then (`searchedRuntime`).
   */
  readonly found: Pick<FindScreenData, "engine" | "historyGap" | "searchedRuntime">
}

/**
 * The strip beside what the search found on an engine whose history misses instances its runtime
 * runs (Camunda 7 at history level NONE, a history cleaned up while instances ran): how many the
 * history holds of those that run, and what the search finds there: a running instance by its ID
 * or business key all the same where it read the runtime's (`searchedRuntime`, Camunda 7's), an
 * ended one never; else only those of the history. The instance lists keep no such fallback (the
 * owner, 2026-11-19); without a gap it renders nothing.
 */
export function FindHistoryNotice({ found }: FindHistoryNoticeProps) {
  const t = useFindWords()
  const gap = found.historyGap
  if (gap === null) {
    return null
  }
  return (
    <StatusStrip
      tone="warning"
      icon={HistoryIcon}
      title={t("find.history.title", { engine: found.engine })}
      detail={t(found.searchedRuntime === true ? "find.history.running" : "find.history.detail", {
        counted: formatCount(gap.counted),
        running: formatCount(gap.running),
      })}
    />
  )
}
