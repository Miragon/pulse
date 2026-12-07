import { TENANTS } from "./medium-c8-processes.js"
import type { MediumCluster } from "./medium-c8-world.js"

/** The model's open user tasks of the whole cluster (#841 U6). */
const SCREEN_TASKS = { screen: "tasks" }

/** A call by its name in the golden, and its arguments. */
type Call = readonly [string, Record<string, unknown>]

/**
 * The calls of the model's tasks screen (slice U6 of #841) the request-count golden of Camunda 8
 * counts (request-counts-c8.golden.test.ts) on the default cluster `cluster`, each by its name in
 * the golden: the whole cluster's first page, a later page after its cursor on the same server, a
 * process's in the tenant its key names, shipping's in eu on the capped cluster, the latest
 * version of process-28 at its review, the instance n=0 of that version, which waits there, and
 * the feed. Each reads its page and its count, and both read the open job-worker user tasks of the
 * scope beside, which the world holds none of; the whole cluster counts its open tasks past 10,000.
 */
export function taskCalls(cluster: MediumCluster): readonly Call[] {
  const [latest] = cluster.versionsOf("process-28")
  const review = cluster.keyOf({ version: latest, n: 0, ended: false })
  const version = cluster.definitionKeyOf(latest)
  return [
    ["engine_get_screen:tasks", SCREEN_TASKS],
    ["engine_get_screen:tasks-later", SCREEN_TASKS],
    ["engine_get_screen:tasks-process", { ...SCREEN_TASKS, processDefinitionKey: "process-28" }],
    [
      "engine_get_screen:tasks-tenant",
      { ...SCREEN_TASKS, engine: "prod-3", processDefinitionKey: "shipping", tenantId: TENANTS.eu },
    ],
    [
      "engine_get_screen:tasks-version",
      { ...SCREEN_TASKS, processDefinitionId: version, activityId: "review" },
    ],
    ["engine_get_screen:tasks-instance", { ...SCREEN_TASKS, processInstanceId: review }],
    ["engine_screen_tasks_data", {}],
  ]
}

/** The later page of the tasks, counted after the first page whose cursor it continues. */
export const TASK_AFTER_FIRST: Readonly<Record<string, Call>> = {
  "engine_get_screen:tasks-later": ["engine_get_screen", SCREEN_TASKS],
}
