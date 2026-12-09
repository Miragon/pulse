import {
  createToolsetVocabulary,
  type ToolConfig,
  type ToolRegistrar,
} from "@miragon/pulse-widget-shell/server"
import type { EngineRegistry } from "../engine/resolve-engine.js"
import { ENGINE_WIDGET_ACTIONS, type EngineWidgetAction } from "../../tool-names.js"
import { ADMIN_ONLY_TOOLS } from "../shared/admin-only-tools.js"

export const ENGINE_TOOLSETS = ["read-only", "operations", "admin"] as const
export type EngineToolset = (typeof ENGINE_TOOLSETS)[number]

/** `read-only` is the floor; an authenticated boot without a suffix gets `operations`. */
export const engineToolsets = createToolsetVocabulary("engine", ENGINE_TOOLSETS, "read-only", {
  authenticatedDefault: "operations",
})

/** A missing toolset resolves to the floor too: only a direct `createPlugin` caller omits it. */
export function resolveEngineToolset(toolset?: string): EngineToolset {
  return engineToolsets.resolve(toolset)
}

/** Public for guard tests in composing servers. */
export const ENGINE_ADMIN_ONLY_TOOLS: readonly string[] = Object.freeze([...ADMIN_ONLY_TOOLS])

/** `read-only` lists only `readOnlyHint` tools, no exemptions: a read that must show there is its own tool. Widget tools and feeds are not filtered. */
export function isToolInToolset(
  config: Pick<ToolConfig<EngineRegistry>, "name" | "annotations">,
  toolset: EngineToolset,
): boolean {
  if (toolset === "admin") return true
  if (ADMIN_ONLY_TOOLS.has(config.name)) return false
  if (toolset === "operations") return true
  return config.annotations?.readOnlyHint === true
}

/** Widget buttons render from this, so a button and the tool surface never disagree. */
export function allowedWidgetActions(toolset: EngineToolset): EngineWidgetAction[] {
  return ENGINE_WIDGET_ACTIONS.filter((name) => isToolInToolset({ name }, toolset))
}

export function withToolsetFilter(
  register: ToolRegistrar<EngineRegistry>,
  toolset: EngineToolset,
): ToolRegistrar<EngineRegistry> {
  return (config) => {
    if (isToolInToolset(config, toolset)) register(config)
  }
}
