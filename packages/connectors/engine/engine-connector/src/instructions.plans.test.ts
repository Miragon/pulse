import { describe, expect, it } from "vitest"
import { PLAN_LIFETIME_MINUTES, PLAN_TOKEN } from "@miragon/pulse-widget-shell/server"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "./module.js"

/**
 * The two steps of a write that plans (W7 (c) of #842) are said once, in the module instructions,
 * wherever the toolset registers a tool that takes `planToken`, and nowhere else: no tool's
 * description repeats them. Where a tool plans only some of its calls, the rule names those, or a
 * model would take a call that writes at once for a plan.
 */

const TWO = [
  { id: "prod-a", baseUrl: "http://a/engine-rest" },
  { id: "prod-b", baseUrl: "http://b/engine-rest" },
]

const planRule = (some: string) =>
  `- Plans: a write that takes planToken${some} sends nothing without it and answers its plan and ` +
  "a planToken; once the user confirms the plan, call again with the same arguments plus " +
  `planToken within ${PLAN_LIFETIME_MINUTES} minutes.`

/** The tools the plugin of `toolset` registers that take the token, and every description. */
function surface(toolset: string) {
  const recording = recordingModuleServer()
  engineModule.createPlugin({ engines: TWO, toolset }).register(recording.server)
  const tools = [...recording.tools.values()]
  const planned = tools.filter(({ config }) => {
    const shape = (config.inputSchema as { shape?: Record<string, unknown> } | undefined)?.shape
    return shape !== undefined && PLAN_TOKEN in shape
  })
  return { planned, descriptions: tools.map(({ config }) => config.description ?? "") }
}

describe("the instructions on plan-then-confirm", () => {
  it.each(["operations", "admin"])(
    "say the two steps once in %s, naming the calls of the tool that plans only some",
    (toolset) => {
      const text = engineModule.instructions({ engines: TWO, toolset }) ?? ""
      expect(text.split(planRule(" (engine_correlate_message: with all=true)"))).toHaveLength(2)
      const some = surface(toolset).planned.filter(
        ({ config }) => config.annotations?.destructiveHint !== true,
      )
      expect(some.map(({ name }) => name)).toEqual(["engine_correlate_message"])
    },
  )

  it("say nothing of plans in read-only, which registers no tool that plans", () => {
    const text = engineModule.instructions({ engines: TWO, toolset: "read-only" })
    expect(text).not.toContain(PLAN_TOKEN)
    expect(surface("read-only").planned).toEqual([])
  })

  it("leave the tools' descriptions without them", () => {
    const { descriptions } = surface("admin")
    expect(descriptions.filter((text) => text.includes(PLAN_TOKEN))).toEqual([])
  })

  it("on a server of Camunda 8 engines alone, which registers no write that plans, say nothing", () => {
    const c8 = [{ id: "c8", baseUrl: "http://c/v2", flavor: "camunda8" }]
    const text = engineModule.instructions({ engines: c8, toolset: "admin" }) ?? ""
    expect(text).not.toContain(PLAN_TOKEN)
  })
})
