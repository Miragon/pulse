/**
 * c8-core's recorded status engine (`C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9,
 * recorded with the reads of the cockpit's routes beside the model's and the web app's,
 * c8-cockpit-reads.test-support.ts) served on loopback and read over the server's own Camunda 8 wire
 * at the recording's instant, for the numbers tests of the cockpit's routes on a cluster. `answers`
 * changes the recording's answers first: `capped` answers a search as a cluster that stopped
 * counting past it (Elasticsearch past 10,000), so a count it gives is a lower bound on every
 * surface that shows it.
 */

import { vi } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import {
  type RecordedAnswer,
  type RecordedEngine,
  startRecordedEngine,
} from "@miragon/pulse-http/testing/loopback"
import { c8StatusServer } from "../../lib/core-adapter/c8-status.test-support.js"

/** The engines a test started, which `closeRecordedClusters` closes. */
const started: RecordedEngine[] = []

/** The clock held at the recording's instant, as the recording read. */
export function atRecordedInstant(): void {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_STATUS_ENGINE.asOf) })
}

/** The clock let go and every engine a test started closed. */
export async function closeRecordedClusters(): Promise<void> {
  vi.useRealTimers()
  await Promise.all(started.splice(0).map((engine) => engine.close()))
}

type Answers = (recording: readonly RecordedAnswer[]) => readonly RecordedAnswer[]

/**
 * The server over the recorded cluster, its answers changed by `answers` first: the engine, a tool
 * or feed's decoded result, which throws where the call failed, and a server judging at another
 * threshold.
 */
export async function bootRecordedCluster(answers: Answers = (all) => all) {
  const engine = await startRecordedEngine(answers(C8_STATUS_ENGINE.answers))
  started.push(engine)
  const url = `${engine.origin}/v2`
  const { read } = c8StatusServer(C8_STATUS_ENGINE.engine, url)
  /** A server of its own over the same answers, critical from `criticalIncidents`. */
  const judgingAt = (criticalIncidents: number) =>
    c8StatusServer(C8_STATUS_ENGINE.engine, url, criticalIncidents)
  return { engine, read, judgingAt }
}

/** The filter a recorded search asks with; none for a request without one. */
export const filterOf = (recorded: RecordedAnswer): Readonly<Record<string, unknown>> =>
  (recorded.body as { readonly filter?: Record<string, unknown> } | undefined)?.filter ?? {}

/**
 * The recording's answers, each search `matches` names answered as a cluster answers one it
 * stopped counting: its total at least the one it gives (`hasMoreTotalItems`).
 */
export function capped(matches: (recorded: RecordedAnswer) => boolean): Answers {
  return (answers) =>
    answers.map((recorded) => {
      if (!matches(recorded) || !("answer" in recorded)) return recorded
      const answer = recorded.answer as { readonly page: Record<string, unknown> }
      return {
        ...recorded,
        answer: { ...answer, page: { ...answer.page, hasMoreTotalItems: true } },
      }
    })
}
