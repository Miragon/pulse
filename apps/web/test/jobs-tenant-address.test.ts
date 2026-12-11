import { describe, expect, it } from "vitest"
import { COCKPIT_VIEW, routeOf, urlOf, type ViewRoute } from "../src/router/routes.js"
import { routerAt } from "./router.test-support.js"

/**
 * The address of the jobs of a key narrowed to a tenant (owner decision of 2026-12-11), as the
 * cockpit's process view drills to them where the process's key is in other tenants too
 * (`onlyTenant`): `tenant=<id>` beside the process names the jobs in that tenant, `tenant=` those
 * in none, an empty id being no tenant's; without it the key's jobs in every tenant. The page
 * writes it and reads it on a load and a reload, so the list reopens narrowed as it was and the
 * cockpit starts it with the same arguments (`engine_open_cockpit` takes `onlyTenant` on the jobs
 * since then). The address carries a tenant beside a process alone, as the incident screen's does.
 * The cockpit's query the page wrote for them before stays readable until 0.42.0.
 */

/** The view route a URL opens. */
function viewAt(url: string): ViewRoute {
  const { pathname, search } = new URL(url, "http://localhost")
  const route = routeOf({ pathname, search })
  if (route.kind !== "view") throw new Error(`${url} opens no view`)
  return route
}

const JOBS = { view: "jobs", engine: "prod-a", processDefinitionKey: "invoice" }
const URL_OF_JOBS = "/app/engines/prod-a/jobs?process=invoice"

describe("the jobs of a key narrowed to a tenant", () => {
  it.each([
    [{ ...JOBS, onlyTenant: "north" }, `${URL_OF_JOBS}&tenant=north`],
    [{ ...JOBS, onlyTenant: null }, `${URL_OF_JOBS}&tenant=`],
    [{ ...JOBS, onlyTenant: null, failedOnly: true }, `${URL_OF_JOBS}&tenant=&failed=true`],
    [{ ...JOBS, onlyTenant: "north & south" }, `${URL_OF_JOBS}&tenant=north+%26+south`],
  ])("%o is %s, which opens it again as it is, the tool's arguments", (place, url) => {
    expect(urlOf(place)).toBe(url)
    const route = viewAt(url)
    expect(route.place).toEqual(place)
    expect(route.url).toBe(url)
    expect(route.start).toEqual({ view: COCKPIT_VIEW, args: place })
    expect(route).not.toHaveProperty("screen")
  })

  it("reads a tenant beside a process alone, as the jobs of every process span every tenant", () => {
    for (const query of [
      "tenant=north",
      "tenant=",
      "failed=true&tenant=north",
      "process=&tenant=",
    ]) {
      const route = viewAt(`/app/engines/prod-a/jobs?${query}`)
      expect(route.place, query).not.toHaveProperty("onlyTenant")
      expect(route.url, query).not.toContain("tenant")
    }
    // A place that names one without its process no address carries: the tool refuses it.
    expect(urlOf({ view: "jobs", engine: "prod-a", onlyTenant: "north" })).toBe(
      "/app/cockpit?view=jobs&engine=prod-a&onlyTenant=north",
    )
    // An empty id is no tenant's: the cockpit's query, for the tool to refuse, never the jobs in none.
    expect(urlOf({ ...JOBS, onlyTenant: "" })).toBe(
      "/app/cockpit?view=jobs&engine=prod-a&processDefinitionKey=invoice&onlyTenant=",
    )
  })

  // The cockpit's query the page wrote for the cockpit's drill to them from 0.35.0 to 0.40.0, which
  // the tool refused then: it names them until 0.42.0, one minor version after the release that
  // gave them their address, replaced by that address in its entry (src/router/transition.ts), as
  // the page's start writes a route's address and Back does here.
  it.each([
    ["them", "", { onlyTenant: "north" }, `${URL_OF_JOBS}&tenant=north`],
    [
      "those without retries",
      "&failedOnly=true",
      { onlyTenant: "north", failedOnly: true },
      `${URL_OF_JOBS}&tenant=north&failed=true`,
    ],
  ])("reads the cockpit's query of %s until 0.42.0, at their address", (_, more, narrowed, url) => {
    const old = `/app/cockpit?view=jobs&engine=prod-a&processDefinitionKey=invoice&onlyTenant=north${more}`
    const place = { ...JOBS, ...narrowed }
    expect(viewAt(old)).toMatchObject({ place, url, start: { view: COCKPIT_VIEW, args: place } })
    const { router, back, replace, here } = routerAt("/app/engines/prod-a/jobs")
    back(old, { trail: 2 })
    expect(replace).toHaveBeenLastCalledWith({ trail: 2 }, "", url)
    expect(here()).toBe(url)
    expect(router.state().route).toMatchObject({ place, url })
  })

  it.each([
    ["in a tenant", "north", `${URL_OF_JOBS}&tenant=north`],
    ["in no tenant", null, `${URL_OF_JOBS}&tenant=`],
  ])(
    "keeps the cockpit's drill to them %s at their address, and a reload starts them so",
    (_, onlyTenant, url) => {
      const args = { ...JOBS, onlyTenant }
      const { router, push, here, env } = routerAt("/app/engines/prod-a/processes/invoice")
      router.state().shown.location.report({ args }, "push")
      expect(push).toHaveBeenLastCalledWith(null, "", url)
      expect(router.state().route).toMatchObject({ place: args, url })
      // A reload reads the address and the entry it kept anew.
      const reloaded = routerAt(here(), env.history.state).router.state()
      expect(reloaded.route).toMatchObject({ place: args, url })
      expect(reloaded.shown.start).toEqual({ view: COCKPIT_VIEW, args })
    },
  )
})
