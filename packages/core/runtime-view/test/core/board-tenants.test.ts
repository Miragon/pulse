import { BpmnProcessId, DefinitionId, TenantId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { BoardPanel } from "../../src/core/boards/board-panel.js"
import { boardFixture, stubbed, summary } from "./support/board-fixture.js"

function inTenant(tenant: string, withIncident: number) {
  const row = summary("label", 2, withIncident)
  return {
    ...row,
    latest: { ...row.latest, id: DefinitionId(`label:${tenant}`), tenantId: TenantId(tenant) },
  }
}

const SHOP = stubbed({
  describeEngine: () => Promise.resolve({ product: "Engine", version: "7.24" }),
  listDefinitions: () => Promise.resolve([inTenant("north", 2), inTenant("south", 3)]),
  getDiagramXml: () => Promise.resolve('<definitions><process id="label"/></definitions>'),
  getElementStatistics: () => Promise.resolve([]),
})

const SUMMARY = { widget: "incidentSummary", props: { groupBy: "process" } }

function openLabel(panel: BoardPanel, scope: "running" | "withIncident", tenantId?: string) {
  return panel.handle({
    type: "openBoardProcess",
    engine: "shop",
    bpmnProcessId: "label",
    ...(tenantId === undefined ? {} : { tenantId }),
    filter: { scope },
    toSide: false,
  })
}

async function opened(widget: unknown = SUMMARY) {
  const board = { title: "Labels", engines: ["shop"], rows: [{ row: [widget] }] }
  const fixture = boardFixture(board, [{ name: "shop", runtime: SHOP }])
  const panel = new BoardPanel(fixture.context)
  await panel.handle({ type: "ready" })
  return { fixture, panel }
}

describe("an incident summary per process over a key in two tenants, a row each (F17)", () => {
  test("targets a row per tenant, each naming its tenant", async () => {
    const { fixture } = await opened()

    const [tile] = fixture.view().rows[0] ?? []
    const targets = tile?.kind === "incidentSummary" ? tile.targets : []
    expect(targets.map(({ bpmnProcessId, tenantId }) => [bpmnProcessId, tenantId])).toEqual([
      ["label", "south"],
      ["label", "north"],
    ])
  })

  test("opens the process panel of a row's own tenant, never a tenant no row names", async () => {
    const { fixture, panel } = await opened()

    await openLabel(panel, "withIncident", "south")
    await openLabel(panel, "withIncident", "east")
    await openLabel(panel, "withIncident")

    expect(fixture.navigation.openDefinition.mock.calls).toEqual([
      [
        "shop",
        { bpmnProcessId: BpmnProcessId("label"), tenantId: TenantId("south") },
        { scope: "withIncident" },
        { toSide: false },
      ],
    ])
  })
})

describe("a diagram of a key in two tenants (W2-7)", () => {
  const diagram = (props: Record<string, string>) => ({
    widget: "processDiagram",
    props: { process: "label", ...props },
  })

  test("draws the tenant its widget names and opens that process alone", async () => {
    const { fixture, panel } = await opened(diagram({ tenant: "south" }))

    const [tile] = fixture.view().rows[0] ?? []
    expect(tile).toMatchObject({ kind: "processDiagram", latest: { tenantId: "south" } })
    await openLabel(panel, "running", "north")
    await openLabel(panel, "running")
    await openLabel(panel, "running", "south")

    expect(fixture.navigation.openDefinition.mock.calls).toEqual([
      [
        "shop",
        { bpmnProcessId: BpmnProcessId("label"), tenantId: TenantId("south") },
        { scope: "running" },
        { toSide: false },
      ],
    ])
  })

  test("without a tenant draws the first tenant's by id and opens that process in its tenant", async () => {
    const { fixture, panel } = await opened(diagram({}))

    const [tile] = fixture.view().rows[0] ?? []
    expect(tile).toMatchObject({ kind: "processDiagram", latest: { tenantId: "north" } })
    await openLabel(panel, "running")
    await openLabel(panel, "running", "north")

    expect(fixture.navigation.openDefinition.mock.calls).toEqual([
      [
        "shop",
        { bpmnProcessId: BpmnProcessId("label"), tenantId: TenantId("north") },
        { scope: "running" },
        { toSide: false },
      ],
    ])
  })
})
