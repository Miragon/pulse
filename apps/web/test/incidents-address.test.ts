import { describe, expect, it } from "vitest"
import { allIncidentsAt, sectionAt } from "../src/frame/nav-sections.js"
import { PAGE_PATTERNS, PAGES } from "../src/pages.js"
import {
  INCIDENTS_SEARCH_MOST,
  incidentsFilterOf,
  incidentsUrlOf,
} from "../src/router/incidents-address.js"
import { routeOf, screenOf, screenUrlOf, urlOf, type ViewRoute } from "../src/router/routes.js"

/**
 * The incident screen's address over every engine (#671 S7a, the design's 2.1): `/app/incidents`,
 * a route kind of its own beside the search's, its query the screen's filter alone with the
 * defaults left out, read back to the same filter; the navigation's entry under Start current
 * there whatever the filter, no engine's section.
 */

/** The view route a URL opens. */
function viewAt(url: string): ViewRoute {
  const { pathname, search } = new URL(url, "http://localhost")
  const route = routeOf({ pathname, search })
  if (route.kind !== "view") throw new Error(`${url} opens no view`)
  return route
}

describe("the incident screen's address", () => {
  it("is a page the server serves, the start page's first", () => {
    expect(PAGES.allIncidents).toBe("/app/incidents")
    expect(PAGE_PATTERNS).toContain("/app/incidents")
  })

  it.each([
    [{}, "/app/incidents"],
    [{ bpmnProcessId: "order" }, "/app/incidents?process=order"],
    [{ bpmnProcessId: "order", tenantId: "north" }, "/app/incidents?process=order&tenant=north"],
    [
      { elementId: "charge", type: "failedJob", signature: "Card declined: <n>" },
      "/app/incidents?element=charge&type=failedJob&signature=Card+declined%3A+%3Cn%3E",
    ],
    [{ before: "2026-12-08T10:00:00.000Z" }, "/app/incidents?before=2026-12-08T10%3A00%3A00.000Z"],
    [{ search: "declined" }, "/app/incidents?q=declined"],
    [
      {
        search: "x",
        before: "2026-12-08T10:00:00.000Z",
        signature: "s",
        type: "JOB_NO_RETRIES",
        elementId: "e",
        tenantId: "t",
        bpmnProcessId: "p",
      },
      "/app/incidents?process=p&tenant=t&element=e&type=JOB_NO_RETRIES&signature=s&before=2026-12-08T10%3A00%3A00.000Z&q=x",
    ],
  ])("writes %o at %s and reads it back", (filter, url) => {
    expect(incidentsUrlOf(filter)).toBe(url)
    expect(incidentsFilterOf(new URL(url, "http://localhost").search)).toEqual(filter)
  })

  it("leaves out what is no filter: an empty value, a tenant without a process, a blank search", () => {
    expect(incidentsFilterOf("?process=&tenant=north&q=%20%20&element=")).toEqual({})
    expect(incidentsFilterOf("?q=%20card%20")).toEqual({ search: "card" })
    expect(incidentsUrlOf({ search: "  card " })).toBe("/app/incidents?q=card")
    expect(incidentsUrlOf({ tenantId: "north" })).toBe("/app/incidents")
  })

  it("leaves out a value every engine's feed would refuse: a time that is none, a longer search", () => {
    const most = "x".repeat(INCIDENTS_SEARCH_MOST)

    expect(incidentsFilterOf(`?before=yesterday&q=${most}y`)).toEqual({})
    expect(incidentsFilterOf("?before=2026-12-08T10:00:00")).toEqual({})
    expect(incidentsFilterOf("?before=2026-13-45")).toEqual({})
    expect(incidentsFilterOf("?before=2026-02-30")).toEqual({})
    expect(incidentsFilterOf("?before=2026-12-08T24:00:00Z")).toEqual({})
    expect(incidentsFilterOf(`?before=2026-12-08&q=${most}`)).toEqual({
      before: "2026-12-08",
      search: most,
    })
    expect(incidentsFilterOf("?before=2026-12-08T10:00:00%2B02:00").before).toBe(
      "2026-12-08T10:00:00+02:00",
    )
    expect(viewAt("/app/incidents?before=yesterday&process=order").url).toBe(
      "/app/incidents?process=order",
    )
    expect(viewAt("/app/incidents?before=2026-04-31&process=order").url).toBe(
      "/app/incidents?process=order",
    )
    expect(incidentsUrlOf({ search: `${most}y`, before: "soon" })).toBe("/app/incidents")
  })

  it("opens the incident screen at its own place, its canonical address dropping what it does not read", () => {
    const route = viewAt("/app/incidents?q=%20card%20&engine=prod&process=order&tenant=north")

    expect(route.place).toEqual({ view: "all-incidents" })
    expect(route.screen).toEqual({
      kind: "incidents",
      filter: { bpmnProcessId: "order", tenantId: "north", search: "card" },
    })
    expect(route.url).toBe("/app/incidents?process=order&tenant=north&q=card")
    expect(route.title).toEqual({ kind: "product" })
    expect(screenUrlOf({ kind: "incidents", filter: {} })).toBe("/app/incidents")
  })

  it("is no place of the cockpit's: no view claims it, and an engine's incidents keep their address", () => {
    expect(screenOf({ view: "incidents" })).toBeUndefined()
    expect(urlOf({ view: "incidents", engine: "prod" })).toBe("/app/engines/prod/incidents")
    // The engine's incidents are the same screen narrowed to the engine (#671 S7b).
    expect(viewAt("/app/engines/prod/incidents").screen).toEqual({
      kind: "incidents",
      engine: "prod",
      filter: {},
    })
    // The search keeps its own address beside it.
    expect(viewAt("/app/search?q=%20ORD-1%20").url).toBe("/app/search?q=ORD-1")
  })
})

describe("the navigation's entry of the incident screen", () => {
  it("is current across engines whatever the filter, and no engine's section", () => {
    const across = viewAt("/app/incidents?process=order&element=charge").place
    expect(allIncidentsAt(across)).toBe(true)
    expect(sectionAt(across)).toBe("incidents")
    expect(allIncidentsAt({ view: "incidents", engine: "prod" })).toBe(false)
    expect(allIncidentsAt({ view: "landing" })).toBe(false)
    expect(allIncidentsAt({ view: "search", q: "x" })).toBe(false)
  })

  it("is not current at the cockpit's own incidents that name no engine, which it does not open", () => {
    const cockpit = viewAt("/app/cockpit?view=incidents")

    expect(cockpit.screen).toBeUndefined()
    expect(allIncidentsAt(cockpit.place)).toBe(false)
  })
})
