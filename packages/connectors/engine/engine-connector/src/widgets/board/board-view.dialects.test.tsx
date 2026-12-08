// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { TestViewHost, createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_BOARD_DATA } from "../../tool-names.js"
import type { BoardStartData } from "../../view-models.board.js"
import { NavProvider, type NavIntent } from "../navigation.js"
import { BOARD, RUNNING_INSTANCE } from "./board.test-support.js"
import { BoardView } from "./board-view.js"

afterEach(cleanup)

const CLUSTER = "c8-orders"
const ORDER_INSTANCE = "2251799813690412"
const ORDER_INCIDENT = "2251799813690467"

/** An open incident of `engine` at `elementId` of `instanceId`. */
const incidentOn = (engine: string, id: string, instanceId: string, elementId: string) => ({
  engine,
  incidents: [
    {
      id,
      instanceId,
      definition: { id: `${engine}:process`, bpmnProcessId: "process", version: 1 },
      elementId,
      type: "failedJob",
      message: "The card gateway is unreachable",
      createdAt: "2026-10-26T07:30:00.000Z",
    },
  ],
})

/**
 * A board over a Camunda 7 engine (`prod-a`) and a cluster: their instances with incident by
 * engine, and an open incident of each.
 */
const TWO_DIALECTS: BoardStartData = {
  ...BOARD,
  engines: [
    BOARD.engines[0],
    {
      name: CLUSTER,
      state: "ready",
      product: "Camunda 8",
      version: "8.9.28",
      totals: { running: 3, withIncident: 1 },
    },
  ],
  rows: [
    [
      {
        kind: "incidentSummary",
        widget: { widget: "incidentSummary", engines: ["prod-a", CLUSTER], groupBy: "engine" },
        engines: 2,
        known: 2,
        total: 3,
        rows: [
          { engine: "prod-a", withIncident: 2 },
          { engine: CLUSTER, withIncident: 1 },
        ],
      },
      {
        kind: "incidentList",
        widget: { widget: "incidentList", engines: ["prod-a", CLUSTER] },
        groups: [
          incidentOn("prod-a", "inc-1", RUNNING_INSTANCE, "approve"),
          incidentOn(CLUSTER, ORDER_INCIDENT, ORDER_INSTANCE, "charge"),
        ],
      },
    ],
  ],
  notes: [],
}

/** The board as the cockpit lists its engines' dialects, recording where its drills go. */
function renderBoard(): NavIntent[] {
  const intents: NavIntent[] = []
  render(
    <TestViewHost
      locale="en"
      host={{ timeZone: "UTC" }}
      client={createTestQueryClient()}
      tools={{ [ENGINE_BOARD_DATA]: () => TWO_DIALECTS }}
    >
      <NavProvider value={(intent) => intents.push(intent)}>
        <BoardView
          board="orders"
          data={TWO_DIALECTS}
          dialectOf={(engine) => (engine === CLUSTER ? "c8" : "c7")}
        />
      </NavProvider>
    </TestViewHost>,
  )
  return intents
}

describe("a board's drills onto a Camunda 7 engine and a cluster, each on the route that reads it", () => {
  it("opens each engine's count with incident at its incidents (#671 S9)", () => {
    const intents = renderBoard()
    const summary = screen.getByRole("region", { name: "Instances with incident" })
    for (const engine of ["prod-a", CLUSTER]) {
      fireEvent.click(within(summary).getByRole("button", { name: new RegExp(`^${engine}`) }))
    }
    expect(intents).toEqual([
      { type: "board-target", engine: "prod-a", view: { section: "incidents" } },
      { type: "board-target", engine: CLUSTER, view: { section: "incidents" } },
    ])
  })

  it("opens Camunda 7's incident at its view, the cluster's at the instance that holds it", () => {
    const intents = renderBoard()
    const rows = within(screen.getByRole("table", { name: "Incidents" })).getAllByRole("row", {
      name: /^Instance /,
    })
    for (const row of rows) fireEvent.click(row.querySelector("td")!)
    expect(intents).toEqual([
      {
        type: "board-target",
        engine: "prod-a",
        view: { section: "incident-detail", incidentId: "inc-1", label: "approve" },
      },
      {
        type: "board-target",
        engine: CLUSTER,
        view: {
          section: "instance-detail",
          processInstanceId: ORDER_INSTANCE,
          incidentId: ORDER_INCIDENT,
        },
      },
    ])
  })
})
