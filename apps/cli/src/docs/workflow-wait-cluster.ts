/**
 * What `pulse wait` does on a Camunda 8 cluster (#963), the cluster part of its entry in
 * WORKFLOW_DOCS (workflow.ts): `--help` and `describe wait` show it beside Camunda 7's. Pure.
 */

import type { ClusterDoc } from "./workflow-doc.js"

export const CLUSTER_WAIT_DOC: ClusterDoc = {
  description:
    "On a Camunda 8 cluster (flavor camunda8) it needs --until with ended, incident or activity:<id>, any of them ends the wait; activity:<id> holds once the instance or one it called entered the activity, also if it left it again or has an open incident. There is no idle and no task: the cluster's jobs wait for workers and it answers as exported, so an open task may be done already. The instance is the id or --business-key, which --process-definition-key (a BPMN process id) narrows. A business key used before selects the earlier instance until the new one is exported and is a usage error that lists both from then on: wait for the id. --latest, --execute-jobs and --batch are usage errors. What the lag of the export can fake counts only once it was shown for 10 s, or at --wait-timeout: an id or business key the cluster does not know, an open incident and an end before the activity; so INCIDENT comes 10 s later than on Camunda 7, and a wait right after a start finds its instance. An activity no process of the instance has is a usage error after 10 s where the cluster tells every process it calls, else the wait times out. WAIT_TIMEOUT says what the cluster showed, the condition may hold by now. It prints the view of pulse inspect, which may lag behind the condition: where a task or job key is missing, pulse inspect reads it again. --dry-run shows the requests of the first look that no answer shapes.",
  requests:
    "GET /v2/topology, with --business-key the selection as pulse inspect selects, then per poll (after 0, 250, 500, 1000 ms, then every 2 s) POST /v2/process-instances/search for the instance, with --until activity:<id> also for those it called (one per level, 1,000 instances at most) and for one that entered the activity, once after 10 s the BPMN of those processes (GET /v2/process-definitions/{key}/xml and POST /v2/process-definitions/search); at the end the requests of pulse inspect, again for up to 10 s while they do not show the instance, its end or, after an activity, a wait",
}
