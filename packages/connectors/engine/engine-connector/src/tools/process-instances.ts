import {
  startProcessInstanceInput,
  listProcessInstancesInput,
  inspectProcessInstanceInput,
  getActivityInstanceTreeInput,
  deleteProcessInstanceInput,
  modifyProcessInstanceInput,
  getProcessInstanceVariablesInput,
  setProcessInstanceVariableInput,
  setProcessInstanceSuspensionInput,
} from "../schemas/index.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { readProcessInstanceVariables } from "@miragon/pulse-c7-client"
import {
  complementaryFlags,
  engineLike,
  engineSorting,
  toEngineVariable,
  toEngineVariables,
  withIncidentBody,
} from "@miragon/pulse-c7-core"
import {
  startProcessInstanceByKey,
  getProcessInstances,
  getProcessInstancesCount,
  deleteProcessInstance,
  modifyProcessInstance,
  getActivityInstanceTree,
  setProcessInstanceVariable,
  updateSuspensionStateById,
} from "@miragon/pulse-c7-client/sdk"
import { clusterInspectForModel } from "../data/cluster-inspect.js"
import { clusterVariablesForModel } from "../data/cluster-variables.js"
import { inspectForModel } from "../lib/core-adapter/composites.js"
import { paginatedListOutput, toPaginatedList } from "../lib/mcp/pagination.js"
import { CUT_VALUE_WRITE_RULE, variableRead } from "../lib/mcp/variable-truncation.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { engineParamShape, withEngine } from "../lib/engine/with-engine.js"
import {
  ENGINE_GET_PROCESS_INSTANCE_VARIABLES,
  ENGINE_INSPECT_PROCESS_INSTANCE,
} from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"
import { registerCancelInstanceTool } from "./cancel-instance.js"
import { registerChangeVariableTool } from "./change-variable.js"

function registerStartProcessInstance(register: EngineToolRegistrar) {
  register({
    name: "engine_start_process_instance",
    category: "process-instances",
    description:
      "Start a new process instance by process definition key. Optionally set a business key and initial variables.",
    annotations: { destructiveHint: false, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["processDefinitionKey"] },
    inputSchema: { ...startProcessInstanceInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) =>
      startProcessInstanceByKey({
        client,
        path: { key: args.processDefinitionKey },
        body: {
          businessKey: args.businessKey,
          variables: toEngineVariables(args.variables),
        },
      }),
    ),
  })
}

function registerListProcessInstances(register: EngineToolRegistrar) {
  register({
    name: "engine_list_process_instances",
    category: "process-instances",
    description: "List running process instances.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    dialects: ["c7"],
    inputSchema: { ...listProcessInstancesInput.shape, ...engineParamShape },
    outputSchema: paginatedListOutput,
    handler: withEngine(async (client, args) => {
      const filters = {
        processDefinitionKey: args.processDefinitionKey,
        businessKey: args.businessKey,
        businessKeyLike: engineLike(args.businessKeyLike),
        ...complementaryFlags(args, "active", "suspended"),
        ...withIncidentBody(args.withIncidents),
      }
      const [items, count] = await Promise.all([
        getProcessInstances({
          client,
          query: {
            ...filters,
            firstResult: args.firstResult,
            maxResults: args.maxResults,
            ...engineSorting(args),
          },
        }),
        getProcessInstancesCount({ client, query: filters }),
      ])
      return toPaginatedList(items, count, args.firstResult)
    }),
  })
}

/**
 * Camunda 7's inspection over c7-core (`inspectForModel`), a Camunda 8 cluster's with the same
 * keys over the engine contract (`clusterInspectForModel`, #841 M1), dispatched as `engine_status`.
 */
function registerInspectProcessInstance(register: EngineToolRegistrar) {
  register({
    name: ENGINE_INSPECT_PROCESS_INSTANCE,
    category: "process-instances",
    description:
      "Where one process instance waits and why, running or ended: root-cause incidents, called " +
      "instances. Select by processInstanceId, businessKey or processDefinitionKey.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    dialects: EVERY_DIALECT,
    inputSchema: { ...inspectProcessInstanceInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      if ("client" in engine) return inspectForModel(engine.client, args, engine.engineId)
      return clusterInspectForModel(engine, args)
    },
  })
}

function registerGetActivityInstanceTree(register: EngineToolRegistrar) {
  register({
    name: "engine_get_activity_instance_tree",
    category: "process-instances",
    description:
      "Get the activity instance tree of a running process instance. Shows which activities are currently active.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    dialects: ["c7"],
    inputSchema: { ...getActivityInstanceTreeInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) =>
      getActivityInstanceTree({ client, path: { id: args.processInstanceId } }),
    ),
  })
}

/** The skip flags a cancel was given, as its query sends them; none without one. */
function skipFlagsQuery(args: Record<`skip${string}`, boolean | undefined>) {
  const flags = Object.entries(args).filter(
    ([name, on]) => name.startsWith("skip") && on !== undefined,
  )
  if (flags.length === 0) return {}
  return { query: Object.fromEntries(flags.map(([name, on]) => [name, String(on)])) }
}

