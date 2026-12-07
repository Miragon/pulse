import fs from "node:fs"
import path from "node:path"
import { expect } from "vitest"
import type { StepFailure } from "./replay.js"

/**
 * The score of the operator tasks: score.json holds each task's line, "passes" or the failure it
 * is expected to end in today (`ExpectedFailure`), the step and a text of its message, and why.
 * `pnpm lint:ratchets` holds the file to its merge base (scripts/operator-task-score.mjs): no task
 * leaves it and no expected failure joins it, so a change of the tools (a consolidation, a rename)
 * keeps or raises the number of tasks that pass. A task whose fix lands passes and fails its line
 * here until the line says "passes".
 */

export interface ExpectedFailure {
  readonly failsAt: number
  /** A text of the failure's message. */
  readonly failure: string
  readonly reason: string
}

export type Line = "passes" | ExpectedFailure

export const SCORE_FILE = path.join(import.meta.dirname, "score.json")

/** Each task's line, by its id. */
export function readScore(file = SCORE_FILE): Readonly<Record<string, Line>> {
  const lines = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, Line>
  return Object.fromEntries(Object.entries(lines).filter(([id]) => !id.startsWith("$")))
}

/** Holds a replay's outcome to the task's line: it passes, or it fails as its line expects. */
export function expectScored(line: Line | undefined, id: string, outcome: StepFailure | undefined) {
  if (line === undefined) throw new Error(`${id} has no line in score.json: add it`)
  if (line === "passes") {
    expect(outcome?.message, `${id} passed before: this change lowers the score`).toBeUndefined()
    return
  }
  if (outcome === undefined) {
    throw new Error(`${id} passes now (${line.reason}): its line in score.json says "passes"`)
  }
  const failed = { failsAt: outcome.step, failure: outcome.message.includes(line.failure) }
  expect(failed, `${id} fails otherwise than its line expects: ${outcome.message}`).toEqual({
    failsAt: line.failsAt,
    failure: true,
  })
}
