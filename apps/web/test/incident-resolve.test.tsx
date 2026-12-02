// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import { startUrlOf, IncidentResolve } from "../src/screens/instance/incident-resolve.js"
import { INCIDENT_DETAIL_FEED } from "../src/screens/instance/instance-feed.js"
import { COCKPIT_VIEW } from "../src/router/routes.js"
import { useScreenShown } from "../src/screens/screen-shown.js"

/**
 * An incident the page knows by its id alone on a Camunda 8 cluster (#767, slice C7): the
 * cockpit's incident view reads Camunda 7's alone, so the page reads the cockpit's start of it,
 * which opens at the instance that holds the incident, and names its entry anew with that
 * incident's address under the instance; it never reads the incident view's feed there. Camunda
 * 7's way (the feed, a copy's root) is `instance-screen.test.tsx`'s.
 */

afterEach(cleanup)

const LIST = {
  engines: [
    { id: "prod", environment: "default", dialect: "c7" },
    { id: "orders", environment: "default", dialect: "c8" },
  ],
}

/** The cockpit's start of the cluster's incident: the instance that holds it, the incident first. */
const OPENED = {
  engineId: "orders",
  engines: LIST.engines,
  start: {
    view: {
      section: "instance-detail",
      processInstanceId: "2251799813690412",
      incidentId: "2251799813690467",
    },
    data: {},
  },
}

/** The resolve as the incident's route holds it: ready once the engine list placed the engine. */
function Resolving({ navigate }: { navigate: (url: string, entry?: "push" | "replace") => void }) {
  const shown = useScreenShown("orders", "incident")
  return (
    <IncidentResolve
      engine="orders"
      incident="2251799813690467"
      navigate={navigate}
      ready={shown === "screen"}
    />
  )
}

describe("a cluster's incident the page knows by its id alone", () => {
  it("leads to the instance the cockpit's start opened, the incident in focus", () => {
    expect(startUrlOf("orders", "2251799813690467", OPENED)).toBe(
      "/app/engines/orders/instances/2251799813690412/incidents/2251799813690467",
    )
    // A start that names no incident in focus focuses the one asked for.
    const unfocused = { start: { view: { processInstanceId: "2251799813690412" } } }
    expect(startUrlOf("orders", "2251799813690467", unfocused)).toBe(
      "/app/engines/orders/instances/2251799813690412/incidents/2251799813690467",
    )
    // A start that opened no instance names no address: the page stays where it is.
    expect(startUrlOf("orders", "x", { start: null })).toBeUndefined()
  })

  it("stays where the cockpit's start opened no instance, naming no address", async () => {
    const navigate = vi.fn<(url: string, entry?: "push" | "replace") => void>()
    const asked = vi.fn(() => ({ engineId: null, engines: LIST.engines, start: null }))
    render(
      <TestViewHost
        tools={{ engine_list_engines: LIST, [COCKPIT_VIEW]: asked }}
        locale="en"
        writes={false}
        followUp="none"
      >
        <Resolving navigate={navigate} />
      </TestViewHost>,
    )
    await vi.waitFor(() => {
      expect(asked).toHaveBeenCalled()
    })
    expect(navigate).not.toHaveBeenCalled()
  })

  it("reads the cockpit's start of it, never the incident view's feed, and names its entry anew", async () => {
    const navigate = vi.fn<(url: string, entry?: "push" | "replace") => void>()
    const asked = vi.fn((args: unknown) => {
      void args
      return OPENED
    })
    const feed = vi.fn(() => ({ processInstanceId: "wrong", rootCause: null }))
    render(
      <TestViewHost
        tools={{
          engine_list_engines: LIST,
          [COCKPIT_VIEW]: asked,
          [INCIDENT_DETAIL_FEED]: feed,
        }}
        locale="en"
        writes={false}
        followUp="none"
      >
        <Resolving navigate={navigate} />
      </TestViewHost>,
    )
    // Its bar names the incident by its short id while the start reads.
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(
      "Incident …13690467",
    )
    await vi.waitFor(() => {
      expect(navigate).toHaveBeenCalledWith(
        "/app/engines/orders/instances/2251799813690412/incidents/2251799813690467",
        "replace",
      )
    })
    expect(asked).toHaveBeenCalledWith({
      view: "incident-detail",
      engine: "orders",
      incidentId: "2251799813690467",
    })
    expect(feed).not.toHaveBeenCalled()
  })
})
