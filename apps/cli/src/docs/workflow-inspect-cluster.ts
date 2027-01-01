/**
 * What `pulse inspect` does on a Camunda 8 cluster (#963), the cluster part of its entry in
 * WORKFLOW_DOCS (workflow.ts): `--help` and `describe inspect` show it beside Camunda 7's. Pure.
 */

import type { ClusterDoc } from "./workflow-doc.js"

export const CLUSTER_INSPECT_DOC: ClusterDoc = {
  description:
    "On a Camunda 8 cluster (flavor camunda8) it reads what the MCP server's engine_inspect_process_instance reads, every list whole: where the instance and those it called wait (a job for a worker is a workerTask, its key the jobId), the open incidents of its tree with their root cause, the running instances it called and its own variables. The id is the instance's key, another id a usage error; --process-definition-key names a BPMN process id. A business key selects the instance that no other match called, since the called instances carry it too. It reads the state as exported, so a new instance, wait or incident may show on a later run only, one that just ended may still read as ACTIVE, and --latest right after a start may still show the instance before. An incident's message is its first line; --stacktrace adds the whole text (200 lines at most) where it says more. What only Camunda 7 reads is null or left out and named in unread, an ended instance has no children, and a list the cluster read in part (beyond 50 called instances, 200 incidents, 1,000 variables or 10,000 steps) is named in truncated. A long value the cluster cut is {value, truncated: true}. --no-variables and a missing --history only leave the variables and the path out of the answer: both are read all the same, so the login must be allowed to read them. next names only what runs on a cluster. --dry-run shows the requests no answer shapes.",
  requests:
    "GET /v2/topology, with filters the selection (POST /v2/process-instances/search for the running and the ended ones, with --latest for the most recently started, the callers of matches another instance called and, where the cluster holds more matches and that leaves it open, the newest 1,000), GET /v2/process-instances/{key}, the instances it called (POST /v2/process-instances/search, one per level), of each its active elements, jobs, user tasks and message subscriptions (POST /v2/element-instances/search, /v2/jobs/search, /v2/user-tasks/search and /v2/message-subscriptions/search, for any other wait GET /v2/process-definitions/{key}/xml), then the path (POST /v2/element-instances/search), the variables (POST /v2/variables/search) and the open incidents of the tree (POST /v2/incidents/search)",
}
