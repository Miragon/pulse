// @vitest-environment happy-dom
import { act } from "react"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { formatCount, resolveUiMessages, type PageErrorCode } from "@miragon/pulse-ui"
import { setFormatLocale } from "@miragon/pulse-ui/format"
import {
  ARTIFACT_PAGE_HINTS,
  mountClaudeArtifact,
} from "@miragon/pulse-widget-shell/claude-artifact"
import {
  createTestQueryClient,
  describePageFailure,
  PageCallError,
  playRecording,
  type PlayedCall,
  type ToolCaller,
  type ToolResult,
} from "@miragon/pulse-widget-shell/widgets"
import { afterEach, describe, expect, it, vi } from "vitest"
import { pageOf, type Fixture } from "../fixtures/fixture.ts"
import { ConnectorApp } from "../src/connector-app.tsx"
import {
  translateConnector,
  translatorOf,
  type ConnectorMessageKey,
} from "../src/connector-messages.ts"
import { DAYS, dayLabel, type TicketsPerDayAnswer } from "../src/data/connector-reads.ts"
import { CONNECTOR_NAME, VARIANT_TOOLS } from "../src/page.config.ts"
import { recordingOf } from "./recordings.ts"

/**
 * The page of a server of your own, the `connector` variant, mounted as the artifact mounts it,
 * its calls replayed from its recording (the page's own, else the template's example
 * `first-line.json` of the example support desk, test/support-desk.ts): its sections, its call
 * budget, a day the server does not know, an answer short of a day or without one, and a schema's
 * refusal, which fails the sections of its read alone in words that name the connector. Its words
 * come from its catalog and the kit's, never spelled out here. test/connector-render.test.tsx holds
 * a section whose content throws.
 */

/** The page's recording; a copy without one skips these tests. */
const EXAMPLE = recordingOf("connector")
const fixture: Fixture = EXAMPLE ?? { asOf: "", timeZone: "UTC", page: "", calls: [] }
const TOOLS = VARIANT_TOOLS.connector

/** The calls a load makes of each connector at most (CLAUDE.md, "Your own connector"). */
const CALLS_PER_CONNECTOR = 3

const en = (key: ConnectorMessageKey) => translateConnector("en", key)
const de = (key: ConnectorMessageKey) => translateConnector("de", key)
const KIT = resolveUiMessages("en")

let unmount: (() => void) | undefined

afterEach(async () => {
  await act(async () => unmount?.())
  unmount = undefined
  document.body.replaceChildren()
  document.documentElement.lang = ""
  setFormatLocale(undefined)
  vi.restoreAllMocks()
})

interface PageOptions {
  readonly locale?: string
  readonly fail?: string[]
  /** Rewrites the recorded answer of the days' tool. */
  readonly answer?: (recorded: TicketsPerDayAnswer & Record<string, unknown>) => unknown
}

/** Mounts the page as the artifact does, on the recording; `calls` lists every call made. */
async function mountPage(options: PageOptions = {}): Promise<{ calls: PlayedCall[] }> {
  const calls: PlayedCall[] = []
  const played = playRecording(fixture, {
    fail: options.fail,
    tools: TOOLS,
    connector: CONNECTOR_NAME,
    onCall: (call) => calls.push(call),
  })
  const callTool: ToolCaller = async (tool, args, callOptions) => {
    const recorded: ToolResult = await played.callTool(tool, args, callOptions)
    if (options.answer === undefined || recorded.isError === true) return recorded
    const answer = recorded.structuredContent as TicketsPerDayAnswer & Record<string, unknown>
    return { structuredContent: options.answer(answer) as Record<string, unknown> }
  }
  const container = document.createElement("div")
  document.body.appendChild(container)
  await act(async () => {
    unmount = mountClaudeArtifact(() => <ConnectorApp pageKey={pageOf(fixture)} />, {
      connector: CONNECTOR_NAME,
      container,
      client: createTestQueryClient(),
      locale: options.locale ?? "en-US",
      ...played,
      callTool,
    })
  })
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull(), {
    timeout: 10_000,
  })
  return { calls }
}

/** The chart's table, which a screen reader reads in the chart's place. */
const chartTable = () => screen.getByRole("table", { name: en("perDay.chart") })

