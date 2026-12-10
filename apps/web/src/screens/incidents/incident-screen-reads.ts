import { useState } from "react"
import { useCauseLists } from "@miragon/pulse-blocks"
import type { CauseListData } from "@miragon/pulse-screens"
import type { IncidentsFilter } from "../../router/incidents-address.js"
import { useReadsOnReturn } from "../read-on-return.js"
import { type EngineCauses, useIncidentReads } from "./incident-reads.js"
import { useElementNames, useEngineWebApp, useOutsideReads } from "./incident-side-reads.js"

/** Each engine's first page that answered, which the merge sums. */
const listsOf = (reads: readonly EngineCauses[]): CauseListData[] =>
  reads.flatMap(({ list }) => (list === undefined ? [] : [list]))

/** The engines read nothing of: failed or refused, which add no row and no count. */
const unreadOf = (reads: readonly EngineCauses[]): string[] =>
  reads
    .filter(({ list, error }) => list === undefined && error !== null)
    .map(({ engine }) => engine)

/**
 * Everything the incident screen reads for `filter`: each engine's cause list in its lane, merged
 * in the browser by the blocks (`useCauseLists`: counts only, never a rate), each Camunda 7
 * engine's incidents outside any process once its causes answered, the element names of the causes
 * shown; the engines still reading, whether any read runs, the Refresh (every read again) and the
 * reader's return (each read by its own last read, once the engine list answered). Narrowed to an
 * engine (`scope`), that engine alone, and its web app once its causes answered.
 */
export function useIncidentScreenReads(filter: IncidentsFilter, scope?: string) {
  const { list, reads, offered, refetch, returned } = useIncidentReads(filter, scope)
  const lists = listsOf(reads)
  const causes = useCauseLists(lists, unreadOf(reads))
  const outside = useOutsideReads(reads)
  const names = useElementNames(causes.groups)
  const webApp = useEngineWebApp(reads, scope)
  const ready = list.data !== undefined
  useReadsOnReturn([...returned, ...outside.returned], ready)
  // Once an engine answered, the screen keeps its filter bar while another filter's read runs.
  const [answered, setAnswered] = useState(false)
  if (!answered && lists.length > 0) setAnswered(true)
  return {
    scope,
    offered,
    list,
    reads,
    lists,
    answered: answered || lists.length > 0,
    causes,
    outside: outside.outside,
    names,
    webApp,
    ready,
    reading: reads.filter(({ pending }) => pending).map(({ engine }) => engine),
    refreshing: reads.some(({ fetching }) => fetching),
    refetch: () => {
      refetch()
      outside.refetch()
    },
  }
}

/** What the incident screen reads, as `useIncidentScreenReads` gives it. */
export type IncidentScreenReads = ReturnType<typeof useIncidentScreenReads>
