/**
 * The CLI's half of the recording of c8-core's recorded status engine (#841 L4): a cluster's status
 * read as `pulse status` reads it, so the recording keeps every answer the CLI's numbers test
 * replays (apps/cli/src/cli/status-world-c8.numbers.test.ts), which then writes what the CLI
 * prints (`cliStatus`, `cliStatusByKey`). The CLI keeps no floor: it reads c8-core's
 * `ClusterStatus` over the runtime's own reads (`StatusReads`), on one runtime whose reads share
 * one call (`currentCall`) for the run, judged by c7-core's thresholds and their sentence, the
 * first 10 incident groups with a finding; so does this read, over the server's wire (the requests
 * are c8-core's, whichever wire sends them), once of the whole cluster and once of the named
 * processes.
 * Apps share no code, so the read stands here beside the server's (c8-status.record.test.ts), and
 * the CLI's numbers test fails on a request of the CLI's this read did not ask.
 */

import { criticalIncidentsRule, DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { C8Runtime, ClusterStatus, StatusReads } from "@miragon/pulse-c8-core"
import { createC8Connection } from "../engine/c8-connection.js"
import { c8WordsOf } from "../engine/c8-errors.js"

/** The incident groups `pulse status` judges by default (`--max-groups`). */
const MAX_GROUPS = 10

/** The status of the cluster `engine` at `url` (its REST root) as `pulse status` reads it. */
function readOnce(engine: string, url: string, keys: readonly string[]) {
  const connection = createC8Connection({ id: engine, baseUrl: url }, { type: "none" })
  const run = {}
  const runtime = C8Runtime.over(connection.transport(), {
    wordsOf: c8WordsOf(connection),
    currentCall: () => run,
  })
  return ClusterStatus.read(
    StatusReads.over(runtime),
    { keys, thresholds: DEFAULT_VERDICT_THRESHOLDS },
    {
      criticalRule: criticalIncidentsRule,
      maxGroups: MAX_GROUPS,
      cutMessage: (message) => message,
    },
  )
}

/** Reads the cluster `engine` at `url` as `pulse status` and `pulse status` of `byKey` do. */
export async function readAsPulseStatus(
  engine: string,
  url: string,
  byKey: readonly string[],
): Promise<void> {
  await readOnce(engine, url, [])
  await readOnce(engine, url, byKey)
}
