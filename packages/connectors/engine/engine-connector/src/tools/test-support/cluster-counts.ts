/**
 * `engine_activity_counts` and the model's screens on a Camunda 8 cluster (#767, slice B2) over the
 * kit's fake engine on a camunda8 profile, the runtime the test file's mock of `runtimeOf` answers
 * (`holder`), recording what the tools asked the cluster: each list of versions, each version's
 * statistics and each incident search.
 */

import type { z } from "zod"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ActivityCountsData } from "../../data/activity-counts-data.js"
import type { ScreenFormData } from "../../data/json-forms.js"
import { engineModule } from "../../module.js"
import { feedPayload } from "./feed-payload.js"
import { tenantDeploymentsWorld } from "./tenant-deployments-world.js"

/** A world the fake engine runs. */
export type ClusterWorld = ConstructorParameters<typeof FakeEngine>[0]

/** The runtime the test file's mock of `runtimeOf` answers. */
export interface RuntimeHolder {
  current: object
}

/** What the tools asked the cluster. */
interface Asked {
  readonly versions: string[]
  readonly statistics: string[]
  readonly incidents: string[]
}

export interface ToolResult {
  readonly isError?: boolean
  readonly content: readonly { readonly text?: string }[]
}

export interface ClusterOptions {
  /** Patches over the fake engine's reads. */
  readonly patch?: (engine: ProcessRuntime) => Partial<ProcessRuntime>
  /** The world: the kit's with its tenants unless named. */
  readonly world?: ClusterWorld
}

export const textOf = (result: ToolResult) => result.content.map(({ text }) => text ?? "").join("")

/** The runtime over `engine` that records what is asked of it. */
function recorded(engine: ProcessRuntime, asked: Asked): ProcessRuntime {
  return new PatchedRuntime(engine, {
    listVersions: (process, tenant) => {
      asked.versions.push(`${process}@${tenant ?? "none"}`)
      return engine.listVersions(process, tenant)
    },
    getElementStatistics: (id) => {
      asked.statistics.push(id)
      return engine.getElementStatistics(id)
    },
    searchIncidents: (filter, page) => {
      asked.incidents.push(JSON.stringify(filter))
      return engine.searchIncidents(filter, page)
    },
  })
}

/** The server over the fake engine on a cluster, its runtime handed to `holder`. */
export function clusterServer(holder: RuntimeHolder, options: ClusterOptions = {}) {
  const engine = new FakeEngine(options.world ?? tenantDeploymentsWorld().state)
  const asked: Asked = { versions: [], statistics: [], incidents: [] }
  holder.current = recorded(new PatchedRuntime(engine, options.patch?.(engine) ?? {}), asked)
  const profiles = { cluster: { url: "http://127.0.0.1:9/v2", flavor: "camunda8" } }
  const recording = recordingModuleServer()
  engineModule
    .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
    .register(recording.server)
  const callTool = async (name: string, args: Record<string, unknown>) => {
    const tool = recording.tool(name)
    return (await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))) as ToolResult
  }
  const call = (args: Record<string, unknown>) => callTool("engine_activity_counts", args)
  const counts = async (args: Record<string, unknown>) =>
    feedPayload<ActivityCountsData>(await call(args))
  const screen = async (args: Record<string, unknown>) => {
    const form = feedPayload<ScreenFormData>(
      await callTool("engine_get_screen", { screen: "process", ...args }),
    )
    return form.data as ProcessScreenData
  }
  return { engine, asked, call, counts, screen }
}
