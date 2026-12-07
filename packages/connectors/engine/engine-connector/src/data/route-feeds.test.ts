import { describe, expect, it, vi } from "vitest"
import { DEFAULT_VERDICT_THRESHOLDS } from "@miragon/pulse-c7-core"
import { RuntimeError } from "@miragon/pulse-engine-core"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import {
  type ContractRuntime,
  createEngineRegistry,
  resolveRuntimeEngine,
} from "../lib/engine/resolve-engine.js"
import { providerForEntry } from "../providers/index.js"
import { type ContractFeed, contractFeed } from "./feeds.js"
import {
  clusterDetailFeed,
  healthFeed,
  historyTimelineFeed,
  incidentDetailFeed,
  incidentsFeed,
  instanceDetailFeed,
  jobsFeed,
  overviewFeed,
  processIncidentsFeed,
  processInstancesFeed,
  routeFeed,
} from "./route-feeds.js"

/**
 * The cockpit routes' feeds (#767, slices C1 to C5): each reads the engine its call
 * resolved of any dialect, a Camunda 7 engine through today's builder, whose failure stays as it
 * threw it. The feeds of the routes whose mark serves a Camunda 8 cluster (`CLUSTER_FEEDS`) read it
 * through its runtime, a failure in the contract's words; every other route's refuses such an
 * engine as the call-time net does, before anything is read or its runtime built.
 */

const CTX = { healthThresholds: DEFAULT_VERDICT_THRESHOLDS }

/** A Camunda 7 engine nothing listens on, and a Camunda 8 one whose runtime is a spy. */
function engines() {
  const runtime = vi.fn<ContractRuntime>(() => new FakeEngine(FakeWorld.seed().state))
  const registry = createEngineRegistry(
    [
      { id: "shop", baseUrl: "http://shop.invalid/engine-rest" },
      { id: "c8", baseUrl: "https://c8.example/v2", flavor: "camunda8" },
    ],
    (e) => providerForEntry(e).createClient(e, { type: "none" }),
    { contractRuntime: () => runtime },
  )
  return {
    runtime,
    shop: resolveRuntimeEngine("shop", registry),
    cluster: resolveRuntimeEngine("c8", registry),
  }
}

const ROUTE_FEEDS: ReadonlyArray<ContractFeed> = [
  overviewFeed,
  healthFeed,
  clusterDetailFeed,
  processInstancesFeed,
  instanceDetailFeed,
  historyTimelineFeed,
  jobsFeed,
  incidentsFeed,
  processIncidentsFeed,
  incidentDetailFeed,
]

/** An instance of the kit's world, which an instance's feeds read. */
const INSTANCE = { processInstanceId: "fake-DSP-3001" }

/** The feeds of the routes whose mark serves a cluster (#767), each with the args it reads with. */
const CLUSTER_FEEDS: ReadonlyArray<readonly [ContractFeed, Record<string, unknown>]> = [
  [overviewFeed, {}],
  [healthFeed, {}],
  [incidentsFeed, {}],
  [processIncidentsFeed, { processDefinitionKey: "pulse-order" }],
  [processInstancesFeed, {}],
  [instanceDetailFeed, INSTANCE],
  [historyTimelineFeed, INSTANCE],
  [clusterDetailFeed, { activityId: "Activity_ChargePayment", incidentType: "failedTask" }],
  // Its jobs (#841 J4): every one, and a process's without retries.
  [jobsFeed, {}],
  [jobsFeed, { processDefinitionKey: "pulse-order", failedOnly: true }],
]

/** Whether `feed` is the feed of a route whose mark serves a cluster. */
const servesClusters = (feed: ContractFeed) => CLUSTER_FEEDS.some(([served]) => served === feed)

describe("a cockpit route's feed", () => {
  it.each(
    ROUTE_FEEDS.filter((feed) => !servesClusters(feed)).map((feed) => [feed.name, feed] as const),
  )("%s refuses a Camunda 8 engine as the call-time net does, reading nothing", async (_, feed) => {
    const { runtime, cluster } = engines()
    expect(feed.dialects).toEqual(["c7"])
    const read = feed.read({}, cluster, CTX)
    await expect(read).rejects.toMatchObject({ code: "ENGINE_DIALECT_NOT_SERVED" })
    await expect(read).rejects.toThrow(
      /^Engine "c8" is a Camunda 8 engine, and this tool or view reads the Camunda 7 REST API/,
    )
    expect(runtime).not.toHaveBeenCalled()
  })

  it.each(CLUSTER_FEEDS.map(([feed, args]) => [feed.name, feed, args] as const))(
    "%s reads a Camunda 8 engine through its runtime, its mark every dialect",
    async (_, feed, args) => {
      const { runtime, cluster } = engines()
      expect(feed.dialects).toEqual(["c7", "c8"])
      await expect(feed.read(args, cluster, CTX)).resolves.toMatchObject({ engineId: "c8" })
      expect(runtime).toHaveBeenCalled()
    },
  )

  it("says a cluster's failure in the contract's words: its failure as its code, the hint after", async () => {
    const { cluster } = engines()
    const failure = new RuntimeError("misconfigured", "[404] No such path (engine c8)", {
      hint: "The url must end in /v2.",
    })
    const route = routeFeed({
      name: "x_data",
      title: "X",
      description: "X.",
      dialects: ["c7", "c8"],
      shape: {},
      c7: () => Promise.reject(new Error("never")),
      contract: () => Promise.reject(failure),
    })
    await expect(route.read({}, cluster, CTX)).rejects.toMatchObject({
      code: "misconfigured",
      message: "[404] No such path (engine c8) The url must end in /v2.",
    })
  })

  it("says a Camunda 7 failure as its builder threw it, never in the contract's words", async () => {
    const { shop } = engines()
    const failure = new RuntimeError("engineFailure", "[500] The statistics failed")
    const parts = {
      name: "x_data",
      title: "X",
      description: "X.",
      dialects: ["c7"] as const,
      shape: {},
    }
    const route = routeFeed({ ...parts, c7: () => Promise.reject(failure) })
    await expect(route.read({}, shop, CTX)).rejects.toBe(failure)
    // A contract feed says the same failure as the contract's, its failure as the code.
    const contract = contractFeed({
      ...parts,
      engines: "contract",
      read: () => Promise.reject(failure),
    })
    await expect(contract.read({}, shop, CTX)).rejects.toMatchObject({
      code: "engineFailure",
      message: "[500] The statistics failed",
    })
  })
})
