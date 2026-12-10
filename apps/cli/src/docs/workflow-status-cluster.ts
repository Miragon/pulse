/**
 * What `pulse status` does on a Camunda 8 cluster (#841 L4), the cluster part of its entry in
 * WORKFLOW_DOCS (workflow.ts): `--help` and `describe status` show it beside Camunda 7's. Pure.
 */

import type { ClusterDoc } from "./workflow-doc.js"

export const CLUSTER_STATUS_DOC: ClusterDoc = {
  description:
    "On a Camunda 8 cluster (flavor camunda8) it reads the status the MCP server's engine_status gives, by the same rules and the default thresholds (critical from 50 open root incidents or 25 of one cause; a server may set others): the processes with instances or incidents and the named ones, each with its jobs without retries, the newest 1,000 open incidents grouped by process and cause (element, type and masked message) with their root cause, those of a version the cluster no longer answers among them, and the open user tasks. It reads the state as exported, so a new incident may show on a later run only. A count is exact, a lower bound (atLeast) or unknown (null); past 10,000 processes it lists those it read (definitionsAtLeast) and takes its total and verdict from the cluster's count of its open incidents, and a status of named processes reads only theirs. What only Camunda 7 reads (external tasks, the job executor's jobs, batches, every open incident and the copies) is null and named in unread. Where the cluster lists no process to the client the status is null and --fail-on fails (exit 9). --process-definition-key names BPMN process ids; --stale-after is a usage error. --dry-run shows the requests no answer shapes.",
  requests:
    "GET /v2/topology, then the processes (POST /v2/process-definitions/search and /v2/process-definitions/statistics/process-instances; of each named one its versions and /v2/process-definitions/statistics/process-instances-by-version), the newest open incidents (POST /v2/incidents/search, 100 a page, 1,000 at most; past 10,000 processes also their count, a search of no row) and from their answers each process's incidents and the versions they name, each process's jobs without retries (POST /v2/jobs/search) and the open user tasks (POST /v2/user-tasks/search and /v2/jobs/search)",
}
