// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "../index.js"
import { BpmnDiagram } from "./bpmn-diagram.js"
import type { DiagramDecoration } from "./diagram-marks.js"
import { FakeViewer } from "./fake-viewer.test-support.js"

vi.mock("bpmn-js/lib/NavigatedViewer", async () => ({
  default: (await import("./fake-viewer.test-support.js")).FakeViewer,
}))

const XML = `<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL">
  <bpmn:process id="order" name="Order">
    <bpmn:callActivity id="Call_Ship" name="Ship order" />
    <bpmn:callActivity id="Call_Pack" name="Pack order" />
  </bpmn:process>
</bpmn:definitions>`

/**
 * Two call activities whose engine counted their incidents together with those they called: one
 * with 4 instances known to run there, one with none known.
 */
const UNDIVIDED: DiagramDecoration[] = [
  {
    elementId: "Call_Ship",
    counts: [
      { kind: "running", count: 4, atLeast: true },
      { kind: "incidentsInCalledInstances", count: 12_000, undivided: true },
    ],
    incident: false,
  },
  {
    elementId: "Call_Pack",
    counts: [
      { kind: "incidentsInCalledInstances", count: 10_001, undivided: true },
      { kind: "running", count: 0, atLeast: true },
    ],
    incident: false,
  },
]

async function drawn(locale: "en" | "de", onSelect?: () => void) {
  setFormatLocale({ language: locale, locale, timeZone: "UTC" })
  FakeViewer.elements = [
    { id: "Call_Ship", type: "bpmn:CallActivity" },
    { id: "Call_Pack", type: "bpmn:CallActivity" },
  ]
  render(
    <LocaleProvider locale={locale}>
      <BpmnDiagram xml={XML} ariaLabel="Order" decorations={UNDIVIDED} onSelect={onSelect} />
    </LocaleProvider>,
  )
  await waitFor(() => {
    expect(document.querySelectorAll(".pulse-badge-anchor > *")).toHaveLength(2)
  })
}

/** Each badge of an element as `[kind, undivided, text]`. */
function badgesOf(elementId: string) {
  return [...document.querySelectorAll(`[data-badge-for=${elementId}] [data-part]`)].map(
    (badge) => [
      badge.getAttribute("data-kind"),
      badge.getAttribute("data-undivided"),
      badge.textContent,
    ],
  )
}

afterEach(() => {
  cleanup()
  FakeViewer.instances.length = 0
  setFormatLocale(undefined)
})

describe("BpmnDiagram: incidents an engine left undivided", () => {
  it("draws their sum in the quiet badge and what runs there as a lower bound, outlining nothing", async () => {
    await drawn("en")
    expect(badgesOf("Call_Ship")).toEqual([
      ["incidentsInCalledInstances", "true", "12k"],
      ["running", null, "4+"],
    ])
    expect(badgesOf("Call_Pack")).toEqual([
      ["incidentsInCalledInstances", "true", "10k"],
      ["running", null, "0+"],
    ])
    expect(FakeViewer.instances.at(-1)?.markers).toEqual([])
  })

  it("names the sum as incidents together and the lower bound as one, in the locale's language", async () => {
    await drawn("en", vi.fn())
    expect(
      screen.getByRole("button", {
        name: "12k, Ship order: 12,000 incidents together, here, inside it and in called instances",
      }),
    ).toBeTruthy()
    expect(
      screen.getByRole("button", { name: "4+, Ship order: ≥\u00a04 instances running" }),
    ).toBeTruthy()
    cleanup()
    await drawn("de", vi.fn())
    expect(
      screen.getByRole("button", {
        name: "Ship order: 12.000 Incidents zusammen, hier, darin und in aufgerufenen Instanzen",
      }),
    ).toBeTruthy()
  })
})
