// @vitest-environment happy-dom
/**
 * The cockpit's instance list of a Camunda 8 cluster (#767, slice C3), rendered over its feed's
 * answers: a count the cluster stopped at reads as a lower bound (`≥ n`) in the bar, on its chip
 * and in the footer, its suspended count as unknown ("—") with a note, whose scope reads nothing
 * and says why; it pages by the cursor of the page before (Load more), never an offset; its search
 * says it matches a whole business key; and a cluster that lists no process to the server says why
 * its list is empty. In English and German. Over the feed's own answers (clusterServer), a whole
 * cluster's list that holds no row while the engine's processes fail to read says that failure with
 * Try again, never that no process is deployed, and once they read, why it holds no row.
 */

import { afterEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { type ProcessRuntime, RuntimeError } from "@miragon/pulse-engine-core"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { worldRuntime } from "../data/cluster-incidents.test-support.js"
import { ENGINE_PROCESS_INSTANCES_DATA } from "../tool-names.js"
import { clusterServer } from "../tools/test-support/cluster-server.js"
import type { ProcessInstancesData } from "../view-models.js"
import { ProcessInstancesView } from "./process-instances/list.js"

afterEach(cleanup)

const row = (id: string, businessKey: string, hasIncident = false) => ({
  id,
  businessKey,
  processDefinitionKey: "pulse-order",
  processDefinitionName: "Order fulfillment",
  version: 2,
  suspended: false,
  hasIncident,
  startTime: "2026-11-30T09:15:00.000Z",
})

/** A cluster's first page of pulse-order: past 10,000 running, its next page by a cursor. */
const CAPPED: ProcessInstancesData = {
  processDefinitionKey: "pulse-order",
  processDefinitionName: "Order fulfillment",
  namesDefinitionId: "pulse-order:1:pulse-order",
  totalCount: 10_000,
  returnedCount: 2,
  allCount: 10_000,
  withIncidentCount: 12,
  suspendedCount: null,
  atLeast: ["totalCount", "allCount"],
  next: "cursor-2",
  instances: [row("2251799813685251", "ORD-1"), row("2251799813685252", "ORD-2", true)],
  filters: {},
  fetchedAt: "2026-11-30T10:00:00.000Z",
  engineId: "c8",
}

/** The list over `data`, its feed answering `feed`, its calls recorded. */
function renderList(
  data: ProcessInstancesData,
  feed: (args: Record<string, unknown>) => ProcessInstancesData = () => data,
  locale: "en" | "de" = "en",
) {
  const calls: Array<Record<string, unknown>> = []
  render(
    <TestViewHost
      locale={locale}
      tools={{
        [ENGINE_PROCESS_INSTANCES_DATA]: (args: Record<string, unknown>) => {
          calls.push(args)
          return feed(args)
        },
      }}
    >
      <ProcessInstancesView
        data={data}
        processDefinitionKey="pulse-order"
        engine="c8"
        dialect="c8"
      />
    </TestViewHost>,
  )
  return calls
}

describe("a Camunda 8 cluster's instance list", () => {
  it("reads a count the cluster stopped at as a lower bound in its bar, on its chip and in its footer", async () => {
    renderList(CAPPED)
    expect(await screen.findByText("≥ 10,000 running")).toBeDefined()
    const all = screen.getByRole("radio", { name: /^All/ })
    expect(all.textContent).toContain("10k+")
    expect(all.textContent).toContain("at least 10,000")
    expect(screen.getByText(/Showing 2 of ≥ 10,000 instances/)).toBeDefined()
  })

  it("reads its suspended count as unknown, and its scope says why it lists nothing, reading nothing", async () => {
    const calls = renderList(CAPPED)
    const suspended = await screen.findByRole("radio", { name: /^Suspended/ })
    expect(suspended.textContent).toContain("—")
    expect(suspended.getAttribute("title")).toBe(
      "Pulse doesn't read a Camunda 8 cluster's suspended instances.",
    )
    fireEvent.click(suspended)
    expect(
      await screen.findByText("Pulse doesn't read a Camunda 8 cluster's suspended instances."),
    ).toBeDefined()
    expect(screen.queryByRole("table")).toBeNull()
    expect(screen.queryByText("Load more")).toBeNull()
    expect(calls).toEqual([])
  })

  it("pages by the cursor of the page before, never an offset", async () => {
    const later: ProcessInstancesData = {
      ...CAPPED,
      totalCount: null,
      allCount: null,
      withIncidentCount: null,
      atLeast: undefined,
      next: null,
      returnedCount: 1,
      instances: [row("2251799813685253", "ORD-3")],
    }
    const calls = renderList(CAPPED, () => later)
    fireEvent.click(await screen.findByText("Load more"))
    await waitFor(() => expect(calls).toHaveLength(1))
    expect(calls[0]).toEqual({
      engine: "c8",
      processDefinitionKey: "pulse-order",
      after: "cursor-2",
      maxResults: 50,
    })
    expect(await screen.findByText("ORD-3")).toBeDefined()
    expect(screen.queryByText("Load more")).toBeNull()
  })

  it("says its search matches a whole business key", async () => {
    renderList(CAPPED)
    expect(await screen.findByPlaceholderText("Search by whole business key…")).toBeDefined()
    expect(
      screen.getByRole("searchbox", { name: "Search instances by their whole business key" }),
    ).toBeDefined()
  })

  it.each([
    ["en", "No instances to show: no process deployed, or Pulse may not read them.", "—"],
    [
      "de",
      "Keine Instanzen zu zeigen: kein Prozess bereitgestellt, oder Pulse darf sie nicht lesen.",
      "—",
    ],
  ] as const)(
    "says why a cluster that lists no process lists nothing (%s), its counts unknown",
    async (locale, words, unknown) => {
      const unlisted: ProcessInstancesData = {
        ...CAPPED,
        processDefinitionName: null,
        totalCount: null,
        allCount: null,
        withIncidentCount: null,
        atLeast: undefined,
        next: null,
        returnedCount: 0,
        instances: [],
      }
      renderList(unlisted, () => unlisted, locale)
      expect(await screen.findByText(words)).toBeDefined()
      expect(
        screen.getByRole("radio", { name: locale === "en" ? /^All/ : /^Alle/ }).textContent,
      ).toContain(unknown)
      expect(screen.queryByText(/\b0 running\b|\b0 laufend\b/)).toBeNull()
    },
  )

  it("says its words in German: the lower bound, the unread suspension, the search", async () => {
    renderList(CAPPED, () => CAPPED, "de")
    expect(await screen.findByText("≥ 10.000 laufend")).toBeDefined()
    expect(screen.getByRole("radio", { name: /^Ausgesetzt/ }).getAttribute("title")).toBe(
      "Ausgesetzte Instanzen eines Camunda-8-Clusters liest Pulse nicht.",
    )
    expect(screen.getByPlaceholderText("Nach ganzem Geschäftsschlüssel suchen…")).toBeDefined()
  })
})

/**
 * The whole cluster's list over its feed (clusterServer on the kit's world, `patch` over it), the
 * engine's processes failing to read while `state.failing`.
 */
function unjudgedList(patch: Partial<ProcessRuntime>, data: ProcessInstancesData | null = null) {
  const state = { failing: true }
  const server = clusterServer(() =>
    worldRuntime({
      ...patch,
      listDefinitions: () =>
        state.failing
          ? Promise.reject(
              new RuntimeError("engineFailure", "[503] The incident search failed (engine c8)"),
            )
          : worldRuntime().listDefinitions(),
    }),
  )
  const tools = {
    [ENGINE_PROCESS_INSTANCES_DATA]: (args: Record<string, unknown>) =>
      server.result(ENGINE_PROCESS_INSTANCES_DATA, args),
  }
  render(
    <TestViewHost tools={tools}>
      <ProcessInstancesView data={data} engine="c8" dialect="c8" />
    </TestViewHost>,
  )
  return state
}

const UNLISTED = "No instances to show: no process deployed, or Pulse may not read them."
/** The feed's tool error where the engine's processes failed to read. */
const FAILED = "[engineFailure] [503] The incident search failed (engine c8)"

describe("a Camunda 8 cluster's list whose processes went unread", () => {
  it("says the failure with Try again where it holds no row, then that none runs", async () => {
    const state = unjudgedList({
      searchInstances: () => Promise.resolve({ items: [] }),
      countInstances: () => Promise.resolve({ count: 0 }),
    })
    // The contract's failure in the kit's words, its text under Details.
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe(
      "Engine c8 is unreachable (HTTP 503)" +
        "Check that the engine is running, or pick another engine." +
        `Details${FAILED}Try again`,
    )
    expect(screen.queryByText(UNLISTED)).toBeNull()
    state.failing = false
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }))
    expect(
      await screen.findByText("No running instances for this process definition."),
    ).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
  })

  it("says the failure of a search that matches nothing with Try again, then its words", async () => {
    const first = (await clusterServer(() => worldRuntime()).call(
      ENGINE_PROCESS_INSTANCES_DATA,
      {},
    )) as unknown as ProcessInstancesData
    const state = unjudgedList({}, first)
    fireEvent.change(
      await screen.findByRole("searchbox", {
        name: "Search instances by their whole business key",
      }),
      { target: { value: "NOPE-1" } },
    )
    // The rows read before stay, the failure under them.
    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe(
      "Couldn't update the list" +
        "You're seeing the previous result. Try again in a moment." +
        `Details${FAILED}Try again`,
    )
    expect(screen.queryByText(UNLISTED)).toBeNull()
    state.failing = false
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }))
    expect(await screen.findByText("No instances match the filter.")).toBeDefined()
    expect(
      screen.getByText(
        "The search finds a whole business key, never a part of one. Check upper and lower case.",
      ),
    ).toBeDefined()
    expect(screen.queryByRole("alert")).toBeNull()
  })
})
