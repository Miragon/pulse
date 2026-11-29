/**
 * The calls of a page's reads, framework-free over the page's ONE query client: the page's
 * sections read through it (`useSectionRead`), a recorder or a test in Node through
 * `createPageReader`, the same code either way.
 */
import { QueryClient, QueryObserver, type FetchQueryOptions } from "@tanstack/react-query"
import { getFormatTimeZone } from "@miragon/pulse-ui"
import { decodeToolResult } from "../../protocol/tool-result.js"
import type { ToolCaller } from "../browser-view-host.js"
import type { ToolCallOptions } from "../view-host.js"
import { isPageWideRefusal } from "./page-call-error.js"

/** The root of every page read's cache key: the calls and the sections. */
export const PAGE_READS = "pulse-page-reads"

/** The prefix of the sections' reads, under which a section's own key follows. */
export const SECTION_READS: readonly unknown[] = [PAGE_READS, "section"]

/**
 * How long an answer stays fresh, at both levels: 30 s, the server's own floor under its expensive
 * reads, and what a caller that keeps answers of its own keeps them for.
 */
export const PAGE_READ_TTL_MS = 30_000

/**
 * What a page's read sees: its calls, the zone it counts days in and the page's clock. The page's
 * own reads name their tools (`PageReader<ToolName>`), so a tool the page does not declare is a
 * type error.
 */
export interface PageReader<TTool extends string = string> {
  /**
   * One tool call, its data (`decodeToolResult`: an `isError` answer throws its text), kept 30 s
   * by connection, tool and arguments (their keys in any order), shared while it runs; a failure
   * is never kept. `connector` names another connection than the caller's own.
   */
  call<T = unknown>(
    tool: TTool,
    args?: Record<string, unknown>,
    options?: { readonly connector?: string },
  ): Promise<T>
  /** The IANA zone the page counts days in: the one its dates render in. */
  readonly timeZone: string
  /** The page's clock: a recording's time where the page replays one, else now. */
  now(): Date
}

export interface PageReaderOptions {
  /** The query client the calls are kept in; default one of the reader's own. */
  readonly client?: QueryClient
  /** The zone the days are counted in; default the one the kit's formatters render in. */
  readonly timeZone?: string
  /** The page's clock; default now. */
  readonly now?: () => Date
}

/** The clients whose page was refreshed: from then on every call asks past the caches. */
const refreshed = new WeakSet<QueryClient>()

/** The page's Refresh ran on `client`: its calls ask the server from now on. */
export function markRefreshed(client: QueryClient): void {
  refreshed.add(client)
}

export function wasRefreshed(client: QueryClient): boolean {
  return refreshed.has(client)
}

/** An ISO time in ms; none for anything else. */
function timeOf(value: unknown): number | undefined {
  const at = typeof value === "string" ? Date.parse(value) : Number.NaN
  return Number.isNaN(at) ? undefined : at
}

/** An answer as the server's reads date it: at its top, or as a form (`engine_get_screen`'s). */
interface DatedAnswer {
  readonly asOf?: unknown
  readonly formatVersion?: unknown
  readonly data?: { readonly asOf?: unknown } | null
}

/**
 * When the server read an answer, in ms; none where it names none. Its top-level `asOf` (a board's
 * form, a process's numbers), else, where it is a screen's form
 * (`{ formatVersion, data: { asOf } }`, `engine_get_screen`), the form's: a form the server kept
 * on its floor names the read it kept, which the call's end would hide. A form's is the older of
 * it and `end`, the call's end on the page's clock, so a server clock ahead of the page's never
 * dates the numbers after they arrived.
 */
function asOfOf(answer: unknown, end: number): number | undefined {
  const dated = answer as DatedAnswer | null | undefined
  const top = timeOf(dated?.asOf)
  if (top !== undefined || typeof dated?.formatVersion !== "number") return top
  const form = timeOf(dated.data?.asOf)
  return form === undefined ? undefined : Math.min(form, end)
}

/** What one run of a read hands its reader: the page's zone and clock, and the run's own. */
export interface ReadRun {
  /** The IANA zone the page counts days in. */
  readonly timeZone: string
  /** The page's clock. */
  readonly now: () => Date
  /** Hears each answer's `asOf`, a kept one's too. */
  readonly onAsOf?: (at: number) => void
  /**
   * The run's signal (TanStack's, of a section's read): once it aborts, the run sends no call more
   * and waits for none, and a call no other read waits for is cancelled. None: it waits to the end.
   */
  readonly signal?: AbortSignal
}

