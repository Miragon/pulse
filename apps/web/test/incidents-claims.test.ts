import { describe, expect, it } from "vitest"
import { allIncidentsAt, sectionAt } from "../src/frame/nav-sections.js"
import { PAGE_PATTERNS } from "../src/pages.js"
import { incidentsUrlOf, oldCauseFilterOf } from "../src/router/incidents-address.js"
import {
  COCKPIT_VIEW,
  routeOf,
  screenOf,
  screenUrlOf,
  urlOf,
  type ViewRoute,
} from "../src/router/routes.js"
import { routerAt } from "./router.test-support.js"

/**
 * An engine's incidents and a cause on the page since #671 S7b (the design's 2.1 and 2.12): the
 * engine's incidents are the incident screen narrowed to the engine, with the screen's query; the
 * page claims the cockpit's places of an engine's incidents and of a cause, which lead to the
 * screen's address; the old address of a cause and the cockpit's query of either are read as the
 * screen's place and replaced by its address in their entry, on a start and on Back and Forward.
 */

/** The view route a URL opens. */
function viewAt(url: string): ViewRoute {
  const { pathname, search } = new URL(url, "http://localhost")
  const route = routeOf({ pathname, search })
  if (route.kind !== "view") throw new Error(`${url} opens no view`)
  return route
}

/** The incident screen narrowed to prod-a, by `filter`. */
const onProdA = (filter: Record<string, string> = {}) => ({
  kind: "incidents",
  engine: "prod-a",
  filter,
})

/** The place of prod-a's section Incidents, whatever the screen there is narrowed to. */
const SECTION = { view: "incidents", engine: "prod-a" }

const CAUSE_URL =
  "/app/engines/prod-a/incidents?element=charge&type=failedJob&signature=Card+declined%3A+%3Cn%3E"
const CAUSE = { elementId: "charge", type: "failedJob", signature: "Card declined: <n>" }

/** The cockpit's place of a cause at charge of type failedJob, its signature left out. */
const CAUSE_PLACE = {
  view: "cluster-detail",
  engine: "prod-a",
  activityId: "charge",
  incidentType: "failedJob",
}

describe("an engine's incidents", () => {
  it.each([
    ["/app/engines/prod-a/incidents", {}],
    [
      "/app/engines/prod-a/incidents?process=order&tenant=north",
      { bpmnProcessId: "order", tenantId: "north" },
    ],
    [CAUSE_URL, CAUSE],
    [
      "/app/engines/prod-a/incidents?type=JOB_NO_RETRIES&before=2026-12-08T10%3A00%3A00.000Z&q=declined",
      { type: "JOB_NO_RETRIES", before: "2026-12-08T10:00:00.000Z", search: "declined" },
    ],
  ])(
    "are the incident screen narrowed to the engine at %s, the address as it is",
    (url, filter) => {
      const route = viewAt(url)
      expect(route.screen).toEqual(onProdA(filter))
      expect(route.url).toBe(url)
      expect(route.place).toEqual(SECTION)
      expect(route.start).toEqual({ view: COCKPIT_VIEW, args: SECTION })
      expect(screenUrlOf(onProdA(filter) as never)).toBe(url)
    },
  )

  it("drop from their address what the screen does not read, and escape the engine", () => {
    expect(
      viewAt("/app/engines/prod-a/incidents?before=yesterday&engine=prod-b&process=order").url,
    ).toBe("/app/engines/prod-a/incidents?process=order")
    expect(incidentsUrlOf({ type: "failedJob" }, "prod a/b")).toBe(
      "/app/engines/prod%20a%2Fb/incidents?type=failedJob",
    )
    expect(viewAt("/app/engines/prod%20a%2Fb/incidents?type=failedJob").screen).toEqual({
      kind: "incidents",
      engine: "prod a/b",
      filter: { type: "failedJob" },
    })
  })

  it("mark the engine's section Incidents whatever they are narrowed to, never the entry under Start", () => {
    for (const url of ["/app/engines/prod-a/incidents", CAUSE_URL]) {
      const { place } = viewAt(url)
      expect(sectionAt(place)).toBe("incidents")
      expect(place.engine).toBe("prod-a")
      expect(allIncidentsAt(place)).toBe(false)
    }
  })

  it("keep an engine of dots in the cockpit's query, which the screen never reads", () => {
    const route = routeOf({ pathname: "/app/engines/%2E/incidents", search: "?type=failedJob" })
    expect(route).toMatchObject({
      url: "/app/cockpit?view=incidents&engine=.&incidentType=failedJob",
    })
    expect(route).not.toHaveProperty("screen")
  })
})

