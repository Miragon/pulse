import { StatusStrip } from "@miragon/pulse-ui"
import type { InstanceListFilterData } from "@miragon/pulse-screens"
import { useProcessWords } from "../../messages/process-words.js"

export interface NarrowListNoticeProps {
  /** The filter the list shows. */
  readonly filter: InstanceListFilterData
  /** Whether the engine listed a part of what the filter matches (`part` of the list's page). */
  readonly part: boolean
}

/**
 * The strip under the filter bar of a list that holds a part of what its filter matches: the
 * engine listed a part (`part` of the list's page; Camunda 7 lists at most 5,000 instances with an
 * incident of a scope, owner decision 2026-11-28, Camunda 8 pages on and never says so), so the
 * list may miss some. It asks to narrow the list by business key, the narrowing that shrinks what
 * the engine lists of a version, unless the filter holds one already: then it says only that the
 * list may miss some. A whole list renders nothing, whatever its counts.
 */
export function NarrowListNotice({ filter, part }: NarrowListNoticeProps) {
  const t = useProcessWords()
  if (!part) {
    return null
  }
  return (
    <StatusStrip
      tone="info"
      title={t("narrow.title")}
      {...(filter.businessKey === undefined ? { detail: t("narrow.detail") } : {})}
    />
  )
}
