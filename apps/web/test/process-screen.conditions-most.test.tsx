// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { InstanceListFilterData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { BPMN_XML_FEED } from "../src/screens/instance/instance-feed.js"
import {
  INSTANCES_FEED,
  PROCESS_SCREEN_FEED,
  VARIABLE_NAMES_FEED,
} from "../src/screens/process/process-feed.js"
import { ProcessScreen } from "../src/screens/process/process-screen.js"
import { WIDE } from "../src/screens/use-wide.js"
import { reset } from "./bpmn-viewer.test-support.js"

/**
 * The condition dialog of the process screen's list takes as many conditions as the engine's list
 * does (#980): a Camunda 7 engine's 3, which the server refuses past before it reads, a cluster's
 * 5, by the dialect the engine list names.
 */

vi.mock("bpmn-js/lib/NavigatedViewer", async () => ({
  default: (await import("./bpmn-viewer.test-support.js")).FakeViewer,
}))

beforeEach(() => {
  reset()
  window.matchMedia = ((query: string) => ({
    matches: query === WIDE,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
})

afterEach(cleanup)

const ROUTE = { name: "route", operator: "equals", value: "review" } as const

const THREE: InstanceListFilterData = { scope: "running", variables: [ROUTE, ROUTE, ROUTE] }

function renderScreen(dialect: string) {
  render(
    <TestViewHost
      tools={{
        engine_list_engines: { engines: [{ id: "prod-a", dialect }] },
        [PROCESS_SCREEN_FEED]: { ...WORLD_SCREENS.process, webApp: null },
        [INSTANCES_FEED]: WORLD_SCREENS.instanceList,
        [VARIABLE_NAMES_FEED]: { definitionId: "pulse-order:2", names: [], refused: [] },
        [BPMN_XML_FEED]: { processDefinitionId: "pulse-order:2", bpmnXml: "<definitions/>" },
      }}
      locale="en"
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <ProcessScreen
        engine="prod-a"
        process={{ key: "pulse-order" }}
        filter={THREE}
        navigate={() => {}}
        onFilter={() => {}}
        onVersion={() => {}}
      />
    </TestViewHost>,
  )
}

/** Opens the dialog to add a fourth condition and applies one. */
async function applyFourth(): Promise<HTMLDialogElement> {
  fireEvent.click(await screen.findByRole("button", { name: "Filter by variables, 3 conditions" }))
  const dialog = document.querySelector("dialog")!
  const name = within(dialog).getByRole("combobox", { name: "Name" })
  fireEvent.change(name, { target: { value: "amount" } })
  fireEvent.change(within(dialog).getByRole("textbox", { name: "Value" }), {
    target: { value: "4" },
  })
  fireEvent.submit(dialog.querySelector("form")!)
  return dialog
}

describe("the process screen's condition dialog", () => {
  it("takes 3 conditions on a Camunda 7 engine", async () => {
    renderScreen("c7")
    const dialog = await applyFourth()
    expect(within(dialog).getByRole("alert").textContent).toBe("Use 3 conditions or fewer.")
  })

  it("takes a fourth on a Camunda 8 cluster", async () => {
    renderScreen("c8")
    const dialog = await applyFourth()
    expect(within(dialog).queryByRole("alert")).toBeNull()
  })
})
