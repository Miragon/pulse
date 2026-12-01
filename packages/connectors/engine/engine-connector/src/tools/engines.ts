import { engineStatusInput } from "../schemas/index.js"
import type { BoardFiles } from "../board-files.js"
import type { EngineToolRegistrar } from "../lib/engine/served-engines.js"
import { clusterStatusForModel } from "../data/cluster-status.js"
import { landingDataOf } from "../data/landing-data.js"
import { engineStatusForModel } from "../lib/core-adapter/composites.js"
import type { VerdictThresholds } from "@miragon/pulse-c7-core"
import {
  type EngineCallContext,
  type EngineRegistry,
  type RefusedProfile,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { contractToolError } from "../lib/engine/runtime-errors.js"
import { engineParamShape } from "../lib/engine/with-engine.js"
import { environmentOf, groupEnginesByEnvironment } from "../lib/shared/environments.js"
import { providerForEntry } from "../providers/index.js"
import { ENGINE_LIST_ENGINES, ENGINE_STATUS } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"

/** A refused profile as the model reads it: its id, its environment and why, never a value. */
function refusedEntry({ id, environment, reason }: RefusedProfile) {
  return { id, ...(environment === undefined ? {} : { environment }), reason }
}

/**
 * Reads: the engine list (so even a read-only multi-engine deployment can route, and with
 * ENGINE_BOARDS_DIR the boards) and the triage, judged by the thresholds the cockpit's overview
 * uses: a Camunda 7 engine's by c7-core (`engineStatusForModel`), a Camunda 8 cluster's with the
 * same keys over the engine contract (`clusterStatusForModel`, owner decision Q2 of #767), its
 * failed read with the contract's failure as its code.
 */
export function registerEngineTools(
  register: EngineToolRegistrar,
  thresholds: VerdictThresholds,
  boards?: BoardFiles,
): void {
  register({
    name: ENGINE_LIST_ENGINES,
    category: "engines",
    description:
      "List the configured engines, grouped by environment (`environments` maps each " +
      "to its engine ids), plus the default engine (`defaultEngineId`, null when none) and the " +
      "server's boards, if it has any (`boards`).",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
    // It reads no engine and lists every one.
    dialects: EVERY_DIALECT,
    // The cockpit reads it too (the engines it offers).
    forViews: true,
    inputSchema: {},
    handler: (reg: EngineRegistry) =>
      Promise.resolve({
        // No REST baseUrl: internal network topology the model never needs.
        engines: reg.engines.map((e) => {
          const provider = providerForEntry(e)
          return {
            id: e.id,
            environment: environmentOf(e),
            dialect: provider.dialect,
            flavor: provider.flavor,
            engineName: provider.branding.displayName,
            ...(e.cockpitUrl ? { cockpitUrl: e.cockpitUrl } : {}),
          }
        }),
        environments: groupEnginesByEnvironment(reg.engines).map((g) => ({
          id: g.id,
          engineIds: g.engines.map((e) => e.id),
        })),
        defaultEngineId: reg.defaultEngineId ?? null,
        // Only when there is one: a call to it fails with ENGINE_PROFILE_REFUSED and this reason.
        ...(reg.refused.size > 0 ? { refused: [...reg.refused.values()].map(refusedEntry) } : {}),
        // Only with ENGINE_BOARDS_DIR: engine_open_cockpit with view board opens one, and its
        // landing lists the same (one builder).
        ...landingDataOf(boards),
      }),
  })

  register({
    name: ENGINE_STATUS,
    category: "engines",
    description: "Triage of one engine: findings by severity, overall status and counts.",
    annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: true },
    // Camunda 7's triage over c7-core, a cluster's over the engine contract (#767, Q2).
    dialects: EVERY_DIALECT,
    inputSchema: { ...engineStatusInput.shape, ...engineParamShape },
    handler: async (registry: EngineRegistry, args, call?: EngineCallContext) => {
      const engine = resolveRuntimeEngine(args.engine, registry, call)
      if ("client" in engine) {
        return engineStatusForModel(engine.client, args, engine.engineId, thresholds)
      }
      return clusterStatusForModel(engine, args, thresholds).catch((error: unknown) => {
        throw contractToolError(error)
      })
    },
  })
}
