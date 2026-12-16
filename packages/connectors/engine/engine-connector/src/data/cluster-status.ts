/**
 * `engine_status` on a Camunda 8 cluster (owner decisions Q1 and Q2 of #767, slice B6): the keys of
 * Camunda 7's status (`engineStatusForModel`, c7-core's `StatusData`), so the model reads one key
 * set on either dialect while c7-core and the CLI's Camunda 7 status stay as they are. c8-core
 * builds it (`ClusterStatus`, #841 J1, through `readClusterStatus`), so the server and the CLI's
 * `pulse status` (#841 L4) write a cluster's status once: what the cluster says it is, timed; the
 * one judgement the verdict feed answers too; the processes with instances or incidents, the named
 * ones whatever they hold; the incident groups by process and cause; the findings in c7-core's
 * words; `null` for what only Camunda 7 reads, each named in `unread`; and the scan's cut in
 * `truncated`. The server hands it its reads and keeps what is its own:
 *
 * - its floors: the processes of the whole cluster are the engine screen's list
 *   (`readEngineProcesses`), those read past the cluster's cap of 10,000 rows a lower bound where
 *   that list stops at it, with the cluster's own count of its open incidents, which the total and
 *   the verdict then take, and with `processDefinitionKeyIn` (BPMN process ids on a cluster) the
 *   named processes' alone (cluster-status-processes.ts, owner decision 26 of #841); the newest
 *   incidents are the scan the web app's verdict shares (`scanClusterIncidents`), of the whole
 *   cluster or of each named process, those of a version the cluster no longer answers grouped
 *   under their process (decision 25); each on its floor of 30 s, so a process counts at least
 *   the incidents scanned of it whichever read is the newer;
 * - the count of each process's jobs without retries (#841 J5), which c8-core asks for each row
 *   with an instance with incident or an open incident, on its floor of 30 s per engine and process
 *   for every caller (data/contract/job-counts.ts), so where a row and the overview's row of the
 *   process both read a count, it is the same one;
 * - the count of the cluster's open user tasks (#841 U4), which c8-core asks of the whole cluster,
 *   or of each named key as `engine_process_stats` counts it, what the cluster lists of a tenant
 *   whose versions run nothing and of a key without a row, null where decision 13 says unknown
 *   (#941 call 2), and sums, on their floors of 30 s per engine for every caller
 *   (data/contract/task-counts.ts);
 * - the call's one runtime, which every read of the call reads through;
 * - the row cut: every list cut as Camunda 7's is (`MAX_STATUS_ROWS`), each cut named in
 *   `truncated` after the scan's; c8-core counts the jobs of the rows shown alone (`shownRows`),
 *   so a cut row costs no count;
 * - `statusRule`, how the status comes about (`clusterStatusRule`).
 */

import type { VerdictThresholds } from "@miragon/pulse-engine-core"
import {
  clusterStatusRule,
  type EngineStatusArgs,
  MAX_STATUS_ROWS,
} from "../lib/core-adapter/composites.js"
import { readClusterStatus } from "../lib/engine/cluster-judgement.js"
import { runtimeOf } from "../lib/engine/engine-runtime.js"
import type { ResolvedContractEngine } from "../lib/engine/resolve-engine.js"
import { scanClusterIncidents } from "./cluster-incident-scan.js"
import { statusProcessesOf } from "./cluster-status-processes.js"
import { countFailedJobs } from "./contract/job-counts.js"
import { countKeyOpenTasks, countOpenTasks } from "./contract/task-counts.js"
import { readEngineProcesses } from "./screens/engine-screen-data.js"

/** The first `MAX_STATUS_ROWS` rows; a cut is named in `notes`. */
function firstRows<T>(rows: readonly T[], label: string, notes: string[]): readonly T[] {
  if (rows.length <= MAX_STATUS_ROWS) return rows
  notes.push(`${label}: ${MAX_STATUS_ROWS} of ${rows.length} shown`)
  return rows.slice(0, MAX_STATUS_ROWS)
}

/** The status of the cluster `engine`, by the verdict's thresholds. */
export async function clusterStatusForModel(
  engine: ResolvedContractEngine,
  args: EngineStatusArgs,
  thresholds: VerdictThresholds,
) {
  const runtime = runtimeOf(engine)
  const processes = statusProcessesOf(engine, runtime)
  const status = await readClusterStatus(
    {
      runtime,
      definitions: () =>
        readEngineProcesses(engine, { runtime }).then(({ definitions }) => definitions),
      ...(processes === undefined ? {} : { processes }),
      scan: (bpmnProcessId) =>
        scanClusterIncidents(
          engine,
          bpmnProcessId === undefined ? { runtime } : { bpmnProcessId, runtime },
        ),
      countJobs: (filter) => countFailedJobs({ engine, runtime }, filter),
      countTasks: (filter) => countOpenTasks({ engine, runtime }, filter),
      countProcessTasks: (named) => countKeyOpenTasks({ engine, runtime }, named),
    },
    { keys: args.processDefinitionKeyIn ?? [], thresholds, shownRows: MAX_STATUS_ROWS },
  )
  const notes = [...(status.truncated ?? [])]
  const incidents = firstRows(status.incidents, "incident groups", notes)
  const definitions = firstRows(status.definitions, "definitions", notes)
  return {
    ...status,
    engine: { id: engine.engineId, ...status.engine },
    definitions,
    incidents,
    ...(notes.length > 0 ? { truncated: notes } : {}),
    statusRule: clusterStatusRule(thresholds),
  }
}
