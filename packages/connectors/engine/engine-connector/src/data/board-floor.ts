/**
 * The floor under a board's reads: each read a board's build makes of an engine is kept per
 * configured engine and per CALLER (`createHeldCache` over `callerCacheKey`: a renewed token reads
 * anew, under passthrough auth the engine decides per token what a caller may read), per read and
 * its arguments, for BOARD_FLOOR_MS from its start. A build that missed one engine (its deadline
 * passed, a read failed) is not kept (`board-data.ts`), and the next build within the floor reads
 * only what it missed: the other engines answer from here. Builds that overlap in time share a
 * read still out. One the deadline cut leaves the floor as its build ends (`leaveFloor` in
 * `board-reads.ts`), in every host, whether or not its transport is aborted: on the server the
 * SDK aborts a call's reads once the call answered, a host without a request signal lets the read
 * run on. So the next build asks that engine anew, and a late answer is kept nowhere. A failed
 * read is not kept, but a cluster's list of processes past its cap of 10,000 rows, which a build
 * within the floor would only fail again, its 20 pages of statistics sent anew (owner decision Q1
 * of #941, `kept-failures.ts`); neither is a count that is only a lower bound, which a counter's
 * threshold may leave undecided (a build that holds an undecided reading reads it again). A
 * diagram's XML is no read of this floor: it goes through the one XML cache, kept for good. Each
 * answer carries when its read started, so a build says how old its oldest number is (`asOf`). A
 * board built now (`buildBoardData`) reads through none of it (`NO_FLOORS`).
 */

import type { BoardReads } from "@miragon/pulse-board/builder"
import { pastTheCap } from "../lib/engine/cluster-judgement.js"
import {
  answerOf,
  KEEPS_NO_FAILURE,
  type KeepsFailure,
  outcomeOf,
  outcomeOptions,
} from "../lib/engine/kept-failures.js"
import { createHeldCache, type HeldRead, runtimeEngineKey } from "../lib/engine/per-engine.js"
import type { RuntimeEngine } from "../lib/engine/resolve-engine.js"

/** How long a build of a board, and each of its reads, answers again for the same caller. */
export const BOARD_FLOOR_MS = 30_000

/**
 * Answers per engine, read and caller; past it the caller's least recently used one goes. A board
 * holds 12 widgets at most (`BoardVocabulary.MAX_WIDGETS`), so a caller keeps every answer of a
 * kind one build of a board takes.
 */
const BOARD_READ_ENTRIES = 16

/**
 * Callers kept per engine and read; past it the least recently active caller's answers go: 256
 * answers per engine and read at most (`createHeldCache`).
 */
const BOARD_READ_CALLERS = 16

/** The answer of one of a board's reads, and when that read started (ms since the epoch). */
interface FlooredAnswer<T> {
  readonly value: T
  readonly at: number
}

/**
 * The floor of one read: the answer of `read` for `args` on `engine`, kept for BOARD_FLOOR_MS,
 * and the handle that takes it off the floor while it is out.
 */
export type BoardReadFloor<T> = (
  engine: RuntimeEngine,
  args: readonly unknown[],
  read: () => Promise<T>,
) => HeldRead<FlooredAnswer<T>>

type Answer<Read extends keyof BoardReads> = Awaited<ReturnType<BoardReads[Read]>>

/** A floor for each of a board's reads but the diagram's XML. */
export interface BoardReadFloors {
  readonly describeEngine: BoardReadFloor<Answer<"describeEngine">>
  readonly listDefinitions: BoardReadFloor<Answer<"listDefinitions">>
  readonly countInstances: BoardReadFloor<Answer<"countInstances">>
  readonly searchInstances: BoardReadFloor<Answer<"searchInstances">>
  readonly getElementStatistics: BoardReadFloor<Answer<"getElementStatistics">>
  readonly searchIncidents: BoardReadFloor<Answer<"searchIncidents">>
}

/** `read` made now and kept nowhere, so there is nothing to release. */
export function unheld<T>(read: () => Promise<T>): HeldRead<T> {
  // Async, so even a synchronous failure reaches the caller as a rejection.
  return { read: (async () => read())(), release: () => undefined }
}

/** A read made now, kept nowhere. */
function readNow<T>(
  _engine: RuntimeEngine,
  _args: readonly unknown[],
  read: () => Promise<T>,
): HeldRead<FlooredAnswer<T>> {
  const at = Date.now()
  return unheld(async () => ({ value: await read(), at }))
}

/** The reads of a build made now, every one of them (`buildBoardData`). */
export const NO_FLOORS: BoardReadFloors = {
  describeEngine: readNow,
  listDefinitions: readNow,
  countInstances: readNow,
  searchInstances: readNow,
  getElementStatistics: readNow,
  searchIncidents: readNow,
}

/** How the floor of one read keeps: the answers that stay, and the failures that stay. */
interface BoardReadKeeping<T> {
  readonly keep?: (value: T) => boolean
  readonly keepFailure?: KeepsFailure
}

/** `read`'s answer, and when its read started. */
async function answeredAt<T>(read: () => Promise<T>): Promise<FlooredAnswer<T>> {
  const at = Date.now()
  return { value: await read(), at }
}

function boardReadFloor<T>({
  keep = () => true,
  keepFailure = KEEPS_NO_FAILURE,
}: BoardReadKeeping<T> = {}): BoardReadFloor<T> {
  const cached = createHeldCache(
    outcomeOptions<FlooredAnswer<T>>({
      maxEntries: BOARD_READ_ENTRIES,
      maxCallers: BOARD_READ_CALLERS,
      ttlMs: BOARD_FLOOR_MS,
      now: () => Date.now(),
      keep: ({ value }) => keep(value),
    }),
  )
  return (engine, args, read) => {
    const held = cached(runtimeEngineKey(engine), JSON.stringify(args), () =>
      outcomeOf(() => answeredAt(read), keepFailure),
    )
    return {
      read: held.read.then(answerOf),
      release: () => {
        held.release()
      },
    }
  }
}

/** The floor of each read a board's build keeps (`cachedBoardData`). */
export const BOARD_READ_FLOORS: BoardReadFloors = {
  describeEngine: boardReadFloor(),
  listDefinitions: boardReadFloor({ keepFailure: pastTheCap }),
  countInstances: boardReadFloor({ keep: (count) => count.atLeast !== true }),
  searchInstances: boardReadFloor(),
  getElementStatistics: boardReadFloor(),
  searchIncidents: boardReadFloor(),
}