function registerDeleteProcessInstance(register: EngineToolRegistrar) {
  register({
    name: "engine_delete_process_instance",
    category: "process-instances",
    description:
      "Delete (cancel) a running process instance by ID. Irreversible; cascades to the instances its call activities " +
      "started (unless skipSubprocesses) and cancels the calling activity if it was itself called.",
    annotations: { destructiveHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["processInstanceId"] },
    plan: {
      requests: ({ processInstanceId, ...flags }) => [
        {
          method: "DELETE",
          path: `/process-instance/${processInstanceId}`,
          ...skipFlagsQuery(flags),
        },
      ],
    },
    inputSchema: { ...deleteProcessInstanceInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) => {
      await deleteProcessInstance({
        client,
        path: { id: args.processInstanceId },
        query: {
          skipSubprocesses: args.skipSubprocesses,
          skipCustomListeners: args.skipCustomListeners,
          skipIoMappings: args.skipIoMappings,
        },
      })
      return { success: true, processInstanceId: args.processInstanceId }
    }),
  })
}

/** What says which token an instruction of a modification moves: its kind and the id it names. */
const MOVED = ["type", "activityId", "transitionId", "activityInstanceId", "transitionInstanceId"]

function registerModifyProcessInstance(register: EngineToolRegistrar) {
  register({
    name: "engine_modify_process_instance",
    category: "process-instances",
    description:
      "Modify a running process instance by moving tokens. Supports cancel, startBeforeActivity, startAfterActivity, and startTransition instructions.",
    annotations: { destructiveHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["processInstanceId", { list: "instructions", by: MOVED }] },
    plan: {
      requests: (args) => [
        { method: "POST", path: `/process-instance/${args.processInstanceId}/modification` },
      ],
    },
    inputSchema: { ...modifyProcessInstanceInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) => {
      await modifyProcessInstance({
        client,
        path: { id: args.processInstanceId },
        body: {
          skipCustomListeners: args.skipCustomListeners,
          skipIoMappings: args.skipIoMappings,
          instructions: args.instructions,
        },
      })
      return { success: true, processInstanceId: args.processInstanceId }
    }),
  })
}

/**
 * Camunda 7's runtime read of a running instance's variables, a Camunda 8 cluster's of a running or
 * ended one's own over the engine contract (`clusterVariablesForModel`, #841 M3), with the same
 * keys but `valueInfo`, which a cluster does not store, dispatched as `engine_status`. The
 * description says what each dialect's value is, since it is listed on both.
 */
function registerGetProcessInstanceVariables(register: EngineToolRegistrar) {
  register({
    name: ENGINE_GET_PROCESS_INSTANCE_VARIABLES,
    category: "process-instances",
    description:
      "Get all variables of a running process instance (Json/Xml/Object: serialized string + " +
      "valueInfo); on Camunda 8 an ended one's too, each value parsed from its JSON, no valueInfo.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    dialects: EVERY_DIALECT,
    inputSchema: { ...getProcessInstanceVariablesInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      if (!("client" in engine)) return clusterVariablesForModel(engine, args)
      return variableRead(
        await readProcessInstanceVariables(engine.client, args.processInstanceId),
        args.variableName,
      )
    },
  })
}

function registerSetProcessInstanceVariable(register: EngineToolRegistrar) {
  register({
    name: "engine_set_process_instance_variable",
    category: "process-instances",
    // The Object rule (valueInfo.objectTypeName) is the instructions' variable input rule;
    // `toEngineVariable` names it when it is missing.
    description: `Set a single variable on a process instance; pass back the valueInfo read. ${CUT_VALUE_WRITE_RULE}`,
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["processInstanceId", "variableName"] },
    inputSchema: { ...setProcessInstanceVariableInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) => {
      await setProcessInstanceVariable({
        client,
        path: { id: args.processInstanceId, varName: args.variableName },
        body: toEngineVariable(args.variableName, {
          value: args.value,
          type: args.type,
          valueInfo: args.valueInfo,
        }),
      })
      return {
        success: true,
        processInstanceId: args.processInstanceId,
        variableName: args.variableName,
      }
    }),
  })
}

function registerSetProcessInstanceSuspension(register: EngineToolRegistrar) {
  register({
    name: "engine_set_process_instance_suspension",
    category: "process-instances",
    description:
      "Set the suspension state of a process instance. suspended=true suspends it (jobs, timers, and message correlations are frozen); suspended=false activates (unsuspends) it again.",
    annotations: { destructiveHint: false, idempotentHint: true, openWorldHint: true },
    dialects: ["c7"],
    audit: { targets: ["processInstanceId"] },
    inputSchema: { ...setProcessInstanceSuspensionInput.shape, ...engineParamShape },
    handler: withEngine(async (client, args) => {
      await updateSuspensionStateById({
        client,
        path: { id: args.processInstanceId },
        body: { suspended: args.suspended },
      })
      return {
        success: true,
        processInstanceId: args.processInstanceId,
        suspended: args.suspended,
      }
    }),
  })
}

/** The process instance tools, one registration each, in the order tools/list names them. */
export function registerProcessInstanceTools(register: EngineToolRegistrar) {
  registerStartProcessInstance(register)
  registerListProcessInstances(register)
  registerInspectProcessInstance(register)
  registerGetActivityInstanceTree(register)
  registerDeleteProcessInstance(register)
  registerCancelInstanceTool(register)
  registerModifyProcessInstance(register)
  registerGetProcessInstanceVariables(register)
  registerSetProcessInstanceVariable(register)
  registerChangeVariableTool(register)
  registerSetProcessInstanceSuspension(register)
}
