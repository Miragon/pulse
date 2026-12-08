// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import type { CauseFilterData, CauseListData, CauseListsData } from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { IncidentsByCause, type IncidentsByCauseProps } from "./incidents-by-cause.js"
import {
  bodyRows,
  C8_PROD,
  cause,
  head,
  inboxSlots,
  list,
  merged,
  NOW,
  PROD_1,
  PROD_2,
  STOPPED,
  UNKNOWN_CLUSTER,
} from "./causes.test-support.js"

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(NOW)
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

function shown(
  causes: CauseListsData,
  over: Partial<IncidentsByCauseProps> & { filter?: CauseFilterData; locale?: string } = {},
) {
  const { locale = "en", filter = {}, ...props } = over
  return render(
    <LocaleProvider locale={locale}>
      <IncidentsByCause
        causes={causes}
        filter={filter}
        onOlder={vi.fn()}
        slots={inboxSlots().slots}
        {...props}
      />
    </LocaleProvider>,
  ).container
}

const summary = (container: HTMLElement) =>
  [...container.querySelectorAll("[data-part=causes-summary] p")].map((line) => line.textContent)

const empty = (engine: string) => list(engine, [], [])

describe("IncidentsByCause: an engine that failed or is not read yet", () => {
  it("counts on the engines read alone and adds no row and no count for one that failed", () => {
    const container = shown(merged([PROD_2], ["prod-4"]))

    expect(summary(container)).toEqual([
      "12 open incidents in 1 process on 1 of 2 engines, all versions; 3 in the last hour.",
    ])
    expect(container.textContent).not.toContain("prod-4")
  })

  it("names the engines still reading, which the summary counts among those in view", () => {
    const container = shown(merged([PROD_2]), { reading: ["prod-3", "prod-5"] })

    expect(summary(container)).toEqual([
      "12 open incidents in 1 process on 1 of 3 engines, all versions; 3 in the last hour.",
      "Still reading prod-3, prod-5.",
    ])
  })

  it("says a cluster that lists no process to Pulse has unknown incidents, never 0", () => {
    const beside = shown(merged([PROD_2, UNKNOWN_CLUSTER]))
    expect(summary(beside)).toEqual([
      "12 open incidents in 1 process on 1 of 2 engines, all versions; 3 in the last hour.",
      "Pulse sees no process on c8-dark, so the engine's incidents are unknown.",
    ])
    cleanup()
    const alone = shown(merged([UNKNOWN_CLUSTER]))
    expect(summary(alone)).toEqual([
      "Pulse sees no process on c8-dark, so the engine's incidents are unknown.",
    ])
    expect(alone.querySelector("table")).toBeNull()
  })

  it("never sums what a Camunda 7 engine holds outside any process into its processes", () => {
    const causes = merged([PROD_1])
    const container = shown(causes)

    expect(causes.engines[0]?.unread).toEqual(["outsideAnyProcess"])
    expect(summary(container)[0]).toMatch(/^1,348 open incidents in 3 processes, /)
    expect(container.textContent).not.toMatch(/outside/i)
  })
})

describe("IncidentsByCause: no cause", () => {
  it("says on how many engines it found none, on the engines read where one failed, or on the one engine", () => {
    expect(bodyRows(shown(merged([empty("prod-1"), empty("prod-2")])))).toEqual([
      "empty: No open incidents on the 2 engines.",
    ])
    cleanup()
    expect(bodyRows(shown(merged([empty("prod-1")], ["prod-4"])))).toEqual([
      "empty: No open incidents on the 1 engine read.",
    ])
    cleanup()
    const one = shown(merged([empty("prod-1")]))
    expect(bodyRows(one)).toEqual(["empty: No open incidents on prod-1."])
    expect(summary(one)).toEqual([])
  })

  it("says nothing matches the filters, and offers to clear them where the surface can", () => {
    const onClear = vi.fn()
    const container = shown(merged([empty("prod-1")]), { filter: { search: "nope" }, onClear })

    expect(bodyRows(container)).toEqual([
      "empty: No open incidents match these filters.Clear filters",
    ])
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
    expect(onClear).toHaveBeenCalledOnce()
    cleanup()
    const without = shown(merged([empty("prod-1")]), { filter: { tenantId: null } })
    expect(bodyRows(without)).toEqual(["empty: No open incidents match these filters."])
  })
})