describe("the places the page claims", () => {
  it("show the incident screen at the cockpit's incidents of an engine and at a cause", () => {
    expect(screenOf(SECTION)).toEqual(onProdA())
    const cause = {
      view: "cluster-detail",
      engine: "prod-a",
      activityId: "charge",
      incidentType: "failedJob",
    }
    expect(screenOf(cause)).toEqual(onProdA({ elementId: "charge", type: "failedJob" }))
    expect(screenOf({ ...cause, messageSignature: "Card declined: <n>" })).toEqual(onProdA(CAUSE))
  })

  it("lead to the screen's address in its words, which reads back to the same screen", () => {
    const cause = {
      view: "cluster-detail",
      engine: "prod-a",
      activityId: "charge",
      incidentType: "failedJob",
      messageSignature: "Card declined: <n>",
    }
    expect(urlOf(cause)).toBe(CAUSE_URL)
    expect(viewAt(urlOf(cause)).screen).toEqual(screenOf(cause))
    expect(urlOf(SECTION)).toBe("/app/engines/prod-a/incidents")
  })

  it("are none for an argument the screen does not carry, a value that is no text, or an engine of dots", () => {
    const cause = { view: "cluster-detail", engine: "prod-a", activityId: "charge" }
    expect(screenOf({ ...cause, incidentType: "failedJob", label: "Charge" })).toBeUndefined()
    expect(screenOf({ ...cause, incidentType: 7 })).toBeUndefined()
    expect(urlOf({ ...cause, incidentType: 7 })).toBe(
      "/app/cockpit?view=cluster-detail&engine=prod-a&activityId=charge&incidentType=7",
    )
    expect(screenOf({ ...SECTION, board: "ops" })).toBeUndefined()
    expect(screenOf({ ...SECTION, focus: "incidents" })).toBeUndefined()
    expect(screenOf({ view: "incidents", engine: ".." })).toBeUndefined()
    expect(screenOf({ view: "jobs", engine: "prod-a", incidentType: "failedJob" })).toBeUndefined()
  })
})

describe("the old address of a cause", () => {
  it.each([
    [
      "/app/engines/prod-a/incidents/cause?activity=charge&type=failedJob&signature=Card+declined%3A+%3Cn%3E",
      CAUSE_URL,
      CAUSE,
    ],
    // Without a signature: the element and the type, which may hold several causes.
    [
      "/app/engines/prod-a/incidents/cause?activity=charge&type=failedJob&utm_source=mail&q=x",
      "/app/engines/prod-a/incidents?element=charge&type=failedJob",
      { elementId: "charge", type: "failedJob" },
    ],
    // A Camunda 7 multi-instance body as it is: the cause list's feed reads it as its element.
    [
      "/app/engines/prod-a/incidents/cause?activity=charge%23multiInstanceBody&type=failedJob",
      "/app/engines/prod-a/incidents?element=charge%23multiInstanceBody&type=failedJob",
      { elementId: "charge#multiInstanceBody", type: "failedJob" },
    ],
  ])("reads %s as the screen's place, named anew %s", (old, url, filter) => {
    const route = viewAt(old)
    expect(route.url).toBe(url)
    expect(route.place).toEqual(SECTION)
    expect(route.screen).toEqual(onProdA(filter))
  })

  it("stays a page the server serves for the transition", () => {
    expect(PAGE_PATTERNS).toContain("/app/engines/:engine/incidents/cause")
    expect(oldCauseFilterOf("?signature=&activity=charge")).toEqual({ elementId: "charge" })
  })

  it("is replaced in its entry on Back and Forward too, the screen staying", () => {
    const { router, back, replace, here } = routerAt("/app/engines/prod-a/incidents")
    const { generation } = router.state().shown
    back("/app/engines/prod-a/incidents/cause?activity=charge&type=failedJob", { trail: 1 })

    const url = "/app/engines/prod-a/incidents?element=charge&type=failedJob"
    expect(replace).toHaveBeenLastCalledWith({ trail: 1 }, "", url)
    expect(here()).toBe(url)
    expect(router.state().shown).toMatchObject({
      generation,
      screen: onProdA({ elementId: "charge", type: "failedJob" }),
    })
    expect(router.state().moves).toBe(1)
  })
})

