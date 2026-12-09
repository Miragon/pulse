// @vitest-environment happy-dom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { useHostLocation, type ViewComponent } from "@miragon/pulse-widget-shell/widgets"
import { COCKPIT_VIEW } from "../src/router/routes.js"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import { callsOf, engineList, start, stopPage } from "./page.test-support.js"
import { cause, head, incident, list } from "./incidents.test-support.js"

/**
 * An engine's incidents and a cause on the page (#671 S7b, the design's 2.1, 2.2, 2.5 and 2.12): the
 * incident screen narrowed to the engine where the cockpit's incidents and cause were embedded, the
 * old cause address replaced in its entry before the session is read, the engine's section
 * Incidents current there and the entry under Start across engines, the Engine filter moving the
 * address, a refused profile's one state the cockpit's, a drill of the embedded cockpit onto either
 * place the screen's.
 */

afterEach(stopPage)

const LIST = {
  engines: [
    { id: "prod-a", environment: "prod", dialect: "c7" },
    { id: "prod-b", environment: "prod", dialect: "c7" },
  ],
  refused: [{ id: "legacy", environment: "prod", reason: "auth.tokenEnv names no variable." }],
}

const CAUSE_URL =
  "/app/engines/prod-a/incidents?element=charge&type=failedJob&signature=charge+failed"

const result = (structuredContent: unknown) =>
  Response.json({ result: { content: [{ type: "text", text: "{}" }], structuredContent } })

/** An engine's cause list: Order's charge failing, its rows at the cause where it is asked for. */
const causesOf = (args: Record<string, unknown> = {}) =>
  list(String(args.engine), [head("order", { name: "Order" })], [cause("order", "charge")], {
    ...(args.activityId === undefined
      ? {}
      : { cause: { atElement: { count: 1 }, rows: [incident("i-1", 30)], next: null } }),
  })

/** A view that drills onto the place `args` names on a click, as the embedded cockpit does. */
const drillTo = (args: Record<string, unknown>): ViewComponent => {
  function Drill() {
    const location = useHostLocation()
    return (
      <main>
        <h1>Board</h1>
        <button type="button" onClick={() => location?.report({ args }, "push")}>
          Drill
        </button>
      </main>
    )
  }
  return Drill as ViewComponent
}

/** The server: the engine list, the cause lists, no diagram, the cockpit's start as it is asked. */
function server() {
  return {
    call: ({ name, arguments: args }: { name: string; arguments?: Record<string, unknown> }) => {
      switch (name) {
        case "engine_list_engines":
          return Response.json(engineList(LIST))
        case CAUSES_FEED:
          return result(causesOf(args))
        case "engine_bpmn_xml_data":
          return result({ bpmnXml: null })
        default:
          return result({ args, engines: [{ id: "prod-a" }, { id: "legacy" }] })
      }
    },
  }
}

/** The navigation's entries current on the wide layout's side, by their address. */
const current = () =>
  within(document.querySelector<HTMLElement>("[data-slot=page-side]")!)
    .getAllByRole("link")
    .filter((link) => link.getAttribute("aria-current") === "page")
    .map((link) => link.getAttribute("href"))

describe("the old address of a cause", () => {
  it("gives way to the screen's address in its entry before the page reads its session, and shows the cause", async () => {
    const env = await start(
      "/app/engines/prod-a/incidents/cause?activity=charge&type=failedJob&signature=charge+failed",
      server(),
    )
    expect(env.browser.writes[0]).toEqual({ entry: "replace", url: CAUSE_URL, state: null })
    expect(await screen.findByRole("heading", { level: 1, name: "charge" })).toBeTruthy()
    expect(await screen.findByRole("table", { name: "Incidents with this cause" })).toBeTruthy()
    expect(callsOf(env.fetch, CAUSES_FEED)).toEqual([
      {
        engine: "prod-a",
        activityId: "charge",
        incidentType: "failedJob",
        messageSignature: "charge failed",
      },
    ])
    expect(callsOf(env.fetch, COCKPIT_VIEW)).toEqual([])
    expect(current()).toEqual(["/app/engines/prod-a/incidents"])
  })

  it("is replaced where the session ended, so the sign-in comes back to the screen's address", async () => {
    await start("/app/engines/prod-a/incidents/cause?activity=charge&type=failedJob", {
      session: () => Response.json({ code: "signed_out", message: "No session." }, { status: 401 }),
    })
    expect(screen.getByRole("link", { name: "Sign in again" }).getAttribute("href")).toBe(
      `/app/auth/login?return=${encodeURIComponent("/app/engines/prod-a/incidents?element=charge&type=failedJob")}`,
    )
  })
})

describe("an engine's incidents", () => {
  it("mark the engine's section current, and the Engine filter moves the address in a new entry, the focus at the select", async () => {
    const env = await start("/app/engines/prod-a/incidents?type=failedJob", server())
    await screen.findByRole("table", { name: "Incidents by cause" })
    expect(callsOf(env.fetch, CAUSES_FEED)).toEqual([
      { engine: "prod-a", incidentType: "failedJob" },
    ])
    expect(current()).toEqual(["/app/engines/prod-a/incidents"])

    const select = screen.getByRole<HTMLSelectElement>("combobox", { name: "Engine" })
    select.focus()
    await act(async () => fireEvent.change(select, { target: { value: "" } }))

    expect(env.browser.writes.at(-1)).toMatchObject({
      entry: "push",
      url: "/app/incidents?type=failedJob",
    })
    expect(document.activeElement).toBe(select)
    expect(current()).toEqual(["/app/incidents"])
    await waitFor(() =>
      expect(callsOf(env.fetch, CAUSES_FEED)).toEqual(
        expect.arrayContaining([{ engine: "prod-b", incidentType: "failedJob" }]),
      ),
    )

    await env.browser.back("/app/engines/prod-a/incidents?type=failedJob")
    expect(current()).toEqual(["/app/engines/prod-a/incidents"])
    const heading = screen.getByRole("heading", { level: 1, name: "prod-a · Incidents" })
    await waitFor(() => expect(document.activeElement).toBe(heading))
    expect(env.reload).not.toHaveBeenCalled()
  })

  it("of a refused profile are the cockpit's one state, never the screen", async () => {
    const env = await start("/app/engines/legacy/incidents", server())
    await waitFor(() =>
      expect(callsOf(env.fetch, COCKPIT_VIEW)).toEqual([{ view: "incidents", engine: "legacy" }]),
    )
    expect(callsOf(env.fetch, CAUSES_FEED)).toEqual([])
  })
})

describe("a drill of the embedded cockpit", () => {
  it.each([
    [
      { view: "incidents", engine: "prod-a" },
      "/app/engines/prod-a/incidents",
      "prod-a · Incidents",
    ],
    [
      {
        view: "cluster-detail",
        engine: "prod-a",
        activityId: "charge",
        incidentType: "failedJob",
        messageSignature: "charge failed",
      },
      CAUSE_URL,
      "charge",
    ],
  ])("onto %o opens the screen at %s, the focus on its heading", async (args, url, title) => {
    const env = await start("/app/boards/ops", server(), {
      views: { [COCKPIT_VIEW]: drillTo(args) },
    })
    await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Drill" })))

    expect(env.browser.writes.at(-1)).toMatchObject({ entry: "push", url })
    const heading = await screen.findByRole("heading", { level: 1, name: title })
    await waitFor(() => expect(document.activeElement).toBe(heading))
    expect(current()).toEqual(["/app/engines/prod-a/incidents"])
  })
})
