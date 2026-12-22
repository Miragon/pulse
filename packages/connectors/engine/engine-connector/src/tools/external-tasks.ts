import {
  listExternalTasksInput,
  setExternalTaskRetriesInput,
  fetchAndLockInput,
  completeExternalTaskInput,
  handleExternalTaskFailureInput,
} from "../schemas/index.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { complementaryFlags, engineSorting, toEngineVariables } from "@miragon/pulse-c7-core"
import {
  getExternalTasks,
  getExternalTasksCount,
  setExternalTaskResourceRetries,
  fetchAndLock,
  completeExternalTaskResource,
  handleFailure,
} from "@miragon/pulse-c7-client/sdk"
import { paginatedListOutput, toPaginatedList } from "../lib/mcp/pagination.js"
import { engineParamShape, withEngine } from "../lib/engine/with-engine.js"

export function registerExternalTaskTools(register: EngineToolRegistrar) {
  register({
    name: "engine_list_external_tasks",
    category: "external-tasks",
    description:
      "List external tasks (service-task work handed to external workers). Read-only: it never locks, completes or fails a task " +
      "(noRetriesLeft finds the failed ones; where the toolset allows engine writes, setting their retries " +
      "hands them back to their workers).",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    dialects: ["c7"],
    inputSchema: { ...listExternalTasksInput.shape, ...engineParamShape },
    outputSchema: paginatedListOutput,
    handler: withEngine(async (client, args) => {
      const filters = {
        topicName: args.topicName,
        workerId: args.workerId,
        ...complementaryFlags(args, "locked", "notLocked"),
        ...complementaryFlags(args, "withRetriesLeft", "noRetriesLeft"),
        processInstanceId: args.processInstanceId,
        processDefinitionKey: args.processDefinitionKey,
        activityId: args.activityId,
      }
      const [items, count] = await Promise.all([
        getExternalTasks({
          client,
          query: {
            ...filters,
            firstResult: args.firstResult,
            maxResults: args.maxResults,
            ...engineSorting(args),
          },
        }),
        getExternalTasksCount({ client, query: filters }),
      ])
      return toPaginatedList(items, count, args.firstResult)
    }),
  })

  // Never acts AS the worker, so it stays in operations.
  register({
    name: "engine_set_external_task_retries",
    category: "external-tasks",
    description:
      "Set the retries of an external task. Retries > 0 hand a failed task back to its workers and clear its " +
      "failedExternalTask incident (engine_resolve_incident cannot resolve that incident type); 0 raises an incident. " +
      "Never locks, completes or fails the task itself.",
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["externalTaskId"] },
    inputSchema: { ...setExternalTaskRetriesInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) => {
      await setExternalTaskResourceRetries({
        client,
        path: { id: args.externalTaskId },
        body: { retries: args.retries },
      })
      return { success: true, externalTaskId: args.externalTaskId, retries: args.retries }
    }),
  })

  // Admin-only below: these act on a task as if they were the production worker.

  register({
    name: "engine_fetch_and_lock",
    category: "external-tasks",
    description:
      "External-task WORKER protocol: fetch and lock external tasks for the given worker id. Locked tasks are withheld " +
      "from the production workers until the lock expires (default 5 minutes) or the task is completed or failed; " +
      "there is no unlock. To inspect external tasks without locking them, use engine_list_external_tasks.",
    annotations: { destructiveHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["workerId", { list: "topics", by: ["topicName"] }] },
    plan: { requests: () => [{ method: "POST", path: "/external-task/fetchAndLock" }] },
    inputSchema: { ...fetchAndLockInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) =>
      fetchAndLock({
        client,
        body: {
          workerId: args.workerId,
          maxTasks: args.maxTasks,
          topics: args.topics,
        },
      }),
    ),
  })

  register({
    name: "engine_complete_external_task",
    category: "external-tasks",
    description:
      "External-task WORKER protocol: complete an external task that was previously fetched and locked by the given " +
      "worker, optionally setting variables. The process continues as if the worker had done the work.",
    annotations: { destructiveHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["externalTaskId", "workerId"] },
    plan: {
      requests: (args) => [
        { method: "POST", path: `/external-task/${args.externalTaskId}/complete` },
      ],
    },
    inputSchema: { ...completeExternalTaskInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) => {
      await completeExternalTaskResource({
        client,
        path: { id: args.externalTaskId },
        body: {
          workerId: args.workerId,
          variables: toEngineVariables(args.variables),
        },
      })
      return { success: true, externalTaskId: args.externalTaskId }
    }),
  })

  register({
    name: "engine_handle_external_task_failure",
    category: "external-tasks",
    description:
      "External-task WORKER protocol: report a failure for an external task locked by the given worker. Sets the error " +
      "message, the REQUIRED remaining retries and the retry timeout; retries = 0 raises an incident at once.",
    annotations: { destructiveHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["externalTaskId", "workerId"] },
    plan: {
      requests: (args) => [
        { method: "POST", path: `/external-task/${args.externalTaskId}/failure` },
      ],
    },
    inputSchema: { ...handleExternalTaskFailureInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) => {
      await handleFailure({
        client,
        path: { id: args.externalTaskId },
        body: {
          workerId: args.workerId,
          errorMessage: args.errorMessage,
          errorDetails: args.errorDetails,
          retries: args.retries,
          retryTimeout: args.retryTimeout,
        },
      })
      return { success: true, externalTaskId: args.externalTaskId }
    }),
  })
}
