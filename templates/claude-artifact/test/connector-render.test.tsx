// @vitest-environment happy-dom
import { act } from "react"
import { fireEvent, screen, waitFor, within } from "@testing-library/react"
import { resolveUiMessages } from "@miragon/pulse-ui"
import { mountClaudeArtifact } from "@miragon/pulse-widget-shell/claude-artifact"
import {
  createTestQueryClient,
  playRecording,
  type PlayedCall,
} from "@miragon/pulse-widget-shell/widgets"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { pageOf, type Fixture } from "../fixtures/fixture.ts"
import { ConnectorApp } from "../src/connector-app.tsx"
import { translateConnector, type ConnectorMessageKey } from "../src/connector-messages.ts"
import { CONNECTOR_NAME, VARIANT_TOOLS } from "../src/page.config.ts"
import { recordingOf } from "./recordings.ts"

/**
 * A section of the `connector` page whose content throws on its answer fails alone: the chart's
 * points throw here, as content that reads a field the answer lacks would, so the chart's section
 * says it once, as an answer the page did not expect, the thrown text under Details and no Try
 * again (its read's answer is kept 30 s, which a retry would read again); the key figures keep
 * their numbers, no call runs again, and the page's Refresh tries the content anew.
 */

/** The chart's points throw while `broken` is set, as content of a copy's that misreads would. */
const state = vi.hoisted(() => ({ broken: true }))
const THROWN = "Cannot read properties of null (reading 'opened')"

vi.mock("../src/data/connector-reads.ts", async (original) => {
  const module = await original<typeof import("../src/data/connector-reads.ts")>()
  return {
    ...module,
    perDayPoints: (answer: Parameters<typeof module.perDayPoints>[0]) => {
      if (state.broken) throw new TypeError(THROWN)
      return module.perDayPoints(answer)
    },
  }
})

const EXAMPLE = recordingOf("connector")
const fixture: Fixture = EXAMPLE ?? { asOf: "", timeZone: "UTC", page: "", calls: [] }
const en = (key: ConnectorMessageKey) => translateConnector("en", key)
const KIT = resolveUiMessages("en")

let unmount: (() => void) | undefined

beforeEach(() => {
  state.broken = true
  // React reports every error a boundary catches on the console: expected here.
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(async () => {
  await act(async () => unmount?.())
  unmount = undefined
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

const settled = () =>
  waitFor(() => expect(document.querySelector('[aria-busy="true"]')).toBeNull(), {
    timeout: 10_000,
  })

describe.runIf(EXAMPLE !== undefined)("a section of the connector page that throws", () => {
  it("fails alone, without Try again, the thrown text under Details, until Refresh shows it", async () => {
    const calls: PlayedCall[] = []
    const played = playRecording(fixture, {
      tools: VARIANT_TOOLS.connector,
      connector: CONNECTOR_NAME,
      onCall: (call) => calls.push(call),
    })
    const container = document.createElement("div")
    document.body.appendChild(container)
    await act(async () => {
      unmount = mountClaudeArtifact(() => <ConnectorApp pageKey={pageOf(fixture)} />, {
        connector: CONNECTOR_NAME,
        container,
        client: createTestQueryClient(),
        locale: "en-US",
        ...played,
      })
    })
    await settled()
    const alerts = screen.getAllByRole("alert")
    expect(alerts).toHaveLength(1)
    const chart = screen.getByRole("region", { name: en("perDay.title") })
    expect(within(chart).getByRole("alert")).toBe(alerts[0])
    expect(within(chart).queryByRole("button", { name: KIT.common.retry })).toBeNull()
    expect(within(chart).getByText(KIT.common.details)).toBeDefined()
    expect(within(chart).getByText(THROWN, { exact: false })).toBeDefined()
    // The key figures read the same call: they keep their numbers, and nothing was read again.
    expect(screen.getByText(en("kpi.open"))).toBeDefined()
    const load = calls.length
    expect(load).toBe(VARIANT_TOOLS.connector.length)

    state.broken = false
    fireEvent.click(screen.getByRole("button", { name: en("page.refresh") }))
    await waitFor(() => expect(screen.queryAllByRole("alert")).toEqual([]))
    await settled()
    expect(screen.getByRole("table", { name: en("perDay.chart") })).toBeDefined()
  })
})
