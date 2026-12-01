/**
 * `engine_process_stats` on a Camunda 8 cluster (#767, slice B4) over the kit's fake engine on a
 * camunda8 profile, the runtime the test file's mock of `runtimeOf` answers (`holder`), recording
 * each count it asked the cluster and each list of versions.
 */

import type { z } from "zod"
import type { InstanceFilter, ProcessRuntime } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld, PatchedRuntime } from "@miragon/pulse-engine-core/testing"
import type { EngineScreenData, ProcessScreenData } from "@miragon/pulse-screens"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ScreenFormData } from "../../data/json-forms.js"
import type { ProcessStatsData } from "../../data/process-stats-data.js"
import { engineModule } from "../../module.js"
import type { ClusterOptions, RuntimeHolder, ToolResult } from "./cluster-counts.js"
import { feedPayload } from "./feed-payload.js"

/** What the tool asked the cluster: each count's filter and each list of versions. */
interface Asked {
  readonly counts: InstanceFilter[]
  readonly versions: string[]
  readonly diagrams: string[]
}

/** The runtime over `engine` that records what is asked of it. */
function recorded(engine: ProcessRuntime, asked: Asked): ProcessRuntime {
  return new PatchedRuntime(engine, {
    countInstances: (filter) => {
      asked.counts.push(filter)
      return engine.countInstances(filter)
    },
    listVersions: (process, tenant) => {
      asked.versions.push(`${process}@${tenant ?? "none"}`)
      return engine.listVersions(process, tenant)
    },
    getDiagramXml: (id) => {
      asked.diagrams.push(id)
      return engine.getDiagramXml(id)
    },
  })
}

/**
 * The server over the fake engine on a cluster, its runtime handed to `holder`: the kit's world
 * with its tenant world's instances (`FakeWorld.seedWithTenants`) unless `options` names another.
 */
export function statsServer(holder: RuntimeHolder, options: ClusterOptions = {}) {
  const engine = new FakeEngine(options.world ?? FakeWorld.seedWithTenants().state)
  const asked: Asked = { counts: [], versions: [], diagrams: [] }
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
  const call = (args: Record<string, unknown>) => callTool("engine_process_stats", args)
  const stats = async (args: Record<string, unknown>) =>
    feedPayload<ProcessStatsData>(await call(args))
  /** The web app's process screen of a process as the model reads it (`engine_get_screen`). */
  const screen = async (args: Record<string, unknown>) => {
    const form = feedPayload<ScreenFormData>(
      await callTool("engine_get_screen", { screen: "process", ...args }),
    )
    return form.data as ProcessScreenData
  }
  /** The web app's engine screen as the model reads it (`engine_get_screen`). */
  const engineScreen = async () => {
    const form = feedPayload<ScreenFormData>(
      await callTool("engine_get_screen", { screen: "engine" }),
    )
    return form.data as EngineScreenData
  }
  return { engine, asked, call, stats, screen, engineScreen }
}
