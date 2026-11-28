// @vitest-environment happy-dom
import { cleanup, render, within } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import type { FindScreenData } from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { editorSlots } from "../slots.test-support.js"
import { FindHistoryNotice } from "./find-history-notice.js"
import { FindResults } from "./find-results.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const DEFINITION = { id: "order:1", bpmnProcessId: "order", version: 1, name: "Order" }

/** A business key's hits on a Camunda 8 cluster: the root first, the instance it called below. */
const C8_FOUND: FindScreenData = {
  engine: "orders-c8",
  asOf: "2026-11-28T09:00:00.000Z",
  hits: [
    {
      id: "2251799813690412",
      definition: DEFINITION,
      state: "running",
      hasIncident: false,
      businessKey: "ORD-9",
    },
    {
      id: "2251799813690477",
      definition: { ...DEFINITION, id: "label:1", bpmnProcessId: "label", name: "Label" },
      state: "running",
      hasIncident: true,
      businessKey: "ORD-9",
      called: true,
    },
  ],
  cut: false,
  historyGap: null,
}

function shown(found: FindScreenData, locale = "en") {
  const { slots } = editorSlots()
  return render(
    <LocaleProvider locale={locale}>
      <FindResults found={[found]} text="ORD-9" most={20} slots={slots} />
    </LocaleProvider>,
  ).container
}

const notice = (
  found: Pick<FindScreenData, "engine" | "historyGap" | "searchedRuntime">,
  locale = "en",
) =>
  render(
    <LocaleProvider locale={locale}>
      <FindHistoryNotice found={found} />
    </LocaleProvider>,
  ).container.textContent

describe("the instances a business key finds", () => {
  it("mark the one another instance called, quietly, below the root, and name it so", () => {
    const container = shown(C8_FOUND)
    const rows = [...container.querySelectorAll("tbody tr")]

    expect(
      rows.map((row) => row.querySelector("[data-part=find-called]")?.textContent ?? null),
    ).toEqual([null, "called"])
    expect(
      within(container).getByTitle("Another instance called it and handed it this business key"),
    ).toBeTruthy()
  })

  it("speak German", () => {
    expect(shown(C8_FOUND, "de").querySelector("[data-part=find-called]")?.textContent).toBe(
      "aufgerufen",
    )
  })
})

describe("the note under the rows of an engine that holds more with the business key", () => {
  const cutOn = (runtimeHits?: true): FindScreenData => ({
    ...C8_FOUND,
    engine: "prod-a",
    cut: true,
    ...(runtimeHits === undefined ? {} : { runtimeHits }),
  })
  const note = (found: FindScreenData, locale = "en") =>
    shown(found, locale).querySelector("[data-part=find-cut]")?.textContent

  it("promises the newest where the history alone listed them", () => {
    expect(note(cutOn())).toBe(
      "prod-a has more instances with this business key. The list shows the newest 20.",
    )
  })

  it("promises no newest where running instances came from the runtime, in the engine's order", () => {
    expect(note(cutOn(true))).toBe(
      "prod-a has more instances with this business key. The list shows 20. Running instances come in the engine's order.",
    )
    expect(note(cutOn(true), "de")).toBe(
      "prod-a hat mehr Instanzen mit diesem Geschäftsschlüssel. Die Liste zeigt 20. Laufende Instanzen stehen in der Reihenfolge der Engine.",
    )
  })
})

describe("the strip of an engine whose history misses running instances", () => {
  it("says the search still finds a running instance where it read the runtime's, an ended one not", () => {
    const gap = { running: 3, counted: 0 }

    expect(notice({ engine: "prod-a", historyGap: gap, searchedRuntime: true })).toBe(
      "Running instances are missing from the history of prod-aThe engine's history holds 0 of 3 running instances. The search still finds a running instance by its ID or business key, an ended one not without the history.",
    )
    expect(notice({ engine: "prod-a", historyGap: gap, searchedRuntime: true }, "de")).toContain(
      "Eine laufende Instanz findet die Suche trotzdem über ihre ID oder ihren Geschäftsschlüssel, eine beendete ohne die Historie nicht.",
    )
    expect(notice({ engine: "prod-a", historyGap: gap })).toContain(
      "The search finds only the instances in the history.",
    )
  })
})
