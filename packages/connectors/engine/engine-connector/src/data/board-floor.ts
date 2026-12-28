/**
 * The floor under a board's reads: each read a board's build makes of an engine is defined here
 * once, by how it reads, and kept per configured engine and per CALLER (`createHeldCache` over
 * `callerCacheKey`: a renewed token reads anew, under passthrough auth the engine decides per token
 * what a caller may read), per read and its arguments, for BOARD_FLOOR_MS from the oldest read it
 * stands on. A build that missed one engine (its deadline passed, a read failed) is not kept
 * (`board-data.ts`), and the next build within the floor reads only what it missed: the other
 * engines answer from here. Builds that overlap in time share a read still out. One the deadline cut
 * leaves the floor as its build ends (`leaveFloor` in `board-reads.ts`), in every host, whether or
 * not its transport is aborted: on the server the SDK aborts a call's reads once the call answered,
 * a host without a request signal lets the read run on. So the next build asks that engine anew, and
 * a late answer is kept nowhere. A failed read is not kept, but a cluster's list of processes past
 * its cap of 10,000 rows, which a build within the floor would only fail again, its 20 pages of
 * statistics sent anew (owner decision Q1 of #941, `kept-failures.ts`); neither is a count that is
 * only a lower bound, which a counter's threshold may leave undecided (a build that holds an
 * undecided reading reads it again). A diagram's XML is no read of this floor: it goes through the
 * one XML cache, kept for good. A board built now (`buildBoardData`) reads through none of it.
 *
 * The floors stand on `createHeldCache` itself, for `floor` of lib/engine/floor.ts carries none of
 * three things: answers kept per caller on a cluster too, a read taken off while it is out, and an
 * answer that serves the calls waiting on it and stays for no further one. They keep their 30 s
 * through a write on the engine.
 */

import type {
  DefinitionId,
  IncidentFilter,
  InstanceFilter,
  PageRequest,
  ProcessRuntime,
} from "@miragon/pulse-engine-core"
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

/** One of a board's reads: made now, or from its floor. */
export interface BoardRead<Args extends readonly unknown[], T> {
  readonly now: (runtime: ProcessRuntime, ...args: Args) => Promise<T>
  /** The answer kept for `args` on `engine`, else one read now, taken off the floor by its handle. */
  readonly kept: (engine: RuntimeEngine, runtime: ProcessRuntime, ...args: Args) => HeldRead<T>
}

/** How the floor of one read keeps: the answers that stay, and the failures that stay. */
interface BoardReadKeeping<T> {
  readonly keep?: (value: T) => boolean
  readonly keepsFailure?: KeepsFailure
}

function boardRead<Args extends readonly unknown[], T>(
  read: BoardRead<Args, T>["now"],
  { keep = () => true, keepsFailure = KEEPS_NO_FAILURE }: BoardReadKeeping<T> = {},
): BoardRead<Args, T> {
  const cached = createHeldCache(
    outcomeOptions<T>({
      maxEntries: BOARD_READ_ENTRIES,
      maxCallers: BOARD_READ_CALLERS,
      ttlMs: BOARD_FLOOR_MS,
      keep,
    }),
  )
  return {
    now: read,
    kept: (engine, runtime, ...args) => {
      const held = cached(runtimeEngineKey(engine), JSON.stringify(args), () =>
        outcomeOf(() => read(runtime, ...args), keepsFailure),
      )
      return {
        read: held.read.then(answerOf),
        release: () => {
          held.release()
        },
      }
    },
  }
}

/** Each of a board's reads but the diagram's XML. */
export const BOARD_READS = {
  describeEngine: boardRead((runtime) => runtime.describeEngine()),
  listDefinitions: boardRead((runtime) => runtime.listDefinitions(), { keepsFailure: pastTheCap }),
  countInstances: boardRead((runtime, filter: InstanceFilter) => runtime.countInstances(filter), {
    keep: ({ atLeast }) => atLeast !== true,
  }),
  searchInstances: boardRead((runtime, filter: InstanceFilter, page: PageRequest) =>
    runtime.searchInstances(filter, page),
  ),
  getElementStatistics: boardRead((runtime, definitionId: DefinitionId) =>
    runtime.getElementStatistics(definitionId),
  ),
  searchIncidents: boardRead((runtime, filter: IncidentFilter, page: PageRequest) =>
    runtime.searchIncidents(filter, page),
  ),
}
