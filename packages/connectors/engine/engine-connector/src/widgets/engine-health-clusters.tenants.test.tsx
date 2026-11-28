// @vitest-environment happy-dom
import { afterEach, beforeAll, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { EngineHealthVerdict } from "./engine-health.js"
import type { EngineHealthCluster, EngineHealthData } from "../view-models.js"
import { ENGINE_WIDGET_ACTIONS_DATA } from "../tool-names.js"
import { DEGRADED } from "./engine-health.test-support.js"
import { widgetActionsFeedFor } from "./lib/hand-off.test-support.js"

/**
 * The overview's top failures per process (owner decision 2026-11-28, W2-5 of #689): a cause of
 * one key in two tenants lies in two processes, one process names its tenant, and a payload of a
 * server before it (keys alone) reads as before.
 */

let queryClient = createTestQueryClient()

afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

let tools: Record<string, unknown>
beforeAll(async () => {
  tools = { [ENGINE_WIDGET_ACTIONS_DATA]: await widgetActionsFeedFor("operations") }
})

const [FIRST] = DEGRADED.clusters as [EngineHealthCluster, ...EngineHealthCluster[]]

/** The scope cell of the one cause `cluster`, as the row shows it. */
function scopeOf(cluster: EngineHealthCluster): string {
  const data: EngineHealthData = { ...DEGRADED, clusters: [cluster] }
  render(
    <TestViewHost tools={tools} client={queryClient}>
      <EngineHealthVerdict data={data} engine="default" />
    </TestViewHost>,
  )
  const row = screen.getByRole("row", { name: `Failures at ${cluster.activityId}` })
  // The scope's cell names it whole in its title, as its line may cut it.
  const titled = [...row.querySelectorAll("td span.max-w-48[title]")]
  return titled.at(-1)?.getAttribute("title") ?? ""
}

describe("the overview's top failures over a key in two tenants", { timeout: 15_000 }, () => {
  it("counts the processes of a cause, a key in two tenants as two", () => {
    const cluster: EngineHealthCluster = {
      ...FIRST,
      processDefinitionKeys: ["shipping"],
      processes: [
        { processDefinitionKey: "shipping", tenantId: "north" },
        { processDefinitionKey: "shipping", tenantId: "south" },
      ],
    }
    expect(scopeOf(cluster)).toBe("2 processes")
  })

  it("names its one process with its tenant, and without a tenant by its name alone", () => {
    const named = { ...FIRST, processDefinitionName: "Shipping" }
    expect(
      scopeOf({ ...named, processes: [{ processDefinitionKey: "shipping", tenantId: "north" }] }),
    ).toBe("Shipping · Tenant north")
    cleanup()
    expect(scopeOf({ ...named, processes: [{ processDefinitionKey: "shipping" }] })).toBe(
      "Shipping",
    )
    cleanup()
    expect(scopeOf(named)).toBe("Shipping")
  })
})
