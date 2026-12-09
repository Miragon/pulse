import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import type { EngineRegistry } from "../lib/engine/resolve-engine.js"
import type { EngineToolset } from "../lib/mcp/toolsets.js"
import { ENGINE_WIDGET_ACTIONS } from "../tool-names.js"
import { feedPayload } from "../tools/test-support/feed-payload.js"
import type { InstanceDetailData } from "../view-models.js"
import { registerWidgetActionsFeed } from "../widget-tools/actions.js"
import { CALLED_INCIDENT, CLUSTER_INSTANCE, OWN_INCIDENT } from "./cluster-instance.test-support.js"

/**
 * The cockpit's retry of a cluster's incident (#842 S6): the gate feed's answer, by its real
 * registration (`registerWidgetActionsFeed`), on a server of the admin toolset whose cluster `c8`
 * takes writes beside a Camunda 7 engine, or is read-only; and the cluster's instance whose own
 * incident a retry takes (`clusterRecovery`), the one in the instance it called offering none.
 */

export type Gate = Record<string, unknown>

/** The gate feed's answer where the cluster `c8` takes writes, or is read-only, under `toolset`. */
export async function gateWhere(
  clusterWrites: boolean,
  toolset: EngineToolset = "admin",
): Promise<Gate> {
  const recording = recordingModuleServer()
  const registry = {
    engines: [],
    backends: new Map([
      ["prod", { dialect: "c7", readOnly: false }],
      ["c8", { dialect: "c8", readOnly: !clusterWrites }],
    ]),
  } as unknown as EngineRegistry
  registerWidgetActionsFeed({
    server: recording.server,
    registry,
    healthThresholds: DEFAULT_VERDICT_THRESHOLDS,
    toolset,
    registered: new Set(ENGINE_WIDGET_ACTIONS),
  })
  const [feed] = recording.tools.values()
  return feedPayload(await feed.call({}))
}

/** Its own incident, of a job without retries: the retry takes it. */
export const RETRIED_INCIDENT: InstanceDetailData["incidents"][number] = {
  ...OWN_INCIDENT,
  recovery: { action: "retry-incident" },
}

/** DSP-3001 on the cluster, its own incident retried, the one in its called instance not. */
export const RETRYABLE_INSTANCE: InstanceDetailData = {
  ...CLUSTER_INSTANCE,
  incidents: [CALLED_INCIDENT, RETRIED_INCIDENT],
}