describe("the cockpit's query of an engine's incidents and of a cause", () => {
  it.each([
    ["view=incidents&engine=prod-a", "/app/engines/prod-a/incidents", {}],
    [
      "view=incidents&engine=prod-a&processDefinitionKey=order&incidentType=failedJob",
      "/app/engines/prod-a/incidents?process=order&type=failedJob",
      { bpmnProcessId: "order", type: "failedJob" },
    ],
    [
      "view=cluster-detail&engine=prod-a&activityId=charge&incidentType=failedJob&messageSignature=Card+declined%3A+%3Cn%3E",
      CAUSE_URL,
      CAUSE,
    ],
  ])("reads %s as the screen's address %s", (query, url, filter) => {
    const route = viewAt(`/app/cockpit?${query}`)
    expect(route.url).toBe(url)
    expect(route.place).toEqual(SECTION)
    expect(route.screen).toEqual(onProdA(filter))
    expect(route.start).toEqual({ view: COCKPIT_VIEW, args: SECTION })
  })

  it("leaves a place the screen does not show to the cockpit, which refuses what it does not take", () => {
    const url = "/app/cockpit?view=incidents&engine=prod-a&utm_source=mail"
    expect(viewAt(url)).toMatchObject({
      url,
      start: { view: COCKPIT_VIEW, args: { ...SECTION, utm_source: "mail" } },
    })
    expect(viewAt(url)).not.toHaveProperty("screen")
  })

  it("is replaced in its entry on Back too", () => {
    const { back, replace, here } = routerAt("/app")
    back("/app/cockpit?view=cluster-detail&engine=prod-a&activityId=charge&incidentType=failedJob")
    const url = "/app/engines/prod-a/incidents?element=charge&type=failedJob"
    expect(replace).toHaveBeenLastCalledWith(null, "", url)
    expect(here()).toBe(url)
  })
})

describe("the router at the places the page claims", () => {
  it("takes over the cockpit's drill to an engine's incidents and to a cause, each a new entry at the screen's address", () => {
    for (const [args, url, filter] of [
      [SECTION, "/app/engines/prod-a/incidents", {}],
      [
        {
          view: "cluster-detail",
          engine: "prod-a",
          activityId: "charge",
          incidentType: "failedJob",
        },
        "/app/engines/prod-a/incidents?element=charge&type=failedJob",
        { elementId: "charge", type: "failedJob" },
      ],
    ] as const) {
      const { router, push } = routerAt("/app/boards/ops")
      const first = router.state()
      first.shown.location.report({ args, memo: { trail: 1 } }, "push")
      expect(push).toHaveBeenLastCalledWith({ trail: 1 }, "", url)
      expect(router.state().shown.screen).toEqual(onProdA(filter))
      expect(router.state().shown.generation).toBe(first.shown.generation + 1)
      expect(router.state().moves).toBe(first.moves + 1)
      expect(first.shown.location.claims?.(args)).toBe(true)
    }
  })

  it("keeps the screen as an engine is picked or left, a new entry each, the focus where it is", () => {
    const { router, push, back, here } = routerAt("/app/incidents?type=failedJob")
    const first = router.state()
    router.refine("/app/engines/prod-a/incidents?type=failedJob", "push")
    expect(push).toHaveBeenLastCalledWith(null, "", "/app/engines/prod-a/incidents?type=failedJob")
    expect(router.state()).toMatchObject({
      shown: { generation: first.shown.generation, screen: onProdA({ type: "failedJob" }) },
      moves: first.moves,
    })
    expect(router.state().route.place).toEqual(SECTION)
    router.refine("/app/incidents?type=failedJob", "push")
    expect(here()).toBe("/app/incidents?type=failedJob")
    expect(router.state().shown.screen).toEqual({
      kind: "incidents",
      filter: { type: "failedJob" },
    })
    // Back to the engine's entry: the same screen, the focus moving with the page's move.
    back("/app/engines/prod-a/incidents?type=failedJob")
    expect(router.state()).toMatchObject({
      shown: { generation: first.shown.generation, screen: onProdA({ type: "failedJob" }) },
      moves: first.moves + 1,
    })
  })
})

