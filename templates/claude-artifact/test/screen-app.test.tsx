// @vitest-environment happy-dom
import { act } from "react"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { formatCount, formatInstant, formatNumber, resolveUiMessages } from "@miragon/pulse-ui"
import { parseBpmnNames, readBpmnNames, type DiagramCountKind } from "@miragon/pulse-ui/bpmn"
import { setFormatLocale } from "@miragon/pulse-ui/format"
import { mountClaudeArtifact } from "@miragon/pulse-widget-shell/claude-artifact"
import {
  createTestQueryClient,
  playRecording,
  type PlayedCall,
  type ToolCaller,
  type ToolResult,
} from "@miragon/pulse-widget-shell/widgets"
import { afterEach, describe, expect, it, vi } from "vitest"
import { pageOf, type Fixture } from "../fixtures/fixture.ts"
import {
  decorationsOf,
  elementIncidentsOf,
  FORMAT_VERSION,
  runningOf,
  shownVersionOf,
  type ScreenAnswer,
} from "../src/data/process-screen.ts"
import { translate, type MessageKey } from "../src/messages.ts"
import { CONNECTOR_NAME, VARIANT_TOOLS } from "../src/page.config.ts"
import { ScreenApp } from "../src/screen-app.tsx"
import { recordingOf } from "./recordings.ts"

/**
 * The process screen, the `camunda8` variant, mounted as the artifact mounts it, its calls replayed
 * from its recording (the page's own, else the template's example `pulse-order.json` from a local
 * Camunda 8 cluster): its structure, its calls and its numbers, every one of them the screen
 * form's the page read, which the server builds with the web app's process screen's builder
 * (engine-connector's screens.numbers.test.ts holds the form to the web app's screen feed).
 */

// bpmn-js needs a real SVG engine happy-dom lacks: the stand-in viewer (test/stand-in-viewer.ts).
vi.mock("bpmn-js/lib/NavigatedViewer", async () => ({
  default: (await import("./stand-in-viewer.ts")).StandInViewer,
}))

/** The process screen's recording; a copy without one skips these tests. */
const EXAMPLE = recordingOf("camunda8")
const fixture: Fixture = EXAMPLE ?? {
  asOf: "",
  timeZone: "UTC",
  process: "",
  engine: "",
  calls: [],
}
const TOOLS = VARIANT_TOOLS.camunda8
const answer = fixture.calls.find((call) => call.tool === "engine_get_screen")?.result
  .structuredContent as ScreenAnswer | undefined
const form = answer?.data
const xml =
  (
    fixture.calls.find((call) => call.tool === "engine_get_process_definition_xml")?.result
      .structuredContent as { bpmn20Xml?: string } | undefined
  )?.bpmn20Xml ?? ""

const en = (key: MessageKey, params?: Record<string, unknown>) => translate("en", key, params)
const de = (key: MessageKey) => translate("de", key)
const KIT = resolveUiMessages("en")

let unmount: (() => void) | undefined

afterEach(async () => {
  await act(async () => unmount?.())
  unmount = undefined
  document.body.replaceChildren()
  document.documentElement.lang = ""
  setFormatLocale(undefined)
})

/** The page of the recording's process, as the artifact mounts a page. */
function Page() {
  return <ScreenApp processKey={pageOf(fixture)} />
}

/** Mounts the page on the recording, `answer` rewriting what it answers; lists every call. */
async function mountPage(
  options: {
    locale?: string
    fail?: string[]
    answer?: (tool: string, recorded: ToolResult) => ToolResult | undefined
  } = {},
): Promise<{ calls: PlayedCall[] }> {
  const calls: PlayedCall[] = []
  const played = playRecording(fixture, {
    fail: options.fail,
    tools: TOOLS,
    connector: CONNECTOR_NAME,
    onCall: (call) => calls.push(call),
  })
  const callTool: ToolCaller = async (tool, args, callOptions) => {
    const recorded = await played.callTool(tool, args, callOptions)
    return options.answer?.(tool, recorded) ?? recorded
  }
  const container = document.createElement("div")
  document.body.appendChild(container)
  await act(async () => {
    unmount = mountClaudeArtifact(Page, {
      connector: CONNECTOR_NAME,
      container,
      client: createTestQueryClient(),
      ...played,
      locale: options.locale ?? "en-US",
      callTool,
    })
  })
  await waitFor(
    () => {
      expect(document.querySelector('[aria-busy="true"]')).toBeNull()
    },
    { timeout: 10_000 },
  )
  return { calls }
}

