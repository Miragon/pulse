import { activityCountsInput, processStatsInput } from "../schemas/index.js"
import {
  type EngineCallContext,
  type EngineRegistry,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { edgeView } from "../lib/engine/floor.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import { buildActivityCountsData } from "../data/activity-counts-data.js"
import { buildContractActivityCounts } from "../data/contract/activity-counts.js"
import { buildProcessStatsData, clusterProcessStats } from "../data/process-stats-floor.js"
import { ENGINE_ACTIVITY_COUNTS, ENGINE_PROCESS_STATS } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

/**
 * A key's numbers ready to show, for a page that draws them (a dashboard, a Claude artifact) as
 * much as for the model, each read once instead of paged and summed by the caller. Both are reads
 * of the read-only floor. Their `processDefinitionKey` is a filter, as on every tool (the
 * instructions' one rule): it spans every version of the key in every tenant, the answer naming
 * the tenants it folds (`tenants`), unless `tenantId`, a process's tenant as on every tool, narrows
 * it to that tenant's process (owner decision 2026-11-28, W2-5 of #689), the one the cockpit's
 * process view and `engine_get_screen` show with the same `tenantId`. Both read a Camunda 8
 * cluster too (#767, B2 and B4): a Camunda 7 engine through its client as before, a cluster
 * through the engine contract, its failure with the contract's failure as its code.
 */
export function registerProcessNumberTools(register: EngineToolRegistrar) {
  register({
    name: ENGINE_PROCESS_STATS,
    category: "process-numbers",
    description:
      "A process's numbers, every version of its key: now (running, open root incidents, " +
      "instances with an incident, jobs without retries, open tasks, started and ended in 24 h), " +
      "and per day or hour bucket started, ended and ended per end event, with median and P90 " +
      "duration in ms overall and per end event. A count is { atLeast } where history may be " +
      "removed (history.keptFrom), null unknown (history.recorded false: none written). On " +
      "Camunda 8 null, named in unread: per end event, durations, history.keptFrom " +
      "(retention unknown: old buckets may be low).",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    // Per bucket the contract's counts in a time window: a cluster through the engine contract.
    dialects: EVERY_DIALECT,
    inputSchema: { ...processStatsInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      if ("client" in engine) {
        return edgeView(() => buildProcessStatsData(engine.client, engine.engineId, args))
      }
      return await edgeView(() => clusterProcessStats(engine, args)).catch((error: unknown) => {
        throw contractToolError(error)
      })
    },
  })

  register({
    name: ENGINE_ACTIVITY_COUNTS,
    category: "process-numbers",
    description:
      "Per activity, over every version: running tokens, open user tasks " +
      "(and the oldest), open root incidents, incidents of called instances, jobs without " +
      "retries, each kind's latest incident; plus the diagram's decorations. null is unknown, " +
      "on Camunda 8: a called instance's latest. definitionId names the diagram " +
      "counted on (XML: engine_get_process_definition_xml).",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    // As the process screen's element statistics: a cluster through the engine contract.
    dialects: EVERY_DIALECT,
    inputSchema: { ...activityCountsInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      if ("client" in engine) {
        return edgeView(() => buildActivityCountsData(engine.client, engine.engineId, args))
      }
      return await edgeView(() => buildContractActivityCounts(engine, args)).catch(
        (error: unknown) => {
          throw contractToolError(error)
        },
      )
    },
  })
}
