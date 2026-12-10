import {
  appOnly,
  buildDataFeedResult as rawData,
  withToolErrors,
  strictToolInput,
} from "@miragon/pulse-widget-shell/server"
import { CLUSTER_RETRIED_TYPES } from "../lib/engine/cluster-recovery.js"
import type { EngineRegistry } from "../lib/engine/resolve-engine.js"
import { type EngineMark, servedEngineIds } from "../lib/engine/served-engines.js"
import { allowedWidgetActions } from "../lib/mcp/toolsets.js"
import { CAMUNDA_8_WRITES } from "../lib/shared/camunda8-scope.js"
import { ENGINE_WIDGET_ACTIONS_DATA, type EngineWidgetAction } from "../tool-names.js"
import { EVERY_DIALECT } from "../view-models.dialects.js"
import type { WidgetToolsContext } from "./shared.js"

/** A write on an engine of either dialect whose profile takes writes. */
const ANY_WRITE: EngineMark = { dialects: EVERY_DIALECT, write: true }

/**
 * A widget write's mark: a contract write, one tool per meaning on every dialect (W9 of #842), is
 * one a cluster takes (`CAMUNDA_8_WRITES`, held to what a writable cluster's server lists); every
 * other one is a write of the Camunda 7 REST API.
 */
function markOf(action: EngineWidgetAction): EngineMark {
  return CAMUNDA_8_WRITES.includes(action) ? ANY_WRITE : { dialects: ["c7"], write: true }
}

/**
 * Its mark: a Camunda 7 engine, read-only or not, whose REST writes it names, and a cluster that
 * takes writes (#842 S6); a server of read-only clusters alone, whose views offer no write,
 * registers it not.
 */
function answersOn(registry: EngineRegistry): boolean {
  return (
    servedEngineIds(registry, { dialects: ["c7"] }).length > 0 ||
    servedEngineIds(registry, ANY_WRITE).length > 0
  )
}

/**
 * Where the contract's retry runs on a cluster (`writable` holds one), the incident types it takes
 * (`CLUSTER_RETRIED_TYPES`, c8-core's rule): a view plans a fix of a cause only where the retry
 * takes its type, as a row offers Retry only on such an incident.
 */
function clusterRetryTypesOn(
  registry: EngineRegistry,
  allowedActions: readonly EngineWidgetAction[],
  writable: readonly string[],
): { clusterRetryTypes?: readonly string[] } {
  const runs =
    allowedActions.includes("engine_retry_incident") &&
    writable.some((id) => registry.backends.get(id)?.dialect === "c8")
  return runs ? { clusterRetryTypes: CLUSTER_RETRIED_TYPES } : {}
}

/**
 * `allowedActions` names the writes the toolset holds and the registrar registered (an engine it
 * serves is writable), so no button resolves to an unknown tool; `readOnlyEngines` names the
 * engines none of them runs on (a read-only profile, a cluster that takes no write), from the
 * profiles; `unservedEngines` names, per allowed write, the engines that take writes but not this
 * one, since its mark serves another dialect: each Camunda 7 REST write on a cluster that takes the
 * contract's retry. An action runs on an engine in neither list. `clusterRetryTypes`, beside a
 * cluster the retry runs on, names the incident types it takes.
 */
export function registerWidgetActionsFeed(ctx: WidgetToolsContext) {
  if (!answersOn(ctx.registry)) return
  const allowedActions = allowedWidgetActions(ctx.toolset).filter((name) =>
    ctx.registered.has(name),
  )
  const writable = servedEngineIds(ctx.registry, ANY_WRITE)
  const readOnlyEngines = [...ctx.registry.backends.keys()].filter((id) => !writable.includes(id))
  const retryTypes = clusterRetryTypesOn(ctx.registry, allowedActions, writable)
  const unservedEngines = Object.fromEntries(
    allowedActions.flatMap((action) => {
      const served = servedEngineIds(ctx.registry, markOf(action))
      const unserved = writable.filter((id) => !served.includes(id))
      return unserved.length === 0 ? [] : [[action, unserved]]
    }),
  )

  ctx.server.registerTool(
    ENGINE_WIDGET_ACTIONS_DATA,
    {
      title: "Widget actions (internal)",
      description:
        "Internal JSON feed (no UI): which engine write actions the widgets may offer in this deployment.",
      annotations: { readOnlyHint: true, idempotentHint: true, openWorldHint: false },
      inputSchema: strictToolInput({}),
      ...appOnly,
    },
    withToolErrors(() =>
      Promise.resolve(rawData({ allowedActions, readOnlyEngines, unservedEngines, ...retryTypes })),
    ),
  )
}