describe("IncidentsByCause: a search, which changes no count and shows a process it finds a cause of or names", () => {
  const searched = (search: string) =>
    list(
      "prod-1",
      [
        head("order", { name: "Order", incidents: 1212, read: 728 }),
        head("label", { incidents: 4, read: 0 }),
      ],
      search === "charge" ? [cause("order", "charge", { count: 700, countAtLeast: true })] : [],
      { filter: { search }, read: { ...STOPPED } },
    )

  it("shows the processes whose causes it finds alone, under their heads", () => {
    const container = shown(merged([searched("charge")]), { filter: { search: "charge" } })

    expect(bodyRows(container)).toEqual([
      "head: Order order · 1,212 open incidents",
      "charge | Failed job | charge failed | 0 | 1m ago | ≥\u00a0700",
      "foot: Only the newest 728 of this process are grouped here. Show this process alone",
    ])
  })

  it("says nothing matches where it finds no cause, with the way out, and keeps the counts above", () => {
    const onClear = vi.fn()
    const container = shown(merged([searched("nowhere")]), {
      filter: { search: "nowhere" },
      onClear,
    })

    expect(bodyRows(container)).toEqual([
      "empty: No open incidents match these filters.Clear filters",
    ])
    expect(summary(container)[0]).toMatch(/^1,216 open incidents in 2 processes, all versions; /)
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }))
    expect(onClear).toHaveBeenCalledOnce()
  })

  it("keeps a process the search names whose incidents the stopped read did not reach, with its foot", () => {
    // The builder's answer to " AUDIT " over a read stopped at 5 (its pin in the screens' search
    // test): every head kept, none of Audit's incidents read, so no cause of it.
    const answer: CauseListData = {
      engine: "prod-a",
      asOf: "2026-12-08T10:00:00.000Z",
      filter: { search: " AUDIT " },
      read: { limit: 5, incidents: 5, complete: false, olderBefore: "2026-12-08T09:50:00.001Z" },
      totals: { processes: 2, incidents: 8, lastHour: 5, lastHourAtLeast: true },
      processes: [
        {
          bpmnProcessId: "order",
          name: "Order",
          running: 15,
          withIncident: 5,
          incidents: 5,
          read: 5,
          lastHour: 5,
          lastHourAtLeast: true,
          moreCauses: 0,
        },
        {
          bpmnProcessId: "audit",
          name: "Audit",
          running: 13,
          withIncident: 3,
          incidents: 3,
          read: 0,
          lastHour: 0,
          lastHourAtLeast: true,
          moreCauses: 0,
        },
      ],
      groups: [],
      types: ["failedJob"],
    }
    const container = shown(merged([answer]), { filter: { search: " AUDIT " } })

    expect(bodyRows(container)).toEqual([
      "head: Audit audit · 3 open incidents",
      "foot: Its incidents are older than those grouped here. Show this process alone",
    ])
    expect(summary(container)[0]).toMatch(/^8 open incidents in 2 processes, all versions; /)
  })

  it("keeps a process without causes read where the search is blank", () => {
    const container = shown(merged([searched(" ")]), { filter: { search: " " } })

    expect(bodyRows(container).at(-1)).toBe(
      "foot: Its incidents are older than those grouped here. Show this process alone",
    )
  })
})

describe("IncidentsByCause in German", () => {
  it("words the summary, the heads, the rows and the feet in German, the counts in the view's locale", () => {
    setFormatLocale({ language: "de", locale: "de-DE", timeZone: "UTC" })
    const container = shown(merged([PROD_1, PROD_2, C8_PROD], ["prod-4"]), {
      locale: "de",
      reading: ["prod-3"],
    })

    expect(summary(container)).toEqual([
      "≥ 11.360 offene Incidents in 4 Prozessen auf 3 von 5 Engines, alle Versionen; 64 in der letzten Stunde. Gruppiert aus den neuesten Incidents jeder Engine, mit ≥, wo Pulse nicht alle gelesen hat.",
      "Pulse liest noch prod-3.",
    ])
    expect([...container.querySelectorAll("thead th")].map((head) => head.textContent)).toEqual([
      "Element",
      "Typ",
      "Ursache",
      "Engines",
      "Letzte Stunde",
      "Neuester",
      "Incidents",
    ])
    const rows = bodyRows(container)
    expect(rows[1]).toBe(
      "card | Job ohne Versuche | card failed | c8-prod | 37 | vor 1 Min. | ≥ 912",
    )
    expect(rows.filter((row) => row.startsWith("foot:"))).toEqual([
      "foot: Nur die neuesten 912 dieses Prozesses sind hier gruppiert. Zeig nur diesen Prozess",
      "foot: Nur die neuesten 740 dieses Prozesses sind hier gruppiert. Zeig nur diesen Prozess",
      "foot: 12 weitere Ursachen. Zeig nur diesen Prozess",
      "foot: Seine Incidents sind älter als die hier gruppierten. Zeig nur diesen Prozess",
    ])
    expect(rows).toContain("head: Label label · Mandant north · 96 offene Incidents")
    cleanup()
    const one = shown(merged([list("prod-1", [head("order")], [cause("order", "charge")])]), {
      locale: "de",
    })
    expect(summary(one)).toEqual([
      "1 offener Incident in 1 Prozess, alle Versionen; 0 in der letzten Stunde.",
    ])
    expect(bodyRows(one)[0]).toBe("head: order · 1 offener Incident")
  })

  it("says no cause in German", () => {
    const container = shown(merged([empty("prod-1"), empty("prod-2")], ["prod-4"]), {
      locale: "de",
    })

    expect(bodyRows(container)).toEqual([
      "empty: Keine offenen Incidents auf den 2 gelesenen Engines.",
    ])
  })
})
