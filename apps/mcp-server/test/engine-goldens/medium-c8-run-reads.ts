import type { EngineReply } from "./fake-c8-cluster.js"
import { type Rows, rowsPage, type SearchBody } from "./medium-c8-search.js"
import {
  lineOf,
  type RunOf,
  runActive,
  runElementAt,
  runJobRow,
  runPart,
  runSteps,
  runVariables,
} from "./medium-c8-settlement.js"

/**
 * The settlement run's own lists (medium-c8-settlement.ts) as medium-c8-routes.ts answers them: its
 * element instances, its jobs, its variables and an element instance by its key, each page made of
 * its rows alone, since the run holds 12,000 of each.
 */

/**
 * A page of its element instances, every one or the active ones (`state`), in start order or the
 * newest first; undefined for another state, which the world does not answer.
 */
export function runElementPage(
  search: SearchBody,
  run: RunOf,
  state: string | undefined,
  newestFirst: boolean,
): EngineReply | undefined {
  const rows = state === undefined ? runSteps(run) : state === "ACTIVE" ? runActive(run) : undefined
  if (rows === undefined) return undefined
  const ordered: Rows = newestFirst
    ? { count: rows.count, row: (j) => rows.row(rows.count - 1 - j) }
    : rows
  return rowsPage(search.cursor(), ordered)
}

/** The jobs of the lines whose element instances or jobs the keys name, in their keys' order. */
export function runJobs(
  run: RunOf,
  elements: readonly string[] | undefined,
  jobKeys: readonly string[] | undefined,
) {
  const named = [
    ...(elements ?? []).map((key) => lineOf(run, key, "line")),
    ...(jobKeys ?? []).map((key) => lineOf(run, key, "job")),
  ]
  const lines = [...new Set(named)].filter((line) => line !== undefined)
  return lines.sort((left, right) => left - right).map((line) => runJobRow(run, line))
}

/** A page of its variables, its own and its lines', in their keys' order. */
export const runVariablePage = (search: SearchBody, run: RunOf) =>
  rowsPage(search.cursor(), runVariables(run))

/** Its element instance a key names; none for another of its keys. */
export function runElement(run: RunOf, key: string) {
  const part = runPart(Number(key) - run.key)
  return part === undefined ? undefined : runElementAt(run, part)
}
