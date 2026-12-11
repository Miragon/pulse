import { describe, expect, it } from "vitest"
import { PAGE_PATTERNS } from "../src/pages.js"
import { COCKPIT_VIEW, routeOf, urlOf, type ViewRoute } from "../src/router/routes.js"
import { routerAt } from "./router.test-support.js"

/**
 * The web app's old addresses that left the page in 0.41.0, one minor version after the release
 * that replaced them (owner decision of 2026-12-10), as `/app/fleet` and a cause's old address did
 * in 0.40.0 (#671 S10): the cockpit's query of a place with an address of its own, every view's
 * address before the page's own (0.30.0), and the engine's instances narrowed to a process
 * (`instances?process=…`), which the process screen has shown at the process's own address since
 * 0.30.0 (its tenant since 0.35.0), though the cockpit's drill to them wrote the old one until
 * 0.40.0. Both lie under a page the server still serves (`/app/cockpit` for the places only it
 * names, the engine's instances), so the page reads them: the cockpit's query as an address that
 * names no page, the start page at `/app`; the engine's instances without the process they no
 * longer read. What the page writes never is such a query, a place with an argument without a
 * value included. The jobs of a key in a tenant got their address in 0.41.0
 * (test/jobs-tenant-address.test.ts), so their cockpit's query left one minor version later, in
 * 0.42.0, as the others did.
 */

/** The view route a URL opens. */
function viewAt(url: string): ViewRoute {
  const { pathname, search } = new URL(url, "http://localhost")
  const route = routeOf({ pathname, search })
  if (route.kind !== "view") throw new Error(`${url} opens no view`)
  return route
}

/** The route of an address that names no page: the start page at `/app`, the landing its start. */
const NO_PAGE = {
  place: { view: "landing" },
  url: "/app",
  start: { view: COCKPIT_VIEW, args: { view: "landing" } },
  screen: { kind: "start" },
}

describe("the cockpit's query of a place with an address of its own", () => {
  it.each([
    "view=fleet",
    "engine=prod-a",
    "view=overview&engine=prod-a&focus=incidents",
    "view=board&board=invoices",
    "view=process-detail&engine=prod-a&processDefinitionKey=invoice&focus=incidents",
    "view=process-instances&engine=prod-a&processDefinitionKey=invoice",
    "view=instance-detail&engine=prod-a&processInstanceId=pi-1",
    "view=history&engine=prod-a&processInstanceId=pi-1",
    "view=incidents&engine=prod-a",
    "view=cluster-detail&engine=prod-a&activityId=charge&incidentType=failedJob&messageSignature=x",
    "view=jobs&engine=prod-a&failedOnly=true",
  ])("names no page at ?%s: the start page at /app", (query) => {
    expect(viewAt(`/app/cockpit?${query}`)).toMatchObject(NO_PAGE)
  })

  it("names no page on Back either, its entry named /app", () => {
    const { router, back, replace, here } = routerAt("/app/engines/prod-a/jobs")
    back("/app/cockpit?view=jobs&engine=prod-a", { trail: 2 })
    expect(replace).toHaveBeenLastCalledWith({ trail: 2 }, "", "/app")
    expect(here()).toBe("/app")
    expect(router.state().shown.screen).toEqual({ kind: "start" })
  })

  it("leaves an engine's incidents narrowed by a process and a type, which their route never took, to the tool", () => {
    const url =
      "/app/cockpit?view=incidents&engine=prod-a&processDefinitionKey=order&incidentType=failedJob"
    const route = viewAt(url)
    expect(route.url).toBe(url)
    expect(route).not.toHaveProperty("screen")
    expect(route.start).toEqual({ view: COCKPIT_VIEW, args: route.place })
  })
})

describe("the cockpit's query of the jobs of a key in a tenant, which left in 0.42.0", () => {
  // The query the page wrote for the cockpit's drill to them from 0.35.0 to 0.40.0, which the tool
  // refused then, read as their address in 0.41.0, the release that gave them one.
  const OLD = "/app/cockpit?view=jobs&engine=prod-a&processDefinitionKey=invoice&onlyTenant=north"

  it.each([
    ["them", OLD],
    ["those without retries", `${OLD}&failedOnly=true`],
  ])("names no page for %s: the start page at /app", (_, url) => {
    expect(viewAt(url)).toMatchObject(NO_PAGE)
  })

  it("names no page on Back either, its entry named /app", () => {
    const { router, back, replace, here } = routerAt("/app/engines/prod-a/jobs")
    back(OLD, { trail: 2 })
    expect(replace).toHaveBeenLastCalledWith({ trail: 2 }, "", "/app")
    expect(here()).toBe("/app")
    expect(router.state().shown.screen).toEqual({ kind: "start" })
  })
})

describe("the engine's instances narrowed to a process", () => {
  it("drop the process and its tenant: the engine's instances, the cockpit's view", () => {
    const route = viewAt("/app/engines/prod-a/instances?process=invoice&tenant=south")
    expect(route.place).toEqual({ view: "process-instances", engine: "prod-a" })
    expect(route.url).toBe("/app/engines/prod-a/instances")
    expect(route).not.toHaveProperty("screen")
    expect(route.start).toEqual({ view: COCKPIT_VIEW, args: route.place })
  })

  it("are never written: the cockpit's drill to a process's instances leads to the process's address", () => {
    const args = {
      view: "process-instances",
      engine: "prod-a",
      processDefinitionKey: "invoice",
      onlyTenant: "south",
    }
    const url = "/app/engines/prod-a/processes/invoice?tenant=south"
    expect(urlOf(args)).toBe(url)
    const { router, push } = routerAt("/app/boards/ops")
    router.state().shown.location.report({ args }, "push")
    expect(push).toHaveBeenLastCalledWith(null, "", url)
    expect(router.state().shown.screen).toMatchObject({ kind: "process", tenantId: "south" })
  })
})

describe("a place with an argument without a value (null) its address does not carry", () => {
  // The jobs in no tenant carry it beside their process (`tenant=`, test/jobs-tenant-address.test.ts);
  // any other place is written at the address of the place without it, as the page read the
  // cockpit's query without the argument back before, never a query that left.
  it.each([
    [{ view: "jobs", engine: "prod-a", onlyTenant: null }, "/app/engines/prod-a/jobs"],
    [{ view: "landing", onlyTenant: null }, "/app"],
  ])("writes %o at the address of the place without it, which reads back to %s", (args, to) => {
    expect(urlOf(args)).toBe(to)
    expect(viewAt(to).url).toBe(to)
  })

  it("keeps the cockpit's report of one at that address, never the start page", () => {
    const { router, push } = routerAt("/app/engines/prod-a/jobs?failed=true")
    const jobs = { view: "jobs", engine: "prod-a" }
    router.state().shown.location.report({ args: { ...jobs, onlyTenant: null } }, "push")
    expect(push).toHaveBeenLastCalledWith(null, "", "/app/engines/prod-a/jobs")
    expect(router.state().route).toMatchObject({ place: jobs, url: "/app/engines/prod-a/jobs" })
  })
})

describe("the pages the old addresses lay under", () => {
  it("stay, so the server serves the page there and it reads them", () => {
    expect(PAGE_PATTERNS).toContain("/app/cockpit")
    expect(PAGE_PATTERNS).toContain("/app/engines/:engine/instances")
  })
})
