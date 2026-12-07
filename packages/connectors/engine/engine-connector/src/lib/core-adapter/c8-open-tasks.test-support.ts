/**
 * A cluster's open user tasks per element on the MCP server's Camunda 8 suite
 * (c8-runtime.engine.test.ts, #841 U3), read through `engine_activity_counts` as the model calls
 * it, on c8-core's `pulse-refund` (world/job-worker-task.bpmn): one instance waits at its Camunda
 * user task and at its two job-worker user tasks, which the cluster's task search never lists and
 * c8-core counts from their jobs (U2). Each element counts its one task, the Camunda user task with
 * the oldest's creation as the cluster lists it, a job-worker one without (unknown), and the
 * elements sum to the contract's count of the process's open user tasks, which
 * `engine_process_stats` and `engine_status` of its key give too (#841 U4), and `engine_status` of
 * the whole cluster the contract's count of the cluster's, once its floor of 30 s reads it anew
 * after the instance started. It deploys and starts
 * what it reads itself, after every other read of the world, since `pulse-refund` is a process of
 * its own whose jobs the world's job reads would count. The world's tasks at pulse-order's review
 * are c8-activity-counts.test-support.ts's.
 */

import fs from "node:fs"
import type { C8SeedEngine } from "@miragon/pulse-c8-core/testing"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { expect } from "vitest"
import type { ActivityCountsData } from "../../data/activity-counts-data.js"
import type { ProcessStatsData } from "../../data/process-stats-data.js"
import { ENGINE_ACTIVITY_COUNTS, ENGINE_PROCESS_STATS, ENGINE_STATUS } from "../../tool-names.js"
import { type ClusterRead, openTasksOf } from "./c8-activity-counts.test-support.js"

const REFUND = "pulse-refund"
const CHECK = "Activity_CheckRefund"
const JOB_WORKER_TASKS = ["Activity_ApproveRefund", "Activity_RecordRefund"]
const BOUNDARY = "pulse-c8-refund"
const SETTLED_WITHIN_MS = 120_000

/** The JSON a seed request answers, or its failure. */
async function seedCall<Body>(
  engine: C8SeedEngine,
  path: string,
  headers: Record<string, string>,
  body: string,
): Promise<Body> {
  const answer = await engine.send(`${engine.url}${path}`, { method: "POST", headers, body })
  const text = await answer.text()
  if (!answer.ok) throw new Error(`POST ${path}: HTTP ${answer.status} ${text}`)
  return JSON.parse(text) as Body
}

/** Deploys c8-core's `pulse-refund` in the default tenant and starts it once: its version's key. */
async function startRefund(engine: C8SeedEngine): Promise<string> {
  const file = new URL("../../../../../c8/c8-core/world/job-worker-task.bpmn", import.meta.url)
  const form = [
    `--${BOUNDARY}`,
    'Content-Disposition: form-data; name="resources"; filename="job-worker-task.bpmn"',
    "Content-Type: application/xml",
    "",
    fs.readFileSync(file, "utf8"),
    `--${BOUNDARY}`,
    'Content-Disposition: form-data; name="tenantId"',
    "",
    "<default>",
    `--${BOUNDARY}--`,
    "",
  ].join("\r\n")
  const multipart = { "Content-Type": `multipart/form-data; boundary=${BOUNDARY}` }
  const deployed = await seedCall<{
    deployments: Array<{ processDefinition: { processDefinitionKey: string } }>
  }>(engine, "/deployments", multipart, form)
  const definition = deployed.deployments[0]?.processDefinition.processDefinitionKey ?? ""
  await seedCall(
    engine,
    "/process-instances",
    { "Content-Type": "application/json" },
    JSON.stringify({ processDefinitionKey: definition, tenantId: "<default>" }),
  )
  return definition
}

/** What `read` answers once it is defined, polled until the cluster exported it. */
async function until<Result>(what: string, read: () => Promise<Result | undefined>) {
  const deadline = Date.now() + SETTLED_WITHIN_MS
  for (;;) {
    const result = await read().catch(() => undefined)
    if (result !== undefined) return result
    if (Date.now() > deadline) throw new Error(`the cluster did not show ${what}`)
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
}

/** Whether the cluster exported the instance's three open tasks and three running tokens. */
async function exported(runtime: ProcessRuntime, definition: string) {
  const [{ count }, statistics] = await Promise.all([
    runtime.countOpenTasks({ bpmnProcessId: BpmnProcessId(REFUND), tenantId: null }),
    runtime.getElementStatistics(DefinitionId(definition)),
  ])
  return count === 3 && statistics.filter(({ active }) => active > 0).length === 3
    ? true
    : undefined
}

/** A cluster's status as it counts the open user tasks. */
interface StatusTasks {
  readonly tasks: { readonly open: number; readonly openAtLeast?: true } | null
}

/**
 * The process's open user tasks on `engine_process_stats` and on `engine_status` of its key, each
 * `count`, and the cluster's on `engine_status` of the whole cluster, the contract's count of them,
 * once the status's floor reads it anew.
 */
async function processAndCluster(read: ClusterRead, runtime: ProcessRuntime, count: number) {
  const [stats, byKey] = await Promise.all([
    read<ProcessStatsData>(ENGINE_PROCESS_STATS, { processDefinitionKey: REFUND, bucket: "day" }),
    read<StatusTasks>(ENGINE_STATUS, { processDefinitionKeyIn: [REFUND] }),
  ])
  expect(stats.now.openTasks).toBe(count)
  expect(byKey.tasks).toEqual({ open: count })
  const cluster = await runtime.countOpenTasks({})
  expect(cluster.count).toBeGreaterThanOrEqual(count)
  await until("the cluster's open user tasks on engine_status", async () => {
    const status = await read<StatusTasks>(ENGINE_STATUS, {})
    return status.tasks?.open === cluster.count ? true : undefined
  })
}

/**
 * The refund's elements each count their one open task, the Camunda user task with the oldest's
 * creation as the cluster lists it, each job-worker user task without, the process's sum the
 * contract's count, which its numbers and status give too, and the cluster's status the cluster's.
 */
export async function openTasksOfCluster(
  read: ClusterRead,
  runtime: ProcessRuntime,
  seed: C8SeedEngine,
): Promise<void> {
  const definition = await startRefund(seed)
  await until("the refund's three tasks", () => exported(runtime, definition))
  // The engine's processes name the refund once their floor of 30 s reads it anew.
  const counts = await until("the refund among the engine's processes", () =>
    read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, { processDefinitionKey: REFUND }),
  )
  const listed = await runtime.searchOpenTasks(
    { bpmnProcessId: BpmnProcessId(REFUND), elementId: ElementId(CHECK) },
    { limit: 10 },
  )
  expect(listed.items).toHaveLength(1)
  expect(openTasksOf(counts)).toEqual({
    [CHECK]: [1, listed.items[0]?.createdAt],
    ...Object.fromEntries(JOB_WORKER_TASKS.map((elementId) => [elementId, [1, null]])),
  })
  const process = await runtime.countOpenTasks({ bpmnProcessId: BpmnProcessId(REFUND) })
  const summed = counts.activities.reduce((sum, { openTasks }) => sum + (openTasks ?? NaN), 0)
  expect(summed).toBe(process.count)
  await processAndCluster(read, runtime, summed)
}
