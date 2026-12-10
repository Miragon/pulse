import { describe, expect, it, vi } from "vitest"
import { createPageRouter, type RouterEnv } from "../src/router/router.js"
import { urlOf, viewRouteOf } from "../src/router/routes.js"

/**
 * Two places the page takes over from a board's drill (step 23 of #670). An incident row on a
 * Camunda 8 engine, whose incidents the cockpit's incident view does not read, opens the instance
 * that holds it with the incident in focus. The processes with incident in focus, at the engine's
 * own address with `?scope=incident`, are where a board's count with incident leads only on an
 * engine the cockpit's incidents do not read; they read every dialect today, so a cluster's count
 * opens its incidents (#671 S9). The board's side, which places it drills to, is the engine
 * module's `board-targets.test.ts`; a chat opens the instance in the cockpit's own instance view
 * (#767 C5).
 */

/** A browser at `url` as the router uses it, recording its pushes. */
function routerAt(url: string) {
  const location = { pathname: "", search: "" }
  let state: unknown = null
  const moveTo = (to: string, data: unknown) => {
    const next = new URL(to, "http://localhost")
    location.pathname = next.pathname
    location.search = next.search
    state = data
  }
  moveTo(url, null)
  const push = vi.fn((data: unknown, _unused: string, to: string) => moveTo(to, data))
  const env: RouterEnv = {
    location,
    history: {
      get state() {
        return state
      },
      pushState: push,
      replaceState: vi.fn((data: unknown, _unused: string, to: string) => moveTo(to, data)),
    },
    onPopState: () => () => {},
    reload: vi.fn(),
  }
  const router = createPageRouter(env, viewRouteOf(location))
  return { router, push, here: () => `${location.pathname}${location.search}` }
}

const INCIDENT_IN_FOCUS = {
  view: "instance-detail",
  engine: "shop-c8",
  processInstanceId: "2251799813690412",
  incidentId: "2251799813690467",
}

const PROCESSES_WITH_INCIDENT = { view: "overview", engine: "orders", focus: "incidents" }

describe("a board's drill onto a Camunda 8 engine's incident on the page", () => {
  it("claims the instance with an incident in focus", () => {
    const { claims } = routerAt("/app/boards/shop").router.state().shown.location
    expect(claims?.(INCIDENT_IN_FOCUS)).toBe(true)
    expect(claims?.({ ...INCIDENT_IN_FOCUS, incidentId: ".." })).toBe(false)
  })

  it("writes it to the incident's address under its instance", () => {
    expect(urlOf(INCIDENT_IN_FOCUS)).toBe(
      "/app/engines/shop-c8/instances/2251799813690412/incidents/2251799813690467",
    )
  })

  it("opens the instance with the incident in focus in a new entry, the focus moving", () => {
    const { router, push, here } = routerAt("/app/boards/shop")
    const first = router.state()

    first.shown.location.report({ args: INCIDENT_IN_FOCUS }, "push")

    expect(push).toHaveBeenCalledTimes(1)
    expect(here()).toBe(
      "/app/engines/shop-c8/instances/2251799813690412/incidents/2251799813690467",
    )
    expect(router.state().shown.screen).toEqual({
      kind: "instance",
      engine: "shop-c8",
      instance: "2251799813690412",
      incident: "2251799813690467",
    })
    expect(router.state().moves).toBe(first.moves + 1)
  })

  it("reads that address back as the incident it always named", () => {
    const incident = viewRouteOf({
      pathname: "/app/engines/shop-c8/instances/2251799813690412/incidents/2251799813690467",
      search: "",
    })
    expect(incident.place).toEqual({
      view: "incident-detail",
      engine: "shop-c8",
      incidentId: "2251799813690467",
    })
  })
})

describe("an engine's processes with incident in focus on the page", () => {
  it("claims the engine's overview with the incidents in focus, no other focus", () => {
    const { claims } = routerAt("/app/boards/shop").router.state().shown.location
    expect(claims?.(PROCESSES_WITH_INCIDENT)).toBe(true)
    expect(claims?.({ ...PROCESSES_WITH_INCIDENT, focus: "jobs" })).toBe(false)
  })

  it("writes it to the engine's own address with its list's scope", () => {
    expect(urlOf(PROCESSES_WITH_INCIDENT)).toBe("/app/engines/orders?scope=incident")
  })

  it("opens the engine's processes with incident, the address's scope its list's filter", () => {
    const { router, here } = routerAt("/app/boards/shop")

    router.state().shown.location.report({ args: PROCESSES_WITH_INCIDENT }, "push")

    expect(here()).toBe("/app/engines/orders?scope=incident")
    expect(router.state().shown.screen).toEqual({
      kind: "engine",
      engine: "orders",
      filter: { scope: "withIncident" },
    })
  })

  it("reads that address back as the overview it always named", () => {
    expect(
      viewRouteOf({ pathname: "/app/engines/orders", search: "?scope=incident" }),
    ).toMatchObject({
      place: { view: "overview", engine: "orders" },
      url: "/app/engines/orders?scope=incident",
    })
  })
})
