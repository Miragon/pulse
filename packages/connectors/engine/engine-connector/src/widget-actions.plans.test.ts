import { describe, expect, it } from "vitest"
import { needsPlan } from "@miragon/pulse-widget-shell/server"
import { ENGINE_WIDGET_ACTIONS, type EngineWidgetAction } from "./tool-names.js"
import { registerTools } from "./tools/index.js"
import { captureTools } from "./tools/test-support/fake-engine.js"
import { WRITE_POLICY } from "./widgets/lib/write-policy.js"

/**
 * The cockpit's writes that answer a plan first (W7 (c) of #842), by widget-shell's rule read from
 * each tool's registration: `useEngineAction` sends such a plan's token back at once, so only a
 * person's confirmation may stand behind it, and each asks first by its write policy.
 */

const tools = captureTools((register) => registerTools(register, { allowDeployments: true }))
const planning = ENGINE_WIDGET_ACTIONS.filter((name) => {
  const config = tools.get(name)
  return config !== undefined && needsPlan(config as never)
})

describe("the cockpit's writes that plan first", () => {
  it("are the cancels today, Camunda 7's and the contract's (the guard is not vacuous)", () => {
    expect([...planning].sort()).toEqual([
      "engine_cancel_process_instance",
      "engine_delete_process_instance",
    ])
  })

  it.each(planning)("%s asks the person first, by its write policy", (name) => {
    expect(WRITE_POLICY[name].confirm).toBe(true)
  })
})

/**
 * The writes that ask first though their tool is not destructive, each for the reason its entry in
 * `WRITE_POLICY` states. A write joins only by a decision of its own: the owner's rule of
 * 2026-12-10 is that a confirm follows the destructive marker.
 */
const ASK_THOUGH_NOT_DESTRUCTIVE: readonly EngineWidgetAction[] = [
  "engine_resolve_incident",
  "engine_retry_incident",
  "engine_set_process_instance_suspension",
]

const destructive = (name: EngineWidgetAction) =>
  tools.get(name)?.annotations?.destructiveHint === true

describe("the cockpit's confirms follow the destructive marker", () => {
  it.each([...ENGINE_WIDGET_ACTIONS])(
    "%s asks first by its tool's destructive marker, or for a reason named apart",
    (name) => {
      expect(tools.has(name), `${name} is registered`).toBe(true)
      const asks = destructive(name) || ASK_THOUGH_NOT_DESTRUCTIVE.includes(name)
      expect(
        WRITE_POLICY[name].confirm,
        `${name}: a confirm follows destructiveHint, unless the write names its reason apart`,
      ).toBe(asks)
    },
  )

  it("names apart only writes that are not destructive and do ask (the list never goes stale)", () => {
    for (const name of ASK_THOUGH_NOT_DESTRUCTIVE) {
      expect(destructive(name), name).toBe(false)
      expect(WRITE_POLICY[name].confirm, name).toBe(true)
    }
  })

  it("changes a variable without a confirm on both dialects, as neither tool is destructive", () => {
    expect(WRITE_POLICY.engine_change_variable.confirm).toBe(false)
    expect(WRITE_POLICY.engine_set_process_instance_variable.confirm).toBe(false)
  })
})
