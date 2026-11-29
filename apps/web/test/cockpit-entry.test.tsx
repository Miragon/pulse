// @vitest-environment happy-dom
import { act, fireEvent, screen } from "@testing-library/react"
import { useEffect } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { useHostLocation, type ViewComponent } from "@miragon/pulse-widget-shell/widgets"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { engineList, start, stopPage } from "./page.test-support.js"

/**
 * The cockpit's trail on the page across a screen of the page's own (#696 F141): Back from the
 * instance screen a drill of the cockpit led to starts the cockpit anew at the entry it left, with
 * the memo that entry kept of its trail (the way back to the board, its crumbs' names), and so does
 * a reload of that entry. The cockpit takes the memo up as it left it (the engine connector's
 * app.entry.test.tsx).
 */

afterEach(stopPage)

const INCIDENTS = "/app/engines/prod-a/incidents"
const INSTANCE = { view: "instance-detail", engine: "prod-a", processInstanceId: "fake-DSP-3001" }
/** The cockpit's memo of a trail from a board, as it reports it with its place. */
const MEMO = { place: "incidents", cockpit: { crumbs: ["Invoices", "Incidents"] } }

/**
 * The cockpit as the page starts it: its heading names the trail its start's memo holds, it reports
 * its place with that trail, and its row drills to an instance, which the page shows itself.
 */
const Trail: ViewComponent<{ args: Record<string, unknown> }> = ({ data }) => {
  const location = useHostLocation()
  const memo = location?.start?.memo as typeof MEMO | undefined
  useEffect(() => {
    location?.report({ args: data.args, memo: MEMO }, "replace")
  }, [location, data.args])
  return (
    <main>
      <h1>{memo?.cockpit.crumbs.join(" › ") ?? "no trail"}</h1>
      <button type="button" onClick={() => location?.report({ args: INSTANCE }, "push")}>
        Open instance
      </button>
    </main>
  )
}
const VIEWS = { views: { engine_open_cockpit: Trail as ViewComponent } }

const result = (structuredContent: unknown) =>
  Response.json({ result: { content: [{ type: "text", text: "{}" }], structuredContent } })

function server() {
  return {
    call: ({ name, arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
      switch (name) {
        case "engine_list_engines":
          return Response.json(
            engineList({ engines: [{ id: "prod-a", environment: "prod", dialect: "c7" }] }),
          )
        case "engine_screen_instance_data":
          return result({ ...WORLD_SCREENS.instance, webApp: null, causes: null })
        case "engine_bpmn_xml_data":
          return result({ processDefinitionId: args?.processDefinitionId, bpmnXml: null })
        default:
          return result({ args, engines: [{ id: "prod-a" }] })
      }
    },
  }
}

describe("the cockpit at an entry it left for a screen of the page's", () => {
  it("starts anew on Back with the trail the entry kept", async () => {
    const env = await start(INCIDENTS, server(), VIEWS)
    expect(await screen.findByRole("heading", { level: 1, name: "no trail" })).toBeTruthy()
    expect(env.browser.history.state).toEqual(MEMO)

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Open instance" })))
    expect(await screen.findByRole("heading", { level: 1, name: "DSP-3001" })).toBeTruthy()
    await env.browser.back(INCIDENTS, MEMO)

    expect(
      await screen.findByRole("heading", { level: 1, name: "Invoices › Incidents" }),
    ).toBeTruthy()
  })

  it("starts with it after a reload of the entry", async () => {
    await start(INCIDENTS, server(), { ...VIEWS, state: MEMO })
    expect(
      await screen.findByRole("heading", { level: 1, name: "Invoices › Incidents" }),
    ).toBeTruthy()
  })
})