/** The counts the chart's table says for the day `date`, in its columns' order. */
function countsOn(date: string): string[] {
  const day = within(chartTable()).getByRole("rowheader", { name: dayLabel(date) })
  const row = day.closest("tr")
  if (row === null) throw new Error(`No row for ${date}`)
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent)
}

/** The recorded days with the one at `index` rewritten by `change`. */
const withDay =
  (index: number, change: (day: TicketsPerDayAnswer["days"][number]) => unknown) =>
  (answer: TicketsPerDayAnswer & Record<string, unknown>) => ({
    ...answer,
    days: answer.days.map((day, i) => (i === index ? change(day) : day)),
  })

/** The recorded days, each rewritten by `change`. */
const allDays =
  (change: (day: TicketsPerDayAnswer["days"][number]) => TicketsPerDayAnswer["days"][number]) =>
  (answer: TicketsPerDayAnswer & Record<string, unknown>) => ({
    ...answer,
    days: answer.days.map(change),
  })

const recordedDays = () =>
  (fixture.calls[0]?.result.structuredContent as TicketsPerDayAnswer | undefined)?.days ?? []

describe.runIf(EXAMPLE !== undefined)("the page of your own server on its recording", () => {
  it("shows the queue, its key figures and its chart with the table behind it, and no failure", async () => {
    await mountPage()
    expect(screen.getByRole("heading", { level: 1 }).textContent).not.toBe("")
    expect(screen.getAllByRole("main")).toHaveLength(1)
    const figures = screen.getByRole("region", { name: en("kpi.title") })
    expect(within(figures).getByText(en("kpi.open"))).toBeDefined()
    expect(within(figures).getByText(en("kpi.waiting"))).toBeDefined()
    expect(screen.getByRole("heading", { level: 2, name: en("perDay.title") })).toBeDefined()
    // The table behind the chart: a row a day, a column a series, hidden by its box.
    const table = chartTable()
    expect(table.closest('[data-slot="chart-table"]')?.getAttribute("class")).toBe("sr-only")
    expect(within(table).getAllByRole("row")).toHaveLength(recordedDays().length + 1)
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((head) => head.textContent),
    ).toEqual([en("perDay.day"), en("perDay.opened"), en("perDay.solved")])
    expect(screen.queryAllByRole("alert")).toEqual([])
  })

  it("makes at most three calls a load per connector, of every tool of PAGE_TOOLS, naming it", async () => {
    const { calls } = await mountPage()
    const byConnector = new Map<string, number>()
    for (const call of calls) {
      const connector = call.options.connector ?? CONNECTOR_NAME
      byConnector.set(connector, (byConnector.get(connector) ?? 0) + 1)
    }
    expect([...byConnector.keys()]).toEqual([CONNECTOR_NAME])
    for (const [connector, made] of byConnector) {
      expect(made, `${connector}: a load's budget`).toBeLessThanOrEqual(CALLS_PER_CONNECTOR)
    }
    expect(new Set(calls.map((call) => call.tool))).toEqual(new Set(TOOLS))
    // Both reads check the one call's answer: the server is asked once.
    expect(calls).toHaveLength(TOOLS.length)
  })

  it("shows a day the server does not know as unknown, never as 0: — on focus, in words in the table", async () => {
    // happy-dom lays nothing out: the plot draws at the width its container measures.
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      () =>
        ({ width: 640, height: 0, left: 0, top: 0, right: 640, bottom: 0, x: 0, y: 0 }) as DOMRect,
    )
    await mountPage({ answer: withDay(1, (day) => ({ ...day, opened: null, solved: null })) })
    const date = recordedDays()[1]?.date ?? ""
    expect(countsOn(date)).toEqual([KIT.count.unknown, KIT.count.unknown])
    // The plot is one tab stop: Home and the arrow keys show a day's figures in its tooltip.
    const plot = screen.getByRole("group", { name: en("perDay.chart") })
    fireEvent.focus(plot)
    fireEvent.keyDown(plot, { key: "Home" })
    fireEvent.keyDown(plot, { key: "ArrowRight" })
    const tooltip = document.querySelector('[data-slot="chart-tooltip"]')?.textContent ?? ""
    expect(tooltip).toContain(dayLabel(date))
    expect(tooltip).toContain(formatCount(null))
    expect(tooltip).not.toMatch(/\b0\b/)
  })

  it("fails the chart alone where its schema refuses the answer, naming the connector, without Try again", async () => {
    // A count as text: the days' schema refuses it, the key figures' schema reads no day.
    await mountPage({ answer: withDay(0, (day) => ({ ...day, opened: "12" })) })
    const alerts = screen.getAllByRole("alert")
    expect(alerts).toHaveLength(1)
    const chart = screen.getByRole("region", { name: en("perDay.title") })
    expect(within(chart).getByRole("alert")).toBe(alerts[0])
    const title = alerts[0]?.textContent ?? ""
    expect(title).toContain(CONNECTOR_NAME)
    expect(title).toContain(ARTIFACT_PAGE_HINTS.en.unexpectedAnswer ?? "")
    expect(within(chart).queryByRole("button", { name: KIT.common.retry })).toBeNull()
    expect(within(chart).getByText(KIT.common.details)).toBeDefined()
    expect(screen.getByText(en("kpi.open"))).toBeDefined()
    expect(screen.queryByRole("table", { name: en("perDay.chart") })).toBeNull()
  })

  it("fails the chart where the answer holds no day, never saying no ticket came", async () => {
    await mountPage({ answer: (answer) => ({ ...answer, days: [] }) })
    const chart = screen.getByRole("region", { name: en("perDay.title") })
    expect(screen.getAllByRole("alert")).toEqual([within(chart).getByRole("alert")])
    expect(within(chart).getByRole("alert").textContent).toContain(CONNECTOR_NAME)
    expect(within(chart).queryByRole("button", { name: KIT.common.retry })).toBeNull()
    expect(screen.queryByText(en("perDay.empty"))).toBeNull()
    expect(screen.getByText(en("kpi.open"))).toBeDefined()
  })

  it("says no ticket came where the server sent every one of the days as a known 0", async () => {
    await mountPage({ answer: allDays((day) => ({ ...day, opened: 0, solved: 0 })) })
    expect(recordedDays()).toHaveLength(DAYS)
    expect(screen.getByText(en("perDay.empty"))).toBeDefined()
    expect(screen.queryByRole("table", { name: en("perDay.chart") })).toBeNull()
  })

  it("shows the days it got where the server left one out, never saying no ticket came", async () => {
    const zeros = allDays((day) => ({ ...day, opened: 0, solved: 0 }))
    await mountPage({
      answer: (answer) => ({ ...zeros(answer), days: zeros(answer).days.slice(1) }),
    })
    expect(screen.queryByText(en("perDay.empty"))).toBeNull()
    // A row for each day it sent, one fewer than recorded, and the table's head.
    expect(within(chartTable()).getAllByRole("row")).toHaveLength(recordedDays().length)
    expect(screen.queryAllByRole("alert")).toEqual([])
  })

  it("says a refusal of the connector once for the page, naming it (?fail=needs_reauth)", async () => {
    await mountPage({ fail: ["needs_reauth" satisfies PageErrorCode] })
    const words = describePageFailure(
      new PageCallError("needs_reauth", "raw", { connector: CONNECTOR_NAME }),
      "en-US",
      { pageHints: ARTIFACT_PAGE_HINTS },
    )
    expect(words.title).toContain(CONNECTOR_NAME)
    expect(screen.getAllByText(words.title)).toHaveLength(1)
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(screen.queryAllByRole("table")).toEqual([])
  })

  it("speaks German to a German viewer", async () => {
    await mountPage({ locale: "de-DE" })
    expect(screen.getByRole("heading", { level: 2, name: de("perDay.title") })).toBeDefined()
    expect(screen.getByText(de("kpi.open"))).toBeDefined()
    expect(screen.getByRole("button", { name: de("page.refresh") })).toBeDefined()
  })
})

describe("the page's words", () => {
  it("fall back to English where German lacks one, and to the key where neither has it", () => {
    const translate = translatorOf({ a: "Opened", b: "Solved {count}" }, { a: "Eröffnet" })
    expect(translate("de-AT", "a")).toBe("Eröffnet")
    expect(translate("de", "b", { count: 3 })).toBe("Solved 3")
    expect(translate("en-US", "a")).toBe("Opened")
    expect(translate("de", "c")).toBe("c")
  })
})
