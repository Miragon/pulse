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
 * (`ROUTE_DIALECTS`, whose overview and incidents serve Camunda 8 since C2, its process since C4,
 * an instance and its history since C5, its instance list since C3) offers what the tools/list
 * goldens hold on every server, a server of clusters alone opening at the overview by that mark
 * alone; a table planted over the one before C2, whose routes of one engine served Camunda 7 alone,
 * holds the rest of the derivation.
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

/** What a server without one says: a server of Camunda 8 engines alone before C2. */
const APP_ROUTES_TEXT =
  "Show the user the operations cockpit; they navigate it without further tool calls. `view` picks where it opens: board shows a board across the engines it names, landing (the default) the engines and boards to pick from. You get that view's facts as compact JSON."

/** What a server whose routes of one engine serve the overview but neither instance view says. */
const OVERVIEW_TEXT =
  "Show the user the operations cockpit on one engine; they navigate it without further tool calls. `view` picks where it opens, by default the overview: the health verdict from the open incidents, the top failure clusters and every process. board shows a board across the engines it names, landing the engines and boards to pick from, both without `engine`. You get that view's facts as compact JSON."

/**
 * What a server of clusters alone says (#767 C5): its instance view reads an ended instance too, as
 * a cluster keeps it, and its history shows the newest activities.
 */
const CLUSTER_TEXT =
  "Show the user the operations cockpit on one engine; they navigate it without further tool calls. `view` picks where it opens, by default the overview: the health verdict from the open incidents, the top failure clusters and every process. instance-detail shows a running or ended instance; history shows its newest activities; board shows a board across the engines it names, landing the engines and boards to pick from, both without `engine`. You get that view's facts as compact JSON."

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

  it("on clusters alone it offers the overview, the incidents, a cause, the process, its instance list, an instance, an incident at its instance and its history, the board and the landing, opens the overview and takes `engine`", () => {
    expect(cockpitOffer(registryOf([C8]))).toEqual({
      views: [
        "overview",
        "incidents",
        "cluster-detail",
        "process-detail",
        "process-instances",
        "instance-detail",
        "incident-detail",
        "history",
        "board",
        "landing",
      ],
      engines: ["c8"],
      defaultView: "overview",
      description: CLUSTER_TEXT,
    })
  })
})

describe("cockpitOffer over a table whose routes come to serve Camunda 8", () => {
  /** The table before C2: every route of one engine Camunda 7's alone. */
  const BEFORE: RouteMarks = Object.fromEntries(
    Object.entries(ROUTE_DIALECTS).map(([section, dialects]) => [
      section,
      section === "board" || section === "landing" ? dialects : ["c7"],
    ]),
  ) as RouteMarks
  const serving = (...sections: Array<keyof RouteMarks>): RouteMarks => ({
    ...BEFORE,
    ...Object.fromEntries(sections.map((section) => [section, EVERY_DIALECT])),
  })

  it("no route of one engine serving it: clusters alone get the board and the landing, which it opens, and no `engine`", () => {
    expect(cockpitOffer(registryOf([C8]), BEFORE)).toEqual({
      views: ["board", "landing"],
      engines: null,
      defaultView: "landing",
      description: APP_ROUTES_TEXT,
    })
  })

  it("the overview serving it: clusters alone open there, `engine` names them, the text names no other view", () => {
    const offer = cockpitOffer(registryOf([C8]), serving("overview"))
    expect(offer).toEqual({
      views: ["overview", "board", "landing"],
      engines: ["c8"],
      defaultView: "overview",
      description: OVERVIEW_TEXT,
    })
  })

  it("an instance and its history serving it, not the overview: the landing stays the default, each view says what it needs", () => {
    const offer = cockpitOffer(registryOf([C8]), serving("instance-detail", "history"))
    expect(offer).toEqual({
      views: ["instance-detail", "history", "board", "landing"],
      engines: ["c8"],
      defaultView: "landing",
      description:
        "Show the user the operations cockpit on one engine; they navigate it without further tool calls. `view` picks where it opens: instance-detail shows a running or ended instance; history shows its newest activities; board shows a board across the engines it names, landing (the default) the engines and boards to pick from, both without `engine`. You get that view's facts as compact JSON.",
    })
  })

  // History's "ended ones" are instance-detail's running instances: without it, its note names
  // them; a cluster's history, its newest activities, needs neither.
  it.each([[["history"]], [["overview", "history"]]] as const)(
    "history serving it without instance-detail (%j): its note names the instances itself",
    (sections) => {
      const marks = { ...serving(...sections), "instance-detail": [] }
      const { description } = cockpitOffer(registryOf([C7, C8]), marks)
      expect(description).toContain(
        "history shows an instance's activities, ended instances too; board shows",
      )
      expect(description).not.toContain("ended ones")
      const alone = cockpitOffer(registryOf([C8]), serving(...sections)).description
      expect(alone).toContain("history shows its newest activities; board shows")
    },
  )

  it("beside a Camunda 7 engine nothing changes: every view is served already", () => {
    expect(cockpitOffer(registryOf([C7, C8]), serving("overview"))).toEqual(
      cockpitOffer(registryOf([C7, C8])),
    )
  })
})
