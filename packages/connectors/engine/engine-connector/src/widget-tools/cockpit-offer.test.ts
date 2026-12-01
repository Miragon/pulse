import { describe, expect, it, vi } from "vitest"
import type { Client } from "@miragon/pulse-c7-client"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import type { EngineEntry } from "../engine-provider.js"
import { type ContractRuntime, createEngineRegistry } from "../lib/engine/resolve-engine.js"
import { EVERY_DIALECT, ROUTE_DIALECTS } from "../view-models.dialects.js"
import { cockpitOffer, type RouteMarks } from "./cockpit-offer.js"

/**
 * What `engine_open_cockpit` offers follows the routes' marks (#767, slice C1): the views, the
 * `engine` values, where it opens without `view` and what its description says. Today's table
 * (`ROUTE_DIALECTS`) offers what the tools/list goldens hold on every server; a table whose
 * overview serves Camunda 8, as the first slice that serves a cluster's route plants it, opens a
 * server of clusters alone at the overview by that mark alone.
 */

const C7: EngineEntry = { id: "shop", baseUrl: "http://shop.invalid/engine-rest" }
const C8: EngineEntry = { id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" }

function registryOf(engines: EngineEntry[]) {
  const runtime = vi.fn<ContractRuntime>(() => new FakeEngine(FakeWorld.seed().state))
  return createEngineRegistry(engines, (e) => ({ __engine: e.id }) as unknown as Client, {
    contractRuntime: () => runtime,
  })
}

/** What a server with a route of one engine says, today a server with a Camunda 7 engine. */
const ENGINE_ROUTES_TEXT =
  "Show the user the operations cockpit on one engine; they navigate it without further tool calls. `view` picks where it opens, by default the overview: the health verdict from the open incidents, the top failure clusters and every process. instance-detail needs a running instance; history shows ended ones too; board shows a board across the engines it names, landing the engines and boards to pick from, both without `engine`. You get that view's facts as compact JSON."

/** What a server without one says, today a server of Camunda 8 engines alone. */
const APP_ROUTES_TEXT =
  "Show the user the operations cockpit; they navigate it without further tool calls. `view` picks where it opens: board shows a board across the engines it names, landing (the default) the engines and boards to pick from. You get that view's facts as compact JSON."

const EVERY_VIEW = Object.keys(ROUTE_DIALECTS)

describe("cockpitOffer over today's marks", () => {
  it("offers every view on a Camunda 7 engine, opens at the overview and says so", () => {
    expect(cockpitOffer(registryOf([C7]))).toEqual({
      views: EVERY_VIEW,
      engines: ["shop"],
      defaultView: "overview",
      description: ENGINE_ROUTES_TEXT,
    })
  })

  it("beside a cluster it offers the same, and `engine` names the cluster too", () => {
    expect(cockpitOffer(registryOf([C7, C8]))).toEqual({
      views: EVERY_VIEW,
      engines: ["shop", "c8"],
      defaultView: "overview",
      description: ENGINE_ROUTES_TEXT,
    })
  })

  it("on clusters alone it offers the board and the landing, which it opens, and no `engine`", () => {
    expect(cockpitOffer(registryOf([C8]))).toEqual({
      views: ["board", "landing"],
      engines: null,
      defaultView: "landing",
      description: APP_ROUTES_TEXT,
    })
  })
})

describe("cockpitOffer over a table whose routes come to serve Camunda 8", () => {
  const serving = (...sections: Array<keyof RouteMarks>): RouteMarks => ({
    ...ROUTE_DIALECTS,
    ...Object.fromEntries(sections.map((section) => [section, EVERY_DIALECT])),
  })

  it("the overview serving it: clusters alone open there, `engine` names them, the text names no other view", () => {
    const offer = cockpitOffer(registryOf([C8]), serving("overview"))
    expect(offer).toEqual({
      views: ["overview", "board", "landing"],
      engines: ["c8"],
      defaultView: "overview",
      description:
        "Show the user the operations cockpit on one engine; they navigate it without further tool calls. `view` picks where it opens, by default the overview: the health verdict from the open incidents, the top failure clusters and every process. board shows a board across the engines it names, landing the engines and boards to pick from, both without `engine`. You get that view's facts as compact JSON.",
    })
  })

  it("an instance and its history serving it, not the overview: the landing stays the default, each view says what it needs", () => {
    const offer = cockpitOffer(registryOf([C8]), serving("instance-detail", "history"))
    expect(offer).toEqual({
      views: ["instance-detail", "history", "board", "landing"],
      engines: ["c8"],
      defaultView: "landing",
      description:
        "Show the user the operations cockpit on one engine; they navigate it without further tool calls. `view` picks where it opens: instance-detail needs a running instance; history shows ended ones too; board shows a board across the engines it names, landing (the default) the engines and boards to pick from, both without `engine`. You get that view's facts as compact JSON.",
    })
  })

  // History's "ended ones" are instance-detail's running instances: without it, its note names them.
  it.each([[["history"]], [["overview", "history"]]] as const)(
    "history serving it without instance-detail (%j): its note names the instances itself",
    (sections) => {
      const { description } = cockpitOffer(registryOf([C8]), serving(...sections))
      expect(description).toContain(
        "history shows an instance's activities, ended instances too; board shows",
      )
      expect(description).not.toContain("ended ones")
    },
  )

  it("beside a Camunda 7 engine nothing changes: every view is served already", () => {
    expect(cockpitOffer(registryOf([C7, C8]), serving("overview"))).toEqual(
      cockpitOffer(registryOf([C7, C8])),
    )
  })
})
