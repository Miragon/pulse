// @vitest-environment happy-dom
import { cleanup, render, screen, within } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { InstanceListData, InstanceListFilterData } from "@miragon/pulse-screens"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { BPMN_XML_FEED } from "../src/screens/instance/instance-feed.js"
import { INSTANCES_FEED, PROCESS_SCREEN_FEED } from "../src/screens/process/process-feed.js"
import { ProcessScreen } from "../src/screens/process/process-screen.js"
import { WIDE } from "../src/screens/use-wide.js"
import { reset } from "./bpmn-viewer.test-support.js"

/**
 * The process screen's list of the instances with an incident past what Camunda 7's listing reads
 * (5,000 of a version's, owner decision 2026-11-28, #691): the list's page says it holds a part
 * (`part`), its scope keeps the runtime's exact count, and the strip under the bar asks to narrow
 * the list by business key, in English and German; a whole list shows none, whatever its counts
 * (Camunda 8's lower bound included).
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

/** The list feed's answer: the world's rows under `counts`, a part where `part`. */
function listOf(counts: InstanceListData["counts"], part: boolean): InstanceListData {
  return { ...WORLD_SCREENS.instanceList, counts, ...(part ? { part: true } : {}) }
}

const COUNTS = { running: 20_000, withIncident: 12_000, ended: 0, all: 20_000 }
const PAST_THE_STOP = listOf(COUNTS, true)
const TITLE = "The list may not show every instance that matches"

function renderList(filter: InstanceListFilterData, list: InstanceListData, locale = "en") {
  render(
    <TestViewHost
      tools={{
        [PROCESS_SCREEN_FEED]: { ...WORLD_SCREENS.process, webApp: null },
        [INSTANCES_FEED]: list,
        [BPMN_XML_FEED]: { processDefinitionId: "pulse-order:2", bpmnXml: "<definitions/>" },
      }}
      locale={locale}
      host={{ timeZone: "UTC" }}
      writes={false}
      followUp="none"
      startPage="/app"
    >
      <ProcessScreen
        engine="prod-a"
        process={{ key: "pulse-order" }}
        filter={filter}
        navigate={() => {}}
        onFilter={() => {}}
        onVersion={() => {}}
      />
    </TestViewHost>,
  )
}

const WITH_INCIDENT: InstanceListFilterData = { scope: "withIncident" }

describe("the process screen's list past the listing's stop", () => {
  it("keeps the exact count with incident and asks to narrow the list by business key", async () => {
    renderList(WITH_INCIDENT, PAST_THE_STOP)

    const strip = await screen.findByText(TITLE)
    const list = strip.closest("[data-slot=instance-list]")
    expect(list).not.toBeNull()
    expect(
      within(list as HTMLElement).getByText("Narrow it by business key to see them all."),
    ).toBeTruthy()
    const scope = screen.getByRole("radio", { name: /^With incident/ }).textContent
    expect(scope).toContain("12k")
    expect(scope).not.toContain("+")
  })

  it("asks in German with a German locale", async () => {
    renderList(WITH_INCIDENT, PAST_THE_STOP, "de")

    expect(
      await screen.findByText("Die Liste zeigt vielleicht nicht jede passende Instanz"),
    ).toBeTruthy()
    expect(
      screen.getByText("Grenz sie nach Geschäftsschlüssel ein, dann siehst du alle."),
    ).toBeTruthy()
  })

  it("asks nothing of a whole list, a lower bound of Camunda 8's included", async () => {
    renderList(WITH_INCIDENT, WORLD_SCREENS.instanceList)
    await screen.findByRole("radio", { name: /^With incident/ })
    expect(screen.queryByText(TITLE)).toBeNull()
    cleanup()

    renderList(
      WITH_INCIDENT,
      listOf({ ...COUNTS, withIncident: 10_000, atLeast: ["withIncident"] }, false),
    )
    await screen.findByRole("radio", { name: /^With incident/ })
    expect(screen.queryByText(TITLE)).toBeNull()
  })
})
