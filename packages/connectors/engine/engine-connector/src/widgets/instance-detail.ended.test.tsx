// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { InstanceDetailData } from "../view-models.js"
import { InstanceDetailWidget } from "./instance-detail.js"
import { instance } from "./write-path.test-support.js"

// #574: an instance its last task completed renders as ended now. It offers no hand-off that asks
// why it is stuck or proposes corrections, and where Camunda 7's history holds none of its
// variables (below history level audit) the tab counts them unknown and says so, never "0" and
// "No variables".

afterEach(() => {
  cleanup()
})

/** The instance once it ended, as a cluster reads it: no tokens, no open tasks. */
const endedOnCluster = (over: Partial<InstanceDetailData> = {}) =>
  instance({
    instance: { ...instance().instance, ended: true },
    activeActivityIds: [],
    openTasks: [],
    openTaskCount: 0,
    ...over,
  })

/** The instance once it ended on Camunda 7: its variables from its history. */
const ended = (over: Partial<InstanceDetailData> = {}) =>
  endedOnCluster({
    variables: { decision: { value: "approve", type: "String" } },
    variablesFromHistory: true,
    ...over,
  })

function renderDetail(data: InstanceDetailData, locale?: string) {
  render(
    <TestViewHost locale={locale}>
      <InstanceDetailWidget data={data} processInstanceId="pi-1" engine="prod" />
    </TestViewHost>,
  )
}

const variablesTab = () => screen.getByRole("tab", { name: /^(Variables|Variablen)/ })
const tabCount = () => variablesTab().querySelector('[data-slot="tab-count"] [aria-hidden]')

describe("an instance that ended", () => {
  it("offers no hand-off to find why it is stuck or to correct its variables", () => {
    renderDetail(instance({ openTasks: [], openTaskCount: 0 }))
    expect(screen.getByRole("button", { name: /^Find cause in chat/ })).toBeTruthy()
    expect(screen.getByRole("button", { name: /^Check variables in chat/ })).toBeTruthy()
    cleanup()

    renderDetail(ended())
    expect(screen.getByText("Ended")).toBeTruthy()
    expect(screen.queryByRole("button", { name: /^Find cause in chat/ })).toBeNull()
    expect(screen.queryByRole("button", { name: /^Check variables in chat/ })).toBeNull()
    // Its variables still show, read from its history, counted.
    expect(screen.getByText("decision")).toBeTruthy()
    expect(tabCount()?.textContent).toBe("1")
  })

  it("counts its variables unknown and says so where its history holds none", () => {
    renderDetail(ended({ variables: {} }))
    fireEvent.mouseDown(variablesTab())
    expect(tabCount()?.textContent).toBe("—")
    expect(
      screen.getByText(
        "This instance's history holds no variables. The engine keeps an ended instance's variables from history level audit on.",
      ),
    ).toBeTruthy()
    expect(screen.queryByText("No variables")).toBeNull()
  })

  it("in German too", () => {
    renderDetail(ended({ variables: {} }), "de")
    fireEvent.mouseDown(variablesTab())
    expect(
      screen.getByText(
        "Die Historie dieser Instanz enthält keine Variablen. Die Engine bewahrt die Variablen einer beendeten Instanz ab dem History-Level audit auf.",
      ),
    ).toBeTruthy()
  })

  it("keeps 0 and No variables where the runtime or a cluster read none", () => {
    renderDetail(instance({ openTasks: [], openTaskCount: 0, variables: {} }))
    expect(tabCount()?.textContent).toBe("0")
    expect(screen.getByText("No variables")).toBeTruthy()
    cleanup()

    renderDetail(endedOnCluster({ variables: {} }))
    expect(tabCount()?.textContent).toBe("0")
    expect(screen.getByText("No variables")).toBeTruthy()
  })
})
