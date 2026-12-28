/**
 * The seven reads a board's numbers take (`BoardReads` of @miragon/pulse-board/builder), over the
 * engine contract's runtime of one engine a call resolved, of any dialect the server reads
 * (`resolveRuntimeEngine`, `partOf`, invariant 2): the board builder reads them, the same builder
 * the editors run, so a board shows the same numbers on every surface. Six of them go through the
 * board's floor per engine, caller, read and arguments (`board-floor.ts`) when the build keeps them,
 * the diagram's XML through the one XML cache (`diagramXmlOf`, kept for good per engine and caller).
 * The builder turns a failed read, or one its deadline per engine cut, into a number left out: each
 * failure is a gap of the build, so one that missed a read is never kept (`board-data.ts`), and the
 * log holds the reads still out, so the ones the deadline cut leave the floor as the build ends
 * (`leaveFloor`).
 */

import type { BoardReads } from "@miragon/pulse-board/builder"
import { diagramXmlOf } from "../lib/engine/diagram-xml.js"
import { enrichment } from "../lib/engine/floor.js"
import type { HeldRead } from "../lib/engine/per-engine.js"
import type { RuntimeEngine } from "../lib/engine/resolve-engine.js"
import { partOf } from "../lib/engine/runtime-parts.js"
import { BOARD_READS, type BoardRead } from "./board-floor.js"

/** The reads of one build still out: one the builder's deadline cut stays out after the build. */
export type ReadLog = Set<HeldRead<unknown>>

/** A log of a build that has read nothing yet. */
export const newReadLog = (): ReadLog => new Set()

/** Leaves the build under way a gap its record cannot tell by itself, so it is kept for no one. */
export async function leaveGap(): Promise<void> {
  await enrichment(Promise.reject(new Error("The board is not final.")))
}

/**
 * `read` for the builder, whose failure leaves the build a gap whatever failed: a diagram, whose
 * cache tells of none, a resource gone since and the failure a floor keeps leave a number out too.
 */
async function told<T>(read: Promise<T>): Promise<T> {
  try {
    return await read
  } catch (error) {
    await leaveGap()
    throw error
  }
}

/** The answer of `held`, in `log` while it is out. */
async function logged<T>(log: ReadLog, held: HeldRead<T>): Promise<T> {
  log.add(held)
  try {
    return await told(held.read)
  } finally {
    log.delete(held)
  }
}

/**
 * Takes each read still out off its floor, once the build ended: the builder's deadline cut it,
 * whether or not its transport is aborted, so the next build asks its engine anew instead of
 * waiting on it and a late answer is kept nowhere. A build that overlapped it still shares it.
 */
export function leaveFloor(log: ReadLog): void {
  for (const held of log) held.release()
}

/** Whether a build takes its reads from their floors or makes each of them now. */
export type BoardReading = "kept" | "now"

/**
 * The board reads of `engine`, each still out in `log`: from the board's floor, but the diagram's
 * XML, or each made now. The diagram goes through a part of its own of the engine's runtime, so it
 * asks once itself for one the statistics' read failed to get.
 */
export function boardReadsOf(
  engine: RuntimeEngine,
  log: ReadLog,
  reading: BoardReading = "now",
): BoardReads {
  const runtime = partOf(engine)
  const diagrams = partOf(engine)
  const read =
    <Args extends readonly unknown[], T>({ kept, now }: BoardRead<Args, T>) =>
    async (...args: Args): Promise<T> =>
      reading === "now" ? told(now(runtime, ...args)) : logged(log, kept(engine, runtime, ...args))
  return {
    describeEngine: read(BOARD_READS.describeEngine),
    listDefinitions: read(BOARD_READS.listDefinitions),
    countInstances: read(BOARD_READS.countInstances),
    searchInstances: read(BOARD_READS.searchInstances),
    getDiagramXml: async (id) => (await told(diagramXmlOf(engine, id, diagrams))) ?? undefined,
    getElementStatistics: read(BOARD_READS.getElementStatistics),
    searchIncidents: read(BOARD_READS.searchIncidents),
  }
}

/**
 * The reads of an engine whose profile the server refused: the builder asks only what the engine
 * is, and the refusal answers, so the board shows the engine failed with it and reads nothing.
 */
export function refusedReads(refusal: Error): BoardReads {
  const refuse = () => Promise.reject(refusal)
  return {
    describeEngine: refuse,
    listDefinitions: refuse,
    countInstances: refuse,
    searchInstances: refuse,
    getDiagramXml: refuse,
    getElementStatistics: refuse,
    searchIncidents: refuse,
  }
}
