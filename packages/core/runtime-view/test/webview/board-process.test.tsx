import { afterEach, describe, expect, it, vi } from "vitest"
import type { BoardView, PanelState } from "../../src/core/protocol/index.js"
import { PROCESS_BOARD_VIEW } from "../../dev/webview/fixtures/process-board.js"
import {
  allParts,
  buttonNamed,
  findPart,
  getRole,
  mountApp,
  part,
  queryPart,
  waitForElement,
  type Harness,
} from "./harness.js"

function ready(view: BoardView): PanelState {
  return { status: "ready", view, refreshing: false }
}

function texts(root: ParentNode, selector: string): string[] {
  return [...root.querySelectorAll(selector)].map((element) => element.textContent.trim())
}

function partTexts(root: ParentNode, name: string): string[] {
  return allParts(root, name).map((element) => element.textContent.trim())
}

describe("the process widgets of a board", () => {
  let harness: Harness

  afterEach(() => {
    harness.unmount()
  })

  it("draws the deployed diagram with its counts and opens the process at a clicked count", async () => {
    harness = mountApp()
    harness.publish(ready(PROCESS_BOARD_VIEW))
    const cluster = await waitForElement<HTMLElement>(
      harness.root,
      `${part("board-card", { kind: "processDiagram" })} [data-badge-for="Activity_ShipOrder"]`,
    )
    const diagram = queryPart(harness.root, "board-card", { kind: "processDiagram" })!

    expect(diagram.textContent).toContain("local · v3, the latest version")
    expect(getRole(diagram, "region", { name: "Diagram of Order fulfillment on local" })).not.toBe(
      null,
    )
    cluster.querySelector<HTMLButtonElement>('[data-scope="withIncident"]')?.click()
    buttonNamed(diagram, "Open process").click()
    expect(harness.posted).toEqual([
      {
        type: "openBoardProcess",
        engine: "local",
        bpmnProcessId: "order-fulfillment",
        filter: { scope: "withIncident", elementId: "Activity_ShipOrder" },
        toSide: false,
      },
      {
        type: "openBoardProcess",
        engine: "local",
        bpmnProcessId: "order-fulfillment",
        filter: { scope: "running" },
        toSide: false,
      },
    ])
  })

  it("counts the running instances and the incidents of each element on the diagram", async () => {
    harness = mountApp()
    harness.publish(ready(PROCESS_BOARD_VIEW))
    const cluster = (elementId: string) =>
      waitForElement<HTMLElement>(
        harness.root,
        `${part("board-card", { kind: "processDiagram" })} [data-badge-for="${elementId}"]`,
      )
    const counts = (badges: HTMLElement) =>
      allParts(badges, "count-badge").map(
        (badge) => `${badge.dataset.variant ?? ""} ${badge.textContent.trim()}`,
      )

    expect(counts(await cluster("Activity_CheckCredit"))).toEqual(["running 4"])
    expect(counts(await cluster("Activity_ShipOrder"))).toEqual(["incident 3", "running 6"])
  })

  it("counts the incidents of an element the engine left undivided together, what runs a lower bound", async () => {
    const [[tile, ...others] = [], ...rows] = PROCESS_BOARD_VIEW.rows
    if (tile?.kind !== "processDiagram") throw new Error("the fixture's first tile is a diagram")
    const undivided = {
      ...PROCESS_BOARD_VIEW,
      rows: [
        [
          {
            ...tile,
            badges: [
              {
                elementId: "Activity_ShipOrder",
                active: 6,
                incidents: 12_000,
                incidentsInCalledInstances: null,
                undivided: true as const,
              },
            ],
          },
          ...others,
        ],
        ...rows,
      ],
    } satisfies BoardView
    harness = mountApp()
    harness.publish(ready(undivided))
    const cluster = await waitForElement<HTMLElement>(
      harness.root,
      `${part("board-card", { kind: "processDiagram" })} [data-badge-for="Activity_ShipOrder"]`,
    )

    expect(
      allParts(cluster, "count-badge").map(
        (badge) => `${badge.dataset.variant ?? ""} ${badge.textContent.trim()}`,
      ),
    ).toEqual(["propagated 12k", "running 6+"])
    expect(
      [...cluster.querySelectorAll("button")].map((button) => button.getAttribute("aria-label")),
    ).toEqual([
      "12k, Ship order: 12,000 incidents together, here, inside it and in called instances. Show the instances with an incident here.",
      "6+, Ship order: ≥\u00a06 instances running. Show the running instances here.",
    ])
    expect(
      harness.root.querySelector('g.djs-element[data-element-id="Activity_ShipOrder"]')?.classList,
    ).not.toContain("pulse-incident")
  })

  it("opens the process at a clicked element only where the diagram counts something", async () => {
    harness = mountApp()
    harness.publish(ready(PROCESS_BOARD_VIEW))
    const hit = (elementId: string) =>
      harness.root.querySelector(
        `${part("board-card", { kind: "processDiagram" })} g.djs-element[data-element-id="${elementId}"] .djs-hit`,
      )
    await waitForElement(
      harness.root,
      `${part("board-card", { kind: "processDiagram" })} [data-badge-for="Activity_CheckCredit"]`,
    )

    hit("Activity_ApproveOrder")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, button: 0 }),
    )
    hit("Activity_CheckCredit")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, button: 0 }),
    )

    expect(harness.posted).toEqual([
      {
        type: "openBoardProcess",
        engine: "local",
        bpmnProcessId: "order-fulfillment",
        filter: { scope: "running", elementId: "Activity_CheckCredit" },
        toSide: false,
      },
    ])
  })

  it("says why a diagram is missing", async () => {
    const unread = {
      ...PROCESS_BOARD_VIEW,
      rows: [
        [
          {
            kind: "processDiagram",
            widget: {
              widget: "processDiagram",
              title: "Unread",
              engines: ["prod-eu"],
              process: "order-fulfillment",
            },
            engine: "prod-eu",
          },
        ],
        ...PROCESS_BOARD_VIEW.rows,
      ],
    } satisfies BoardView
    harness = mountApp()
    harness.publish(ready(unread))
    await findPart(harness.root, "board-card", { kind: "processDiagram" })

    expect(
      texts(
        harness.root,
        `${part("board-card", { kind: "processDiagram" })} ${part("empty-hint")}`,
      ),
    ).toEqual([
      "The diagram was not read from prod-eu.",
      "order-fulfillment is not deployed on shop-test, or you may not have permission to see it.",
    ])
  })

  it("says in the board's notes, by the tile's title, where a diagram was too long to roll up", async () => {
    const tooLong = {
      ...PROCESS_BOARD_VIEW,
      notes: [
        { path: "layout", code: "ignoredKey" },
        {
          path: "rows[0].row[0]",
          code: "diagramTooLong",
          values: { title: "Order fulfillment", engine: "local" },
        },
      ],
    } satisfies BoardView
    harness = mountApp()
    harness.publish(ready(tooLong))
    const notes = await findPart(harness.root, "board-notes")

    expect(queryPart(notes, "strip-title")?.textContent).toBe("2 notes on this board.")
    const details = buttonNamed(notes, "Details")
    details.click()
    await vi.waitFor(() => {
      expect(details.getAttribute("aria-expanded")).toBe("true")
    })
    expect(document.getElementById(details.getAttribute("aria-controls") ?? "")?.textContent).toBe(
      [
        "layout is not a key this version of Pulse knows; Pulse shows the board without it",
        '"Order fulfillment" on local may show no count on a collapsed subprocess for what runs inside it, because the diagram is longer than Pulse reads',
      ].join("\n"),
    )
  })

  it("lists open incidents with their messages and opens the instance on its engine", async () => {
    harness = mountApp()
    harness.publish(ready(PROCESS_BOARD_VIEW))
    await waitForElement(harness.root, `${part("board-card", { kind: "incidentList" })} tbody tr`)
    const list = queryPart(harness.root, "board-card", { kind: "incidentList" })!

    expect(texts(list, "th")).toEqual(["Engine", "Process", "Element", "Message", "Since"])
    expect(texts(list, "tbody tr td:nth-child(4)")).toEqual([
      "Carrier API answered 503",
      "Carrier API answered 503",
    ])
    expect(partTexts(list, "group-note")).toEqual([
      "local: first 2, more open",
      "shop-test: not read",
    ])

    list.querySelector<HTMLTableRowElement>("tbody tr")?.click()
    expect(harness.posted).toEqual([
      {
        type: "openBoardInstance",
        engine: "local",
        instanceId: "4c1f0a2e-3c1d-instance",
        toSide: false,
      },
    ])
  })

  it("leaves out the engine column over one engine and says when nothing is open", async () => {
    const calm = {
      ...PROCESS_BOARD_VIEW,
      rows: [
        [
          {
            kind: "incidentList",
            widget: { widget: "incidentList", title: "Calm", engines: ["local"] },
            groups: [{ engine: "local", incidents: [] }],
          },
        ],
      ],
    } satisfies BoardView
    harness = mountApp()
    harness.publish(ready(calm))
    const list = await findPart(harness.root, "board-card", { kind: "incidentList" })

    expect(texts(list, "th")).toEqual(["Process", "Element", "Message", "Since"])
    expect(list.textContent).toContain("No open incident on the engines that answered.")
    expect(partTexts(list, "group-note")).toEqual(["local: 0 open"])
  })

  it("says so when no engine was read", async () => {
    const unread = {
      ...PROCESS_BOARD_VIEW,
      rows: [
        [
          {
            kind: "incidentList",
            widget: { widget: "incidentList", title: "Unread", engines: ["local"] },
            groups: [{ engine: "local" }],
          },
        ],
      ],
    } satisfies BoardView
    harness = mountApp()
    harness.publish(ready(unread))
    const list = await findPart(harness.root, "board-card", { kind: "incidentList" })

    expect(list.textContent).toContain("No engine was read.")
  })
})
