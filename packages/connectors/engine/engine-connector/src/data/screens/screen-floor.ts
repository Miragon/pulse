/**
 * The floor under the web app's screen reads that load an engine's database (plan 3.2): the engine
 * screen's processes with their counts (Camunda 7's definition statistics, a Camunda 8 cluster's
 * incident search per process in trouble), a process screen's element statistics, the first page of
 * an instance list (its history counts and its search; a later page's cursor belongs to the first
 * page read before it, so it is read each time), a version's variable names, a search. A caller's
 * read of the same feed with the same arguments within 30 s gets the answer read before, its `asOf`
 * that read's, so a Refresh within the floor reads nothing again and a page's many readers cost the
 * engine one read. It keeps per configured engine and per CALLER (`createOwnerCache` over
 * `callerCacheKey`: a renewed token reads anew, under passthrough auth the engine decides per token
 * what a caller may read), as a board's build does; a Camunda 8 cluster's per engine alone
 * (`shared`, owner decision Q9 of #767), since every caller reads it through the server's one client
 * and would read the same answer again. An answer's 30 s run from the oldest read it stands on, one
 * another floor kept among them. A failed read is not kept, but one `keepFailure` keeps (a cluster's
 * list of processes past its cap, `kept-failures.ts`), and neither is an answer that misses a part:
 * the floor learns both from its own build (`BuildRecord`), and `readAt` and `keep` state what the
 * build cannot know. A floor made with `dropOnWrite` goes for every caller after a write on its
 * engine, as the statistics and the health do: the engine screen's processes and the incident list's
 * first page, which the model reads to check what its write did (`engine_get_screen`).
 */

import {
  answerOf,
  KEEPS_NO_FAILURE,
  type KeepsFailure,
  outcomeOf,
  outcomeOptions,
} from "../../lib/engine/kept-failures.js"
import { createOwnerCache, runtimeEngineKey } from "../../lib/engine/per-engine.js"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"

/** How long a screen's read answers again for the same caller and arguments. */
export const SCREEN_FLOOR_MS = 30_000

/** Answers of one feed per engine and caller at most; past it the caller's least recently used one goes. */
const SCREEN_FLOOR_ENTRIES = 8

/**
 * Callers kept per engine and feed; past it the least recently active caller's answers go. A feed
 * keeps SCREEN_FLOOR_CALLERS × SCREEN_FLOOR_ENTRIES (256) answers per engine at most, as many as
 * it kept for every caller together before each caller had a bound of its own, and as many as a
 * cluster's callers share.
 */
const SCREEN_FLOOR_CALLERS = 32

/** A floor of one feed: the answer of `read` for `args` on `engine`, kept for SCREEN_FLOOR_MS. */
export type ScreenFloor<T> = (
  engine: RuntimeEngine,
  args: object,
  read: () => Promise<T>,
) => Promise<T>

/** How a floor keeps its feed's answers. */
export interface ScreenFloorOptions<T> {
  /** Whether an answer stays for the floor; default: every one. */
  readonly keep?: (value: T) => boolean
  /**
   * Whether a write on the engine drops every caller's answers (`dropOnWrite` of the cache, which
   * says which writes); default: no.
   */
  readonly dropOnWrite?: boolean
  /**
   * When a read an answer holds was sent that the floor cannot know by itself (`readAt` of the
   * cache), which it ages from where that is the oldest; default: none.
   */
  readonly readAt?: (value: T) => number
  /**
   * Whether a read still out answers every call that asks meanwhile, however long it waits its
   * engine's turn (`waitsTurn` of the cache); default: no.
   */
  readonly waitsTurn?: boolean
  /** Whether an answer only identifies something, which ages nothing (`ageless` of the cache); default: no. */
  readonly ageless?: boolean
  /** Whether a failed read stays for the floor as an answer does; default: none. */
  readonly keepFailure?: KeepsFailure
}

/**
 * A floor for one feed's answers, kept as `options` say: per caller on a Camunda 7 engine, for
 * every caller alike on a cluster.
 */
export function screenFloor<T>({
  keep = () => true,
  dropOnWrite = false,
  readAt,
  waitsTurn = false,
  ageless = false,
  keepFailure = KEEPS_NO_FAILURE,
}: ScreenFloorOptions<T> = {}): ScreenFloor<T> {
  const options = outcomeOptions<T>({
    maxEntries: SCREEN_FLOOR_ENTRIES,
    maxCallers: SCREEN_FLOOR_CALLERS,
    ttlMs: SCREEN_FLOOR_MS,
    now: () => Date.now(),
    keep,
    dropOnWrite,
    waitsTurn,
    ageless,
    ...(readAt === undefined ? {} : { readAt }),
  })
  const perCaller = createOwnerCache(options)
  const perEngine = createOwnerCache({ ...options, shared: true })
  return async (engine, args, read) =>
    answerOf(
      await ("client" in engine ? perCaller : perEngine)(
        runtimeEngineKey(engine),
        JSON.stringify(args),
        () => outcomeOf(read, keepFailure),
      ),
    )
}