const h2s = () => screen.queryAllByRole("heading", { level: 2 }).map((h) => h.textContent)
const region = (key: MessageKey) => screen.getByRole("region", { name: en(key) })
/** What a cell shows: its text without the words only a screen reader reads. */
function shownText(element: Element): string {
  const copy = element.cloneNode(true) as Element
  for (const hidden of copy.querySelectorAll(".sr-only")) hidden.remove()
  return copy.textContent?.trim() ?? ""
}

/** The text of each body row of `table`, its cells joined by a bar. */
const rowsOf = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").map(shownText).join(" | "))

describe.runIf(EXAMPLE !== undefined)("the process screen on its recording", () => {
  it("shows the process, its tiles, its diagram and its tables, and no failure", async () => {
    await mountPage()
    const name = parseBpmnNames(xml, pageOf(fixture)).name ?? pageOf(fixture)
    const version = `v${String(form?.selected?.version)}`
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(`${name}${version}`)
    expect(screen.getAllByRole("main")).toHaveLength(1)
    expect(h2s()).toEqual(
      (
        [
          "diagram.title",
          "screen.incidents.title",
          "screen.running.title",
          "screen.versions.title",
        ] as const
      ).map((key) => en(key)),
    )
    expect(within(region("kpi.title")).getAllByText(en("kpi.running")).length).toBeGreaterThan(0)
    expect(screen.queryAllByRole("alert")).toEqual([])
  })

  it("makes at most three calls a load, of every tool of its variant, and as many on Refresh", async () => {
    const { calls } = await mountPage()
    expect(calls.length, "a load's budget: three calls (CLAUDE.md)").toBeLessThanOrEqual(3)
    expect(new Set(calls.map((call) => call.tool))).toEqual(new Set(TOOLS))
    const load = calls.length
    fireEvent.click(screen.getByRole("button", { name: en("page.refresh") }))
    await waitFor(() => {
      expect(calls).toHaveLength(2 * load)
    })
    expect(calls.slice(load).every((call) => call.options.refresh === true)).toBe(true)
  })

  it("shows every number of the screen's form as it is, adding none up", async () => {
    await mountPage()
    const screenForm = form ?? expect.fail("no screen in the recording")
    const shown = shownVersionOf(screenForm) ?? expect.fail("no version shown")
    // The tiles: the shown version's, then the older versions' that still run.
    const tiles = [shown, ...screenForm.notices].flatMap((counts) => [
      counts.running,
      counts.withIncident,
    ])
    const figures = [...region("kpi.title").querySelectorAll('[data-slot="kpi-label"]')].map(
      (label) => shownText(label.nextElementSibling ?? label),
    )
    expect(figures).toEqual(tiles.map((count) => formatNumber(count)))
    const names = readBpmnNames(xml).elements
    const named = (id: string) => `${names[id] ?? ""} ${id}`.trim()
    const table = (key: MessageKey) => within(region(key)).getByRole("table")
    expect(rowsOf(table("screen.versions.title"))).toEqual(
      screenForm.versions.map(
        (row) =>
          `v${String(row.definition.version)} | ${formatNumber(row.running)} | ${formatNumber(row.withIncident)}`,
      ),
    )
    const { own, called } = elementIncidentsOf(screenForm)
    if (own.length > 0) {
      expect(rowsOf(table("screen.incidents.title"))).toEqual(
        own.map((row) => `${named(row.elementId)} | ${formatNumber(row.incidents)}`),
      )
    }
    for (const row of called) {
      const line = en("incidents.called", {
        activity: names[row.elementId] ?? row.elementId,
        count: formatNumber(row.incidentsInCalledInstances),
      })
      expect(within(region("screen.incidents.title")).getByText(line)).toBeDefined()
    }
    const running = runningOf(screenForm)
    if (running.length > 0) {
      expect(rowsOf(table("screen.running.title"))).toEqual(
        running.map((row) => `${named(row.elementId)} | ${formatNumber(row.running)}`),
      )
    }
    // The diagram's counts: each count of each element as the kit words it, a button to its row.
    const words: Record<DiagramCountKind, typeof KIT.bpmn.countRunning> = {
      incidents: KIT.bpmn.countIncidents,
      incidentsInCalledInstances: KIT.bpmn.countIncidentsInCalledInstances,
      running: KIT.bpmn.countRunning,
    }
    const diagram = region("diagram.title")
    const expected = decorationsOf(screenForm).flatMap(({ elementId, counts }) =>
      counts.map(({ kind, count }) =>
        words[kind]({ element: names[elementId] ?? elementId, count: formatCount(count) }),
      ),
    )
    expect(expected.length).toBeGreaterThan(0)
    await waitFor(
      () => {
        for (const description of expected) {
          expect(within(diagram).getByRole("button", { description })).toBeDefined()
        }
      },
      { timeout: 10_000 },
    )
  })

  it("speaks German to a German viewer", async () => {
    await mountPage({ locale: "de-DE" })
    expect(
      screen.getByRole("heading", { level: 2, name: de("screen.versions.title") }),
    ).toBeDefined()
    expect(screen.getByRole("button", { name: de("page.refresh") })).toBeDefined()
  })

  it("keeps the page when the screen fails: the failure once, Try again, every section waiting on it", async () => {
    await mountPage({ fail: ["engine_get_screen"] })
    const alerts = screen.getAllByRole("alert")
    expect(alerts).toHaveLength(1)
    expect(within(alerts[0]).getByRole("button", { name: KIT.common.retry })).toBeDefined()
    expect(screen.getAllByText(KIT.sectionState.sameFailure).length).toBeGreaterThan(0)
    expect(screen.queryByText(en("kpi.running"))).toBeNull()
  })

  it("keeps the numbers when only the diagram fails, the elements then by their ids", async () => {
    await mountPage({ fail: ["engine_get_process_definition_xml"] })
    const alerts = screen.getAllByRole("alert")
    expect(alerts).toHaveLength(1)
    expect(within(region("diagram.title")).getByRole("alert")).toBe(alerts[0])
    expect(screen.getByRole("heading", { level: 1 }).textContent?.startsWith(pageOf(fixture))).toBe(
      true,
    )
    expect(within(region("kpi.title")).getAllByText(en("kpi.running")).length).toBeGreaterThan(0)
    expect(within(region("screen.versions.title")).getByRole("table")).toBeDefined()
  })

  it("says a form of another version where its data belongs, never reading it", async () => {
    await mountPage({
      answer: (tool, recorded) =>
        tool === "engine_get_screen"
          ? {
              structuredContent: {
                ...(recorded.structuredContent as object),
                formatVersion: FORMAT_VERSION + 1,
              },
            }
          : undefined,
    })
    expect(screen.getAllByRole("alert")).toHaveLength(1)
    expect(
      screen.getByText(
        `format version ${String(FORMAT_VERSION + 1)}, and this page reads version ${String(FORMAT_VERSION)}`,
        { exact: false },
      ),
    ).toBeDefined()
    expect(screen.queryByText(en("kpi.running"))).toBeNull()
  })

  it("says what the server could not read, as the web app's process screen does, never a count of 0", async () => {
    await mountPage({
      answer: (tool, recorded) => {
        if (tool !== "engine_get_screen") return undefined
        const read = recorded.structuredContent as ScreenAnswer
        const data = { ...read.data, badges: [], unread: ["statistics", "calledProcesses"] }
        return { structuredContent: { ...read, data } }
      },
    })
    expect(screen.getByText(en("screen.statisticsUnread"))).toBeDefined()
    expect(screen.getByText(en("screen.callsUnread"))).toBeDefined()
    // The tables by element and the diagram say the counts per element were not read.
    for (const key of ["screen.incidents.title", "screen.running.title"] as const) {
      expect(within(region(key)).getByText(en("screen.elements.unread"))).toBeDefined()
    }
    expect(screen.queryByText(en("screen.incidents.empty"))).toBeNull()
    expect(screen.queryByText(en("screen.running.empty"))).toBeNull()
    const diagram = region("diagram.title")
    await waitFor(() => {
      expect(within(diagram).getByText(en("screen.elements.unread"))).toBeDefined()
    })
    const version = form?.selected?.version
    expect(within(diagram).queryByText(en("screen.legend.scope", { version }))).toBeNull()
    expect(within(diagram).queryByText(en("screen.diagram.scope", { version }))).toBeNull()
    // The numbers per version are read, so the tiles and the versions keep them.
    expect(rowsOf(within(region("screen.versions.title")).getByRole("table"))).toHaveLength(
      form?.versions.length ?? 0,
    )
  })

  it("dates its numbers by the server's read of the screen, a kept one older than the call", async () => {
    const kept = new Date(Date.parse(form?.asOf ?? fixture.asOf) - 35_000).toISOString()
    await mountPage({
      answer: (tool, recorded) => {
        if (tool !== "engine_get_screen") return undefined
        const read = recorded.structuredContent as ScreenAnswer
        return { structuredContent: { ...read, data: { ...read.data, asOf: kept } } }
      },
    })
    const stamp = document.querySelector('[data-slot="freshness-stamp"]')
    expect(stamp?.getAttribute("title")).toBe(formatInstant(kept))
  })
})
