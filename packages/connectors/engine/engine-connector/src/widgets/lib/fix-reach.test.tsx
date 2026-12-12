// @vitest-environment happy-dom
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { renderHook, waitFor } from "@testing-library/react"
import type { ReactNode } from "react"
import { describe, expect, it } from "vitest"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../../tool-names.js"
import type { EngineDialect } from "../../view-models.js"
import { type Gate, gateWhere } from "../cluster-retry.test-support.js"
import { useActionAllowed, useFixReach } from "./engine-action.js"

// What a cause's hand-off may propose (#942): the fix where it runs, else a cluster's variable
// change, whose diagnosis says its incidents are then resolved in Operate. That step is a
// cluster's: on Camunda 7 the retry runs wherever the variable change does, so even a gate that
// offered the change alone hands off the diagnosis that changes nothing there, never Operate's.

/** The reach on `engine` of `dialect` under `gate`, once the gate answered its variable change. */
async function reachUnder(gate: Gate, engine: string, dialect: EngineDialect) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <TestViewHost tools={{ [ENGINE_WIDGET_ACTIONS_DATA]: gate }} client={createTestQueryClient()}>
      {children}
    </TestViewHost>
  )
  const { result } = renderHook(
    () => ({
      reach: useFixReach(engine, dialect, ["UNHANDLED_ERROR_EVENT"]),
      changes: useActionAllowed("engine_change_variable", engine),
    }),
    { wrapper },
  )
  await waitFor(() => expect(result.current.changes).toBe(true))
  return result.current.reach
}

/** The gate where the cluster writes, its retries taken out: the variable change alone. */
async function changesOnly(): Promise<Gate> {
  const gate = await gateWhere(true)
  const allowed = gate.allowedActions as string[]
  const retries = new Set(["engine_set_job_retries", "engine_retry_incident"])
  return { ...gate, allowedActions: allowed.filter((action) => !retries.has(action)) }
}

describe("useFixReach", () => {
  it("is a cluster's variable change where its retry takes none of the types", async () => {
    expect(await reachUnder(await gateWhere(true), "c8", "c8")).toBe("variables")
  })

  it("is nothing on Camunda 7 where the variable change alone runs", async () => {
    expect(await reachUnder(await changesOnly(), "prod", "c7")).toBe("none")
  })
})
