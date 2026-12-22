// @vitest-environment happy-dom
/**
 * The instance list's conditions as the cockpit holds them (#999): a chip moves the cockpit to the
 * same list on the conditions that remain, so the way back from an instance and a page's address
 * show the list the reader left, never the one it opened on; the move names the current entry, and
 * the list keeps its search and the focus.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import type { VariableConditionData } from "@miragon/pulse-screens"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../../tool-names.js"
import type { ProcessInstancesData } from "../../view-models.js"
import { boot, ENGINES, fakeAddress, renderCockpitOn, trailLabels } from "./app.test-support.js"

const by = (name: string): VariableConditionData => ({ name, operator: "equals", value: "1" })

const INSTANCES: ProcessInstancesData = {
  processDefinitionKey: "invoice",
  processDefinitionName: "Invoice",
  namesDefinitionId: null,
  totalCount: 1,
  returnedCount: 1,
  allCount: 1,
  withIncidentCount: 0,
  suspendedCount: null,
  instances: [
    {
      id: "pi-1",
      businessKey: "ORD-1",
      processDefinitionKey: "invoice",
      processDefinitionName: "Invoice",
      version: 1,
      suspended: false,
      hasIncident: false,
      startTime: null,
    },
  ],
  filters: { variables: [by("a"), by("b")] },
  fetchedAt: "2026-12-22T10:00:00.000Z",
}

const chips = () =>
  screen
    .getAllByRole("button", { name: /^Remove filter/ })
    .map((chip) => chip.getAttribute("aria-label"))

let client: ReturnType<typeof createTestQueryClient>
beforeEach(() => {
  client = createTestQueryClient()
})
afterEach(async () => {
  cleanup()
  await client.cancelQueries()
  client.clear()
})

function renderList(page?: Parameters<typeof renderCockpitOn>[4]) {
  const view = {
    section: "process-instances",
    processDefinitionKey: "invoice",
    variables: [by("a"), by("b")],
  } as const
  const list = { engines: ENGINES, instances: INSTANCES }
  return renderCockpitOn(client, boot("prod-a", ENGINES, view, INSTANCES), list, undefined, page)
}

describe("the instance list's conditions in the cockpit", () => {
  it("reads nothing for the conditions it opened on, whose page the start handed it", async () => {
    const { reads } = renderList()
    expect(await screen.findByText("ORD-1")).toBeDefined()
    expect(chips()).toEqual(["Remove filter a = 1", "Remove filter b = 1"])
    expect(reads(ENGINE_PROCESS_INSTANCES_DATA)).toEqual([])
  })

  it("come back from an instance as the reader left them", async () => {
    const { reads } = renderList()
    fireEvent.click(await screen.findByRole("button", { name: "Remove filter a = 1" }))
    await waitFor(() => expect(reads(ENGINE_PROCESS_INSTANCES_DATA)).toHaveLength(1))

    fireEvent.click(screen.getByText("ORD-1"))
    await waitFor(() => expect(trailLabels()).toHaveLength(4))
    expect(screen.queryByRole("button", { name: /^Remove filter/ })).toBeNull()

    const trail = within(screen.getByRole("navigation", { name: "Breadcrumb" }))
    fireEvent.click(trail.getByText("Instances"))
    expect(await screen.findByRole("button", { name: "Remove filter b = 1" })).toBeDefined()
    expect(chips()).toEqual(["Remove filter b = 1"])
    for (const read of reads(ENGINE_PROCESS_INSTANCES_DATA)) {
      expect(read).toMatchObject({ variables: [by("b")] })
    }
  })

  // The cockpit moves the focus to a new view's heading; the same list on other conditions is none.
  it("keep the focus in the list's bar as a chip leaves", async () => {
    renderList()
    fireEvent.click(await screen.findByRole("button", { name: "Remove filter b = 1" }))
    const left = screen.getByRole("button", { name: "Remove filter a = 1" })
    expect(document.activeElement).toBe(left)
    fireEvent.click(left)
    expect(document.activeElement).toBe(screen.getByRole("searchbox"))
  })

  // A business key takes the search field's place, so a text typed before would filter unseen.
  it("search nothing unseen once the host opens the list on a business key", async () => {
    const { reads, redeliver } = renderList()
    fireEvent.change(await screen.findByRole("searchbox"), { target: { value: "ORD-2" } })
    await waitFor(() =>
      expect(reads(ENGINE_PROCESS_INSTANCES_DATA).at(-1)).toMatchObject({ search: "ORD-2" }),
    )

    const filters = { businessKey: "ORD-1" }
    const view = {
      section: "process-instances",
      processDefinitionKey: "invoice",
      ...filters,
    } as const
    redeliver(boot("prod-a", ENGINES, view, { ...INSTANCES, filters }))
    await waitFor(() =>
      expect(reads(ENGINE_PROCESS_INSTANCES_DATA).at(-1)).toMatchObject({ businessKey: "ORD-1" }),
    )
    expect(screen.queryByRole("searchbox")).toBeNull()
    expect(reads(ENGINE_PROCESS_INSTANCES_DATA).at(-1)).not.toHaveProperty("search")
  })

  it("name a page's current entry anew, never adding one, and keep the search", async () => {
    const { location, reports } = fakeAddress()
    renderList({ startPage: "Pulse", location })
    const search = await screen.findByRole<HTMLInputElement>("searchbox")
    fireEvent.change(search, { target: { value: "ORD-1" } })
    fireEvent.click(screen.getByRole("button", { name: "Remove filter a = 1" }))
    fireEvent.click(await screen.findByRole("button", { name: "Remove filter b = 1" }))

    await waitFor(() => expect(reports).toHaveLength(3))
    expect(reports.map(({ entry }) => entry)).toEqual(["replace", "replace", "replace"])
    expect(reports[1]?.place.args).toMatchObject({ variables: [by("b")] })
    expect(reports[2]?.place.args).toEqual({
      view: "process-instances",
      engine: "prod-a",
      processDefinitionKey: "invoice",
    })
    expect(screen.getByRole<HTMLInputElement>("searchbox").value).toBe("ORD-1")
  })
})
