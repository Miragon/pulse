import { describe, expect, it } from "vitest"
import { needsPlan } from "@miragon/pulse-widget-shell/server"
import { ENGINE_WIDGET_ACTIONS } from "./tool-names.js"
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