/**
 * Settles as `promise` does, or rejects with `signal`'s reason once it aborts: whoever waits
 * leaves at once, and what `promise` brings later is dropped. No signal: `promise` itself.
 */
export function untilAborted<T>(promise: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (signal === undefined) return promise
  return new Promise<T>((resolve, reject) => {
    const leave = () => reject(signal.reason as Error)
    if (signal.aborted) leave()
    // A read's signal lives as long as its one fetch: its listener goes with it.
    signal.addEventListener("abort", leave)
    void promise.then(resolve, reject)
  })
}

/**
 * Waits for a call as one of its reads, which observes it meanwhile: TanStack cancels a call under
 * way that no read observes any more (its queryFn takes the call's signal), so a call every read
 * left is aborted, or its answer dropped, and the next read of it is sent anew, never waiting for
 * it. The observer reads nothing itself (`enabled: false`) and keeps the call's options.
 */
async function observed<T>(
  client: QueryClient,
  options: FetchQueryOptions,
  waited: Promise<T>,
): Promise<T> {
  const observer = new QueryObserver(client, { ...options, enabled: false })
  const unsubscribe = observer.subscribe(() => undefined)
  try {
    return await waited
  } finally {
    unsubscribe()
  }
}

/**
 * The reader of one run of a read: its calls go through `client`, and `onAsOf` hears each
 * answer's `asOf`, a kept one's too. A call asks past every cache under the caller (`refresh`)
 * once the page was refreshed or the call settled before (a failure's Try again, an answer older
 * than 30 s), so only a key's first read may come from the caller's own cache. Each call takes its
 * own signal, which TanStack aborts where the call is cancelled (a Refresh, or no read waits for
 * it any more: `observed`).
 */
export function readerOf(callTool: ToolCaller, client: QueryClient, run: ReadRun): PageReader {
  const { signal } = run
  async function call<T>(
    tool: string,
    args: Record<string, unknown> = {},
    { connector }: { readonly connector?: string } = {},
  ): Promise<T> {
    signal?.throwIfAborted()
    const queryKey = [PAGE_READS, "call", connector ?? null, tool, args]
    // Read before the call: its queryFn runs only where this call starts the read.
    const last = client.getQueryState(queryKey)
    const settled = last !== undefined && last.dataUpdateCount + last.errorUpdateCount > 0
    const options: FetchQueryOptions = {
      queryKey,
      staleTime: PAGE_READ_TTL_MS,
      // Load-bearing: fetchQuery takes the client's retries unless told, and the section above
      // retries already; nested, a failure would wait out both backoffs.
      retry: false,
      networkMode: "always",
      queryFn: async ({ signal: sent }) => {
        const refresh = wasRefreshed(client) || settled
        const asked: ToolCallOptions =
          connector === undefined ? { refresh, signal: sent } : { refresh, connector, signal: sent }
        return decodeToolResult<unknown>(await callTool(tool, args, asked))
      },
    }
    const data = await observed(client, options, untilAborted(client.fetchQuery(options), signal))
    const at = asOfOf(data, run.now().getTime())
    if (at !== undefined) run.onAsOf?.(at)
    return data as T
  }
  return { call, timeZone: run.timeZone, now: run.now }
}

/**
 * The page's reader without React: the same calls, cache and rules as a section's, for a
 * recorder or a test in Node (`recordToolCalls`, `playRecording`). Without a client it keeps its
 * own (in Node it holds no timer, so nothing keeps the process alive).
 */
export function createPageReader(
  callTool: ToolCaller,
  options: PageReaderOptions = {},
): PageReader {
  return readerOf(callTool, options.client ?? new QueryClient(), {
    timeZone: options.timeZone ?? getFormatTimeZone(),
    now: options.now ?? (() => new Date()),
  })
}

/**
 * The page's Refresh: from now on every call asks the server; the reads running now are cancelled,
 * so none joins a call sent without `refresh`; the sections a refusal of a connection closed are
 * reset, so their gate opens; then every read is marked stale, and the sections on screen read
 * again (the others when they mount).
 */
export async function refreshPageReads(client: QueryClient): Promise<void> {
  markRefreshed(client)
  await client.cancelQueries({ queryKey: [PAGE_READS] })
  for (const query of client.getQueryCache().findAll({ queryKey: SECTION_READS })) {
    // A query holds an error only while it failed (a success or a new read without data clears it).
    if (isPageWideRefusal(query.state.error)) query.reset()
  }
  await client.invalidateQueries({ queryKey: [PAGE_READS] })
}
