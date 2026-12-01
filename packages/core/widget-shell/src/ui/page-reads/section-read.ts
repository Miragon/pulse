import { useCallback, useContext, useMemo } from "react"
import { useQuery, type QueryClient } from "@tanstack/react-query"
import { getFormatTimeZone, useLocale, type SectionStateValue } from "@miragon/pulse-ui"
import type { ToolCaller } from "../browser-view-host.js"
import { validTimeZone } from "../host-context.js"
import { useShellHost } from "../shell-host.js"
import { beforeSend, useQueryClient, useStableKey } from "../tool-query.js"
import { UnexpectedAnswerError } from "../unexpected-answer.js"
import { useErrorWords, useViewHost } from "../view-host.js"
import { describePageFailure } from "./describe-page-failure.js"
import { isPageRefusal, isPageWideRefusal } from "./page-call-error.js"
import { gateCovers, PageGateContext, type SectionAnswer } from "./page-gate.js"
import {
  PAGE_READ_TTL_MS,
  readerOf,
  SECTION_READS,
  type PageReader,
  type ReadRun,
} from "./page-reader.js"

/** One section's read, as pulse-ui's `SectionState` shows it. */
export interface SectionRead<T> {
  /**
   * For `SectionState`'s `state`: the data kept, the failure in words, whether a read runs, when
   * the data's read answered (`answeredAt`, TanStack's `dataUpdatedAt`) and the words of a failure
   * to show the data (`renderFailure`).
   */
  readonly state: SectionStateValue<T>
  /** The last good read's data: kept when a later read fails. */
  readonly data: T | undefined
  /** The last read's failure as it was thrown; none after a good read. */
  readonly error: Error | undefined
  /** When the server read the data shown: the oldest `asOf` of its answers, else when it finished. */
  readonly at: Date | undefined
  /** A read runs. */
  readonly loading: boolean
  /** Reads the section again, past every cache: `SectionState`'s `onRetry`. */
  readonly retry: () => void
}

const systemNow = () => new Date()

/** The client's own retry rule, as TanStack reads it (none given: three, as its default). */
function retriesByDefault(client: QueryClient, count: number, error: Error): boolean {
  const retry = client.getDefaultOptions().queries?.retry ?? 3
  if (typeof retry === "function") return retry(count, error)
  if (typeof retry === "number") return count < retry
  return retry
}

/** A section's failures in the page's words: its read's, and its content's on the read's answer. */
type FailureWords = Pick<SectionStateValue<unknown>, "error" | "renderFailure">

/**
 * The page's words for a section's failures (`describePageFailure`): the read's own `error`, and
 * `renderFailure` for content that throws on its answer, as an answer the page did not expect of
 * `connector`, the connection the answer came from (none: "the data source").
 */
function useFailureWords(error: Error | undefined, connector: string | undefined): FailureWords {
  const locale = useLocale()
  const { followUp, pageHints } = useErrorWords()
  return useMemo(() => {
    const words = (cause: unknown) => describePageFailure(cause, locale, { followUp, pageHints })
    return {
      error: error === undefined ? undefined : words(error),
      renderFailure: (thrown: unknown) => words(new UnexpectedAnswerError(thrown, connector)),
    }
  }, [error, connector, locale, followUp, pageHints])
}

/**
 * One run of a section's read through a reader of `run`: its data, when the server read it (the
 * oldest `asOf` of its answers, else the run's end) and the connection its answers came from,
 * where they all came from one the page names.
 */
async function sectionAnswerOf<T>(
  read: (reader: PageReader) => Promise<T>,
  callTool: ToolCaller,
  client: QueryClient,
  run: ReadRun,
): Promise<SectionAnswer<T>> {
  const seen: number[] = []
  const from = new Set<string | undefined>()
  const onAsOf = (at: number) => seen.push(at)
  const onConnector = (connector: string | undefined) => from.add(connector)
  const data = await read(readerOf(callTool, client, { ...run, onAsOf, onConnector }))
  const [connector] = from
  const at = seen.length > 0 ? Math.min(...seen) : run.now().getTime()
  return { data, at, connector: from.size === 1 ? connector : undefined }
}

/**
 * One section's read of a page: loading, ready or failed on its own, so one failing section never
 * blanks the page, under the page's one query client. `read` makes the section's calls through the
 * reader; `key` names everything `read` depends on besides the reader (the process it shows),
 * since sections with the same key share one read. A transient failure is retried as every view's
 * read is (`unavailable`, an engine that does not answer), a refusal and a permanent error never.
 * A later read that fails keeps the data with the failure beside it. A refusal of a connection as
 * a whole is the gate's to say where a `PageGate` above covers it, never the section's. A read
 * stays in the cache as long as the page (`gcTime: Infinity`): the gate derives its state from the
 * reads and unmounts their sections while a refusal stands, so TanStack's collection of reads no
 * section observes (5 minutes) would open it by itself, read again and fail again. A read no
 * section waits for any more (all of them unmounted, a Try again) is cancelled: it leaves its
 * calls, a call no other read waits for is aborted, and it shows no failure and is not retried.
 * Content that throws on the read's answer fails its section as an answer the page did not
 * expect, without Try again: a retry would read the same answer from the reader's 30 s cache. A
 * later answer, as the page's Refresh reads past that cache, tries the content again, an equal one
 * included, since the content's own state may have thrown.
 */
export function useSectionRead<T>(
  key: readonly unknown[],
  read: (reader: PageReader) => Promise<T>,
): SectionRead<T> {
  const host = useViewHost()
  const shell = useShellHost()
  const client = useQueryClient()
  const gate = useContext(PageGateContext)
  const timeZone = validTimeZone(shell.timeZone) ?? getFormatTimeZone()
  const now = host.now ?? systemNow
  const queryKey = useStableKey([...SECTION_READS, ...key])
  const query = useQuery<SectionAnswer<T>, Error>({
    queryKey,
    staleTime: PAGE_READ_TTL_MS,
    gcTime: Infinity,
    networkMode: "always",
    retry: (count, error) => !isPageRefusal(error) && retriesByDefault(client, count, error),
    // The read's signal: a section that unmounts or reads anew leaves the calls it waits for.
    queryFn: async ({ signal }) => {
      await beforeSend(signal)
      const run = { timeZone, now, signal, connector: host.connector }
      return sectionAnswerOf(read, host.callTool, client, run)
    },
  })
  const error = query.error ?? undefined
  const covered = gate !== null && isPageWideRefusal(error) && gateCovers(gate.connector, error)
  const answer = query.data
  const words = useFailureWords(covered ? undefined : error, answer?.connector)
  const { refetch } = query
  // A read that failed without data would join its own backoff: cancel it, then read.
  const retry = useCallback(() => {
    void client.cancelQueries({ queryKey, exact: true }).then(() => refetch())
  }, [client, queryKey, refetch])
  const at = useMemo(() => (answer === undefined ? undefined : new Date(answer.at)), [answer])
  const data = answer?.data
  const loading = query.isFetching
  const state = { data, ...words, loading, answeredAt: query.dataUpdatedAt }
  return { state, data, error, at, loading, retry }
}
