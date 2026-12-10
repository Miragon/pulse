import {
  CauseLists,
  CauseScope,
  type CauseFilterData,
  type CauseListData,
  type CauseListsData,
} from "@miragon/pulse-screens"
import { useMemo, useState } from "react"
import { useCausesWords } from "../../messages/causes-words.js"

/** Whether two arrays hold the same items in the same order, each the very same. */
const sameItems = <T>(left: readonly T[], right: readonly T[]): boolean =>
  left.length === right.length && left.every((item, index) => Object.is(item, right[index]))

/**
 * `items` as the array the render before held where it holds the very same items, so a caller
 * that builds its array anew each render (from its queries' answers) keeps one identity while
 * the answers stay.
 */
function useSameItems<T>(items: readonly T[]): readonly T[] {
  const [kept, setKept] = useState(items)
  const same = sameItems(kept, items)
  if (!same) setKept(items)
  return same ? kept : items
}

/**
 * The cause lists of the engines in view merged in the browser (`CauseLists.merged` of
 * `@miragon/pulse-screens`: counts only, never a rate), for `IncidentsByCause` and
 * `CauseIncidents`: each engine's first page that answered, and the engines that failed or were
 * refused (`unread`), which add no row and no count. A page names the format by type alone, so the
 * merge reaches it here, as `useFleetSums` sums the engine screens. It merges once while the lists
 * are the very same answers and the engines not read the same, however often the caller builds
 * its arrays anew, so the blocks over it keep their data between two renders.
 */
export function useCauseLists(
  lists: readonly CauseListData[],
  unread: readonly string[],
): CauseListsData {
  const keptLists = useSameItems(lists)
  const keptUnread = useSameItems(unread)
  return useMemo(() => CauseLists.merged(keptLists, keptUnread), [keptLists, keptUnread])
}

/**
 * Whether a filter names a whole cause (`CauseScope.namesCause`: its element, its type and its
 * message's signature): the surface shows the cause's incidents (`CauseIncidents`) there, else the
 * open incidents by process and cause (`IncidentsByCause`).
 */
export function namesCause(filter: CauseFilterData): boolean {
  return CauseScope.namesCause(filter)
}

/**
 * An incident type in words, as the list's column Type says it (the engine's own word made
 * readable, a Camunda 7 type in the words of an instance's card): for a surface's filter of the
 * types read.
 */
export function useIncidentTypeWords(): (type: string) => string {
  const t = useCausesWords()
  return (type) => t("cause.type", { type })
}
