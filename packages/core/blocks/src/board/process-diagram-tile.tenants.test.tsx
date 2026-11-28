// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react"
import { setFormatLocale } from "@miragon/pulse-ui"
import type { ProcessDiagramData } from "@miragon/pulse-board"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { ProcessDiagramTile } from "./process-diagram-tile.js"
import { testSlots } from "./slots.test-support.js"
import { DIAGRAM, ORDER } from "./tiles.test-support.js"

/**
 * A board's diagram of a key deployed in several tenants (W2-7): it draws the process its widget's
 * `tenant` names, else the one engine-core's `ProcessTenants` names, names that process with its
 * tenant and opens it, its key in the tenant of the version it draws.
 */

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const IN_SOUTH: ProcessDiagramData = {
  ...DIAGRAM,
  widget: { ...DIAGRAM.widget, tenant: "south" },
  latest: { ...ORDER, id: "order:south", tenantId: "south" },
}

describe("a diagram of a process in a tenant", () => {
  it("names the process with its tenant and opens it in that tenant, at an element too", () => {
    const { slots, asked } = testSlots()
    render(<ProcessDiagramTile tile={IN_SOUTH} slots={slots} />)

    const figure = screen.getByRole("figure")
    expect(figure.getAttribute("aria-label")).toBe(
      "Diagram of Order fulfillment · Tenant south on local",
    )
    screen.getByRole("button", { name: "Open process" }).click()
    within(figure).getByRole("button", { name: "Task_Ship" }).click()

    expect(asked.opened.map(({ target }) => target)).toEqual([
      {
        kind: "instances",
        engine: "local",
        bpmnProcessId: "order",
        tenantId: "south",
        filter: { scope: "running" },
      },
      {
        kind: "instances",
        engine: "local",
        bpmnProcessId: "order",
        tenantId: "south",
        filter: { scope: "withIncident", elementId: "Task_Ship" },
      },
    ])
  })

  it("opens a process without a tenant by its key alone", () => {
    const { slots, asked } = testSlots()
    render(<ProcessDiagramTile tile={DIAGRAM} slots={slots} />)

    screen.getByRole("button", { name: "Open process" }).click()

    expect(asked.opened.map(({ target }) => target)).toEqual([
      { kind: "instances", engine: "local", bpmnProcessId: "order", filter: { scope: "running" } },
    ])
  })

  it("says the process is not deployed in the tenant its widget names", () => {
    const missing: ProcessDiagramData = {
      kind: "processDiagram",
      widget: IN_SOUTH.widget,
      engine: "local",
      notDeployed: true,
    }
    render(<ProcessDiagramTile tile={missing} slots={testSlots().slots} />)

    expect(screen.getByText(/order · Tenant south/)).toBeTruthy()
  })
})
