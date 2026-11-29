// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { READ_AGAIN_AFTER_MS } from "../src/screens/read-on-return.js"
import { callsOf, engineList, start, stopPage } from "./page.test-support.js"

/**
 * The tab the instance screen opens on where its address names none (#696 F10): the instance's
 * state picks it at the first visit to the entry, which keeps it, so neither a Refresh nor a
 * return to the entry (Back, Forward, a reload) switches it by itself once the instance's state
 * changed; a tab the reader picks rides in the address (instance-page.test.tsx).
 */

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true })
})

afterEach(async () => {
  await stopPage()
  vi.useRealTimers()
})

const INSTANCE = "/app/engines/prod-a/instances/fake-DSP-3001"
const INSTANCE_FEED = "engine_screen_instance_data"

const result = (structuredContent: unknown) =>
  Response.json({ result: { content: [{ type: "text", text: "{}" }], structuredContent } })

/** The engine as the reads find it: whether the world's instance still holds its incident. */
interface Engine {
  incident: boolean
}

/** The server over one Camunda 7 engine whose instance holds its incident while `engine` says so. */
function server(engine: Engine) {
  return {
    call: ({ name, arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
      switch (name) {
        case "engine_list_engines":
          return Response.json(
            engineList({ engines: [{ id: "prod-a", environment: "prod", dialect: "c7" }] }),
          )
        case INSTANCE_FEED:
          return result({
            ...WORLD_SCREENS.instance,
            incidents: engine.incident ? WORLD_SCREENS.instance.incidents : [],
            webApp: null,
            causes: null,
          })
        case "engine_bpmn_xml_data":
          return result({ processDefinitionId: args?.processDefinitionId, bpmnXml: null })
        default:
          return undefined
      }
    },
  }
}

/** The tab the screen shows, by its name without its count. */
const selected = () =>
  screen
    .getAllByRole("tab")
    .find((tab) => tab.getAttribute("aria-selected") === "true")
    ?.textContent?.replace(/[\d\s≥]+$/, "")

describe("the tab the instance screen opens on", () => {
  it("is the instance's state's on a first visit: its incidents, else where it waits", async () => {
    await start(INSTANCE, server({ incident: false }))
    await screen.findByRole("heading", { level: 1, name: "DSP-3001" })
    await waitFor(() => {
      expect(selected()).toBe("Waiting")
    })
  })

  it("stays through a Refresh whose answer holds the instance's incident no more", async () => {
    const engine = { incident: true }
    const env = await start(INSTANCE, server(engine))
    await screen.findByRole("tab", { name: /^Incidents/ })
    expect(selected()).toBe("Incidents")

    engine.incident = false
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Refresh" }))
      await vi.advanceTimersByTimeAsync(10)
    })

    await waitFor(() => {
      expect(callsOf(env.fetch, INSTANCE_FEED)).toHaveLength(2)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(selected()).toBe("Incidents")
    expect(env.browser.location.search).toBe("")
  })

  it("opens there again on Back, whatever the instance's state is by then", async () => {
    const engine = { incident: true }
    const env = await start(INSTANCE, server(engine))
    await screen.findByRole("tab", { name: /^Incidents/ })
    // What the page kept in the entry, which Back hands it again.
    const kept = env.browser.history.state

    await env.browser.back("/app/engines/prod-a")
    await act(async () => {
      await vi.advanceTimersByTimeAsync(READ_AGAIN_AFTER_MS + 1000)
    })
    engine.incident = false
    await env.browser.back(INSTANCE, kept)

    await waitFor(() => {
      expect(callsOf(env.fetch, INSTANCE_FEED)).toHaveLength(2)
    })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10)
    })
    expect(selected()).toBe("Incidents")
    expect(kept).toEqual({ "pulse:tab": "incidents" })
  })

  it("opens there again after a reload of its entry, read anew", async () => {
    await start(INSTANCE, server({ incident: false }), { state: { "pulse:tab": "incidents" } })
    await screen.findByRole("heading", { level: 1, name: "DSP-3001" })

    await waitFor(() => {
      expect(selected()).toBe("Incidents")
    })
  })
})
