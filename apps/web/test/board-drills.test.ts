import { describe, expect, it, vi } from "vitest"
import { createPageRouter, type RouterEnv } from "../src/router/router.js"
import { urlOf, viewRouteOf } from "../src/router/routes.js"

/**
 * A board's drills onto a Camunda 8 engine as the page takes them over (step 23 of #670): an
 * incident row opens the instance that holds it with the incident in focus, an engine's count with
 * incident the engine's processes with one. The board's side, which places it drills to, is the
 * engine module's `board-targets.test.ts`; a chat opens the instance in the cockpit's own instance
 * view (#767 C5) and the count the engine's overview (C2).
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

const WITH_INCIDENT = { view: "overview", engine: "shop-c8", focus: "incidents" }

describe("a board's drill onto a Camunda 8 engine on the page", () => {
  it("claims an instance with an incident in focus and the processes with incident", () => {
    const { claims } = routerAt("/app/boards/shop").router.state().shown.location
    expect(claims?.(INCIDENT_IN_FOCUS)).toBe(true)
    expect(claims?.(WITH_INCIDENT)).toBe(true)
    expect(claims?.({ ...INCIDENT_IN_FOCUS, incidentId: ".." })).toBe(false)
    expect(claims?.({ ...WITH_INCIDENT, focus: "jobs" })).toBe(false)
  })

  it("writes them to the incident's address under its instance and the engine's with its scope", () => {
    expect(urlOf(INCIDENT_IN_FOCUS)).toBe(
      "/app/engines/shop-c8/instances/2251799813690412/incidents/2251799813690467",
    )
    expect(urlOf(WITH_INCIDENT)).toBe("/app/engines/shop-c8?scope=incident")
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

  it("opens the engine's processes with incident, the address's scope its list's filter", () => {
    const { router, here } = routerAt("/app/boards/shop")

    router.state().shown.location.report({ args: WITH_INCIDENT }, "push")

    expect(here()).toBe("/app/engines/shop-c8?scope=incident")
    expect(router.state().shown.screen).toEqual({
      kind: "engine",
      engine: "shop-c8",
      filter: { scope: "withIncident" },
    })
  })

  it("reads those addresses back as the places they always named", () => {
    expect(
      viewRouteOf({ pathname: "/app/engines/shop-c8", search: "?scope=incident" }),
    ).toMatchObject({
      place: { view: "overview", engine: "shop-c8" },
      url: "/app/engines/shop-c8?scope=incident",
    })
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
