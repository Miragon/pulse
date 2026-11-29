// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, waitFor } from "@testing-library/react"
import { createTestQueryClient } from "@miragon/pulse-widget-shell/widgets"
import { ENGINE_JOBS_DATA } from "../../tool-names.js"
import {
  boot,
  ENGINES,
  fakeAddress,
  FULLSCREEN,
  JOBS_DATA,
  renderCockpitOn,
  rowLabels,
} from "./app.test-support.js"
import { placeKey } from "./place.js"

/**
 * The cockpit a page starts anew at an entry of its history the cockpit left (#696 F141: Back or
 * Forward from a screen of the web app's, a reload of the entry): it takes up the trail the entry
 * kept, the way back to the board first, and shows its view from the view tool's data, reading
 * nothing twice.
 */

let queryClient = createTestQueryClient()
afterEach(() => {
  cleanup()
  queryClient = createTestQueryClient()
})

const JOBS = { view: "jobs", engine: "prod-a" }
const LIST = {
  engines: ENGINES,
  boards: [{ id: "invoices", title: "Invoices", engines: ["prod-a"] }],
}

describe("the cockpit a page starts at an entry it left", { timeout: 15_000 }, () => {
  it("takes up the trail the entry kept, the board first, from the view tool's data", async () => {
    const memo = {
      place: placeKey(JOBS),
      cockpit: {
        scope: { kind: "engine", engineId: "prod-a" },
        stack: [{ section: "jobs" }],
        fromBoard: { section: "board", board: "invoices", label: "Invoices" },
      },
    }
    const address = fakeAddress({ args: JOBS, memo })
    const { reads } = renderCockpitOn(
      queryClient,
      boot("prod-a", ENGINES, { section: "jobs" }, JOBS_DATA),
      LIST,
      FULLSCREEN,
      { startPage: "/app", location: address.location },
    )

    await waitFor(() => expect(rowLabels()).toEqual(["Invoices", "Jobs"]))
    expect(reads(ENGINE_JOBS_DATA)).toEqual([])
    expect(address.reports.at(-1)).toMatchObject({ place: { args: JOBS, memo }, entry: "replace" })
  })
})
