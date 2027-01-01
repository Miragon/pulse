// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, waitFor } from "@testing-library/react"
import { createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import type { EngineToolset } from "../../lib/mcp/toolsets.js"
import { ADMIN_ONLY_TOOLS } from "../../lib/shared/admin-only-tools.js"
import { widgetActionsFeedFor } from "../lib/hand-off.test-support.js"
import { boot, ENGINES, renderCockpitOn } from "./app.test-support.js"

/**
 * What the model hears that it may offer on a Camunda 7 engine: only what this connection can
 * change there. Its toolset and the engine's profile decide, as for the buttons
 * (`useEngineWrites`), and until they are known it hears of no change.
 */

afterEach(cleanup)

const PLANS = "a modification or migration plan"
const RETRY = "a retry or a variable change where one helps"
const READS = "Pulse only reads this engine."

/** What the cockpit itself told the model so far, without the contexts of the view it shows. */
async function heardUnder(toolset: EngineToolset, readOnlyEngines: string[] = []) {
  const writes = { ...(await widgetActionsFeedFor(toolset)), readOnlyEngines }
  const client = createTestQueryClient()
  const list = { engines: ENGINES, writes }
  const { modelContexts } = renderCockpitOn(client, boot("prod-a", ENGINES), list)
  return () => modelContexts.filter((text) => text.includes("consolidated engine cockpit"))
}

describe("what the model may offer on a Camunda 7 engine", () => {
  it.each([
    ["admin", [], PLANS, [RETRY, READS], "readOnly=false"],
    ["operations", [], RETRY, [PLANS, READS], "readOnly=false"],
    ["read-only", [], READS, [PLANS, RETRY], "readOnly=true"],
    ["admin", ["prod-a"], READS, [PLANS, RETRY], "readOnly=true"],
  ] as const)(
    "under %s, read-only engines %j: %s",
    async (toolset, readOnlyEngines, offered, withheld, fact) => {
      const heard = await heardUnder(toolset, [...readOnlyEngines])
      await waitFor(() => expect(heard().at(-1)).toContain(offered))
      const last = heard().at(-1)
      for (const words of withheld) expect(last).not.toContain(words)
      expect(last).toContain("or a ticket draft when relevant")
      expect(last).toContain(fact)
      // Before the gate answered it heard of no change.
      expect(heard()[0]).toContain(READS)
    },
  )

  it("takes the plans' gate from the cancel, whose toolset they share", () => {
    for (const tool of [
      "engine_delete_process_instance",
      "engine_modify_process_instance",
      "engine_create_migration_plan",
      "engine_migrate_process_instances_async",
    ]) {
      expect(ADMIN_ONLY_TOOLS).toContain(tool)
    }
  })
})
