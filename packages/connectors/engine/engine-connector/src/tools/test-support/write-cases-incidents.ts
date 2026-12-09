/**
 * `engine_retry_incident` on a Camunda 7 engine (#842 S5): the retries of the incident's job or
 * external task set to 1, as the C7 adapter's port sets them (`rest-engine-writer.ts`), a copy in a
 * calling instance retrying its root cause. Its refusals, which send no write, and its cluster
 * branch are `retry-incident.test.ts`'s.
 */
import type { WriteCase } from "./write-cases.js"

/** An open incident of `type` whose configuration names `target`, its own root cause. */
const incident = (id: string, incidentType: string, configuration: string, root = id) => ({
  body: { id, incidentType, configuration, rootCauseIncidentId: root, processInstanceId: "pi-1" },
})

export const INCIDENT_WRITE_CASES: WriteCase[] = [
  {
    toolName: "engine_retry_incident",
    title: "a failed job's incident sets the job's retries to 1",
    args: { incidentId: "inc-1" },
    routes: { "GET /incident/inc-1": incident("inc-1", "failedJob", "job-1") },
    wire: [
      { method: "GET", path: "/incident/inc-1" },
      { method: "PUT", path: "/job/job-1/retries", body: { retries: 1 } },
    ],
    result: { success: true, incidentId: "inc-1", jobId: "job-1", retries: 1 },
  },
  {
    toolName: "engine_retry_incident",
    title: "a failed external task's incident sets the task's retries to 1",
    args: { incidentId: "inc-2" },
    routes: { "GET /incident/inc-2": incident("inc-2", "failedExternalTask", "ext-1") },
    wire: [
      { method: "GET", path: "/incident/inc-2" },
      { method: "PUT", path: "/external-task/ext-1/retries", body: { retries: 1 } },
    ],
    result: { success: true, incidentId: "inc-2", externalTaskId: "ext-1", retries: 1 },
  },
  {
    toolName: "engine_retry_incident",
    title: "a copy in a calling instance retries its root cause's job",
    args: { incidentId: "copy-1" },
    routes: {
      // A call activity's copy names no job: its configuration is the root cause's id.
      "GET /incident/copy-1": incident("copy-1", "failedJob", "root-1", "root-1"),
      "GET /incident/root-1": incident("root-1", "failedJob", "job-9"),
    },
    wire: [
      { method: "GET", path: "/incident/copy-1" },
      { method: "GET", path: "/incident/root-1" },
      { method: "PUT", path: "/job/job-9/retries", body: { retries: 1 } },
    ],
    result: {
      success: true,
      incidentId: "copy-1",
      rootCauseIncidentId: "root-1",
      jobId: "job-9",
      retries: 1,
    },
  },
]