describe("an argument a place leaves empty or out", () => {
  it.each([
    // A cause whose incidents have no message: its signature empty, its element and type alone.
    [
      "activityId=charge&incidentType=failedJob&messageSignature=",
      "activity=charge&type=failedJob&signature=",
      "/app/engines/prod-a/incidents?element=charge&type=failedJob",
      { elementId: "charge", type: "failedJob" },
    ],
    // Without its type: the element alone, which may hold several causes.
    [
      "activityId=charge",
      "activity=charge",
      "/app/engines/prod-a/incidents?element=charge",
      { elementId: "charge" },
    ],
  ])(
    "narrows nothing: the cockpit's query %s reads as the cause's old address does",
    (cockpit, old, url, filter) => {
      for (const at of [
        `/app/cockpit?view=cluster-detail&engine=prod-a&${cockpit}`,
        `/app/engines/prod-a/incidents/cause?${old}`,
      ]) {
        const route = viewAt(at)
        expect(route.url).toBe(url)
        expect(route.screen).toEqual(onProdA(filter))
        expect(sectionAt(route.place)).toBe("incidents")
      }
      const place = {
        view: "cluster-detail",
        engine: "prod-a",
        ...Object.fromEntries(new URLSearchParams(cockpit)),
      }
      expect(screenOf(place)).toEqual(onProdA(filter))
      expect(urlOf(place)).toBe(url)
    },
  )

  it("is claimed where the cockpit reports it, a new entry at the screen's canonical address", () => {
    const { router, push } = routerAt("/app/boards/ops")
    const first = router.state()
    const args = { ...CAUSE_PLACE, messageSignature: "" }
    expect(first.shown.location.claims?.(args)).toBe(true)
    first.shown.location.report({ args }, "push")
    const url = "/app/engines/prod-a/incidents?element=charge&type=failedJob"
    expect(push).toHaveBeenLastCalledWith(null, "", url)
    expect(router.state().shown.screen).toEqual(onProdA({ elementId: "charge", type: "failedJob" }))
    expect(sectionAt(router.state().route.place)).toBe("incidents")
    expect(urlOf({ ...SECTION, processDefinitionKey: "", incidentType: "" })).toBe(
      "/app/engines/prod-a/incidents",
    )
  })

  it("is dropped from an address whose engine can be no segment, which keeps the cockpit's query", () => {
    expect(
      routeOf({ pathname: "/app/engines/%2E/incidents", search: "?type=&process=order" }),
    ).toMatchObject({
      url: "/app/cockpit?view=incidents&engine=.&processDefinitionKey=order",
    })
  })
})

describe("the engine's incidents narrowed to a process", () => {
  const place = { ...SECTION, processDefinitionKey: "order" }

  it("are claimed, as the address the router writes for them reads them", () => {
    expect(screenOf(place)).toEqual(onProdA({ bpmnProcessId: "order" }))
    expect(urlOf(place)).toBe("/app/engines/prod-a/incidents?process=order")
    expect(viewAt(urlOf(place)).screen).toEqual(screenOf(place))
    const { router, push } = routerAt("/app/boards/ops")
    expect(router.state().shown.location.claims?.(place)).toBe(true)
    router.state().shown.location.report({ args: place }, "push")
    expect(push).toHaveBeenLastCalledWith(null, "", "/app/engines/prod-a/incidents?process=order")
    expect(router.state().shown.screen).toEqual(onProdA({ bpmnProcessId: "order" }))
  })

  it("leave a tenant, which the cockpit's incidents never took, to the cockpit, the process's places the process screen's", () => {
    const inTenant = { ...place, tenantId: "north" }
    expect(screenOf(inTenant)).toBeUndefined()
    expect(urlOf(inTenant)).toBe(
      "/app/cockpit?view=incidents&engine=prod-a&processDefinitionKey=order&tenantId=north",
    )
    expect(screenOf({ ...place, view: "process-detail" })).toMatchObject({ kind: "process" })
    expect(screenOf({ ...place, view: "process-instances", focus: "running" })).toBeUndefined()
  })
})
