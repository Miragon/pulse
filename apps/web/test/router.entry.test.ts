import { describe, expect, it } from "vitest"
import { routerAt } from "./router.test-support.js"

/**
 * What an entry of the browser's history keeps beside its address: a screen's state of its own the
 * address leaves out (#696 F10: the tab the instance screen opened on).
 */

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
