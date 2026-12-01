// @vitest-environment happy-dom
import { act } from "react"
import { screen, waitFor, within } from "@testing-library/react"
import { formatDate, formatNumber, resolveUiMessages } from "@miragon/pulse-ui"
import { mountClaudeArtifact } from "@miragon/pulse-widget-shell/claude-artifact"
import {
  createTestQueryClient,
  playRecording,
  type ToolCaller,
} from "@miragon/pulse-widget-shell/widgets"
import { afterEach, describe, expect, it, vi } from "vitest"
import { pageOf } from "../fixtures/fixture.ts"
import { App } from "../src/app.tsx"
import type { ProcessStats } from "../src/data/process-dashboard.ts"
import { translate } from "../src/messages.ts"
import { CONNECTOR_NAME, VARIANT_TOOLS } from "../src/page.config.ts"
import { recordingOf } from "./recordings.ts"

/**
 * The chart of the days on answers the recording does not hold: a day the server does not know,
 * or sends in a shape the page does not read, shows as the kit shows an unknown count, never as
 * a 0 that reads as none started (the kit's `chartPointsOf` and `chartValueOf`). Its table, which
 * a screen reader reads, names every day and its counts in words.
 */

// bpmn-js needs a real SVG engine happy-dom lacks: the stand-in viewer (test/stand-in-viewer.ts).
vi.mock("bpmn-js/lib/NavigatedViewer", async () => ({
  default: (await import("./stand-in-viewer.ts")).StandInViewer,
}))

const DASHBOARD = recordingOf("camunda7")
const KIT = resolveUiMessages("en")

let unmount: (() => void) | undefined

afterEach(async () => {
  await act(async () => unmount?.())
  unmount = undefined
  document.body.innerHTML = ""
})

/** The dashboard on its recording, its `engine_process_stats` answer rewritten by `change`. */
async function mountWithStats(change: (recorded: ProcessStats) => unknown) {
  if (DASHBOARD === undefined) throw new Error("No recording of the dashboard")
  const played = playRecording(DASHBOARD, {
    tools: VARIANT_TOOLS.camunda7,
    connector: CONNECTOR_NAME,
  })
  const callTool: ToolCaller = async (tool, args, options) => {
    const recorded = await played.callTool(tool, args, options)
    if (tool !== "engine_process_stats") return recorded
    return { ...recorded, structuredContent: change(recorded.structuredContent as ProcessStats) }
  }
  const container = document.createElement("div")
  document.body.appendChild(container)
  await act(async () => {
    unmount = mountClaudeArtifact(() => <App processKey={pageOf(DASHBOARD)} />, {
      connector: CONNECTOR_NAME,
      container,
      client: createTestQueryClient(),
      ...played,
      callTool,
      locale: "en-US",
    })
  })
  await waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull(), {
    timeout: 10_000,
  })
}

/** The counts the chart's table says for the day starting at `start`, in its columns' order. */
function countsOn(start: string): string[] {
  const table = screen.getByRole("table", { name: translate("en", "perDay.chart") })
  const day = within(table).getByRole("rowheader", { name: formatDate(start) })
  const row = day.closest("tr")
  if (row === null) throw new Error(`No row for ${start}`)
  return within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent)
}

describe.runIf(DASHBOARD !== undefined)("the chart of the days", () => {
  it("shows a day the server does not know as unknown, never as 0", async () => {
    let first = ""
    let second = ""
    await mountWithStats((stats) => {
      const [a, b, ...rest] = stats.buckets
      if (a === undefined || b === undefined) throw new Error("The recording holds no two days")
      first = a.start
      second = b.start
      return {
        ...stats,
        buckets: [
          // Unknown, and a count in a shape the page does not read: text, as `Number` would read it.
          { ...a, started: null, ended: "12" },
          // A day whose history the engine may have removed: at least, never a bare figure.
          { ...b, started: { atLeast: 3 }, ended: undefined },
          ...rest,
        ],
      }
    })
    expect(countsOn(first)).toEqual([KIT.count.unknown, KIT.count.unknown])
    expect(countsOn(second)).toEqual([
      KIT.count.atLeast({ count: formatNumber(3) }),
      KIT.count.unknown,
    ])
    expect(countsOn(first)).not.toContain(formatNumber(0))
  })
})
