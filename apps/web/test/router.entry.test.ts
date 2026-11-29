import { describe, expect, it } from "vitest"
import { routerAt } from "./router.test-support.js"

/**
 * What an entry of the browser's history keeps beside its address: the view's memo of its trail,
 * which a start of the view at an entry it left takes up (#696 F141: Back or Forward from a screen
 * of the page's, a reload), and a screen's state of its own the address leaves out (F10: the tab
 * the instance screen opened on).
 */

const INCIDENTS_URL = "/app/engines/prod-a/incidents"
const INCIDENTS = { view: "incidents", engine: "prod-a" }
/** The cockpit's memo of a trail from a board, as it reports it with the place. */
const MEMO = { place: "incidents", cockpit: { fromBoard: { section: "board", board: "ops" } } }

describe("a start of the view at an entry it left", () => {
  it("takes up the memo the entry kept of its trail, on Back from a screen of the page's", () => {
    const { router, back } = routerAt(INCIDENTS_URL)
    const { location } = router.state().shown
    location.report({ args: INCIDENTS, memo: MEMO }, "replace")
    // A drill to an instance, which the page shows with a screen of its own.
    const instance = { view: "instance-detail", engine: "prod-a", processInstanceId: "pi-1" }
    location.report({ args: instance, memo: { place: "instance" } }, "push")
    expect(router.state().shown.screen).toMatchObject({ kind: "instance", instance: "pi-1" })

    back(INCIDENTS_URL, MEMO)

    const { shown } = router.state()
    expect(shown.screen).toBeUndefined()
    expect(shown.start.args).toEqual(INCIDENTS)
    expect(shown.location.start).toEqual({ args: INCIDENTS, memo: MEMO })
  })

  it("takes it up after a reload of the entry, and starts at the address alone in a new entry", () => {
    expect(routerAt(INCIDENTS_URL, MEMO).router.state().shown.location.start).toEqual({
      args: INCIDENTS,
      memo: MEMO,
    })
    expect(routerAt(INCIDENTS_URL).router.state().shown.location).not.toHaveProperty("start")
  })

  it("hands none to the view a screen of the page's falls back to", () => {
    const at = routerAt("/app/engines/prod-a/instances/pi-1", { "pulse:tab": "incidents" })
    expect(at.router.state().shown.screen).toMatchObject({ kind: "instance" })
    expect(at.router.state().shown.location).not.toHaveProperty("start")
  })
})

describe("a screen's state of its own that its entry keeps", () => {
  it("keeps a value beside what the entry holds, and finds it again on a return to the entry", () => {
    const url = "/app/engines/prod-a/instances/pi-1"
    const { router, replace, here, back } = routerAt(url)
    expect(router.kept("pulse:tab")).toBeUndefined()

    router.keep("pulse:tab", "incidents")
    expect(router.kept("pulse:tab")).toBe("incidents")
    expect(replace).toHaveBeenLastCalledWith({ "pulse:tab": "incidents" }, "", url)
    expect(here()).toBe(url)

    router.navigate("/app/engines/prod-a")
    expect(router.kept("pulse:tab")).toBeUndefined()
    back(url, { place: "instance", "pulse:tab": "waiting" })
    expect(router.kept("pulse:tab")).toBe("waiting")
    router.keep("pulse:tab", "history")
    expect(replace).toHaveBeenLastCalledWith({ place: "instance", "pulse:tab": "history" }, "", url)
    // A tab the reader picks names the entry anew, what it keeps kept.
    router.refine(`${url}?tab=variables`)
    expect(router.kept("pulse:tab")).toBe("history")
  })
})
