import { listProcessDefinitionsInput, getProcessDefinitionXmlInput } from "../schemas/index.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { engineLike, engineSorting, trueOnly } from "@miragon/pulse-c7-core"
import { getProcessDefinitions, getProcessDefinitionsCount } from "@miragon/pulse-c7-client/sdk"
import { paginatedListOutput, toPaginatedList } from "../lib/mcp/pagination.js"
import { engineParamShape, withEngine } from "../lib/engine/with-engine.js"
import { diagramXmlOf } from "../lib/engine/diagram-xml.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import { ENGINE_GET_PROCESS_DEFINITION_XML } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

export function registerProcessDefinitionTools(register: EngineToolRegistrar) {
  register({
    name: "engine_list_process_definitions",
    category: "process-definitions",
    description: "List deployed process definitions (key, name, version, deployment).",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    dialects: ["c7"],
    inputSchema: { ...listProcessDefinitionsInput.shape, ...engineParamShape },
    outputSchema: paginatedListOutput,
    handler: withEngine(async (client, args) => {
      const filters = {
        key: args.processDefinitionKey,
        nameLike: engineLike(args.nameLike),
        latestVersion: trueOnly(args.latestVersion),
      }
      const [items, count] = await Promise.all([
        getProcessDefinitions({
          client,
          query: {
            ...filters,
            firstResult: args.firstResult,
            maxResults: args.maxResults,
            ...engineSorting(args),
          },
        }),
        getProcessDefinitionsCount({ client, query: filters }),
      ])
      return toPaginatedList(items, count, args.firstResult)
    }),
  })

  register({
    name: ENGINE_GET_PROCESS_DEFINITION_XML,
    category: "process-definitions",
    description:
      "Get the BPMN 2.0 XML of a deployed version by its ID, on Camunda 8 its key as " +
      "engine_get_screen names it. Returns the raw BPMN XML string.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    // As the XML feed every diagram of the views draws: through the one XML cache, a Camunda 7
    // engine's over its client, another dialect's through the engine contract's diagram read.
    dialects: EVERY_DIALECT,
    inputSchema: { ...getProcessDefinitionXmlInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      const bpmn20Xml = await diagramXmlOf(engine, args.processDefinitionId).catch(
        (error: unknown) => {
          throw contractToolError(error)
        },
      )
      return { id: args.processDefinitionId, bpmn20Xml }
    },
  })
}
