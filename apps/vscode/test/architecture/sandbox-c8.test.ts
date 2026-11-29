import { join } from "node:path"
import { describe, expect, test } from "vitest"
import { BoardParser } from "@miragon/pulse-board"
import { type ParsedTargets, TargetsParser } from "@miragon/pulse-runtime-view/host-kit"
import type { WorkspaceFiles } from "@miragon/pulse-runtime-view/ports"
import { CompositionRoot } from "../../src/host/composition-root.js"
import { StackFrames } from "../../src/host/panels/stack-frames.js"
import { APP_ROOT } from "./support/files.js"
import {
  type Clusters,
  filesIn,
  matchesIn,
  moduleOf,
  read,
  SANDBOX,
  script,
} from "./support/sandbox-c8.js"

interface StackTraces {
  readonly cardExpiredTrace: (orderId: string, message: string) => string
  readonly carrierRejectedTrace: (message: string) => string
}

interface Engines {
  readonly SANDBOX_ENGINES: readonly { readonly container: { readonly port: number } }[]
}

interface LocalCluster {
  readonly C8_UP_PORTS: Readonly<Record<string, number>>
}

const SCRIPTS = join(APP_ROOT, "scripts/sandbox-c8")
const LOCAL_CLUSTER = "@miragon/pulse-c8-adapter/local-cluster"
const WORKSPACE = "file:///workspace"
const ELEMENT_ID = /"((?:Activity|Gateway|Event)_\w+)"/g
const JOB_TYPE = /zeebe:taskDefinition type="([^"]+)"/g
const HELPERS_OF_ITS_OWN =
  /support\/containers\.mjs|"\/topology"|fetch\(\s*`|function (?:waitUntil|containerTool)\b/

const sandboxFiles: WorkspaceFiles = {
  find: (glob, limit) =>
    Promise.resolve(
      filesIn(SANDBOX, glob)
        .map((path) => `${WORKSPACE}/${path}`)
        .slice(0, limit),
    ),
  read: (uri) => Promise.resolve(read(SANDBOX, uri.slice(WORKSPACE.length + 1))),
}

function lineAt(uri: string, line: number): string {
  return read(SANDBOX, uri.slice(WORKSPACE.length + 1)).split("\n")[line - 1] ?? ""
}

function modelsIn(files: readonly string[]): string[] {
  return [...new Set(files)].map((file) => read(APP_ROOT, file))
}

function deployedModels({ SANDBOX_CLUSTERS }: Clusters): string[] {
  return modelsIn(
    SANDBOX_CLUSTERS.flatMap(({ deployments }) => deployments.map(([, file]) => file)),
  )
}

function latestModels({ SANDBOX_CLUSTERS }: Clusters): string[] {
  return modelsIn(SANDBOX_CLUSTERS.flatMap(({ deployments }) => [...new Map(deployments).values()]))
}

function undeployedIds(sources: readonly string[], models: string): string[] {
  return matchesIn(sources, ELEMENT_ID).filter((id) => !models.includes(`id="${id}"`))
}

function strayProfiles(
  targets: ParsedTargets["targets"],
  { SANDBOX_CLUSTERS, originOf }: Clusters,
) {
  return SANDBOX_CLUSTERS.filter((cluster) => {
    const target = targets.find((each) => each.name === cluster.name)
    const origin = originOf(cluster)
    return target?.endpoint !== `${origin}/v2` || target.webUiUrl !== `${origin}/operate`
  }).map((cluster) => cluster.name)
}

describe("the Camunda 8 sandbox's profiles", () => {
  const parsed = new TargetsParser(".pulse.json").parse(read(SANDBOX, ".pulse.json"))
  const profiles = parsed.targets.map((target) => target.name)

  test("are three Camunda 8 targets the extension reads without a problem", () => {
    expect(parsed.problems).toEqual([])
    expect(parsed.targets.map((target) => [target.name, target.engine, target.auth.kind])).toEqual([
      ["shop-dev", "c8", "none"],
      ["shop-test", "c8", "basic"],
      ["prod-eu", "c8", "clientCredentials"],
    ])
  })

  test("reach the clusters sandbox:c8:up starts, and prod-eu no cluster at all", async () => {
    const clusters = await script<Clusters>("sandbox-c8/clusters.mjs")
    const prodEu = parsed.targets.find((target) => target.name === "prod-eu")

    expect(clusters.SANDBOX_CLUSTERS.map((cluster) => cluster.name)).toEqual(profiles.slice(0, 2))
    expect(strayProfiles(parsed.targets, clusters)).toEqual([])
    expect(new URL(prodEu?.endpoint ?? "").hostname).toMatch(/\.invalid$/)
  })

  test("listen on ports of their own, so the shop sandbox and c8:up run beside them", async () => {
    const { SANDBOX_CLUSTERS } = await script<Clusters>("sandbox-c8/clusters.mjs")
    const { SANDBOX_ENGINES } = await script<Engines>("sandbox/engines.mjs")
    const { C8_UP_PORTS } = await moduleOf<LocalCluster>(LOCAL_CLUSTER)
    const ports = [
      ...SANDBOX_CLUSTERS.flatMap(({ container }) => Object.values(container.ports)),
      ...SANDBOX_ENGINES.map(({ container }) => container.port),
      ...Object.values(C8_UP_PORTS),
    ].map(Number)

    expect(new Set(ports).size).toBe(ports.length)
  })

  test("are the ones its settings classify and its boards read", () => {
    const settings = JSON.parse(read(SANDBOX, ".vscode/settings.json")) as {
      readonly "pulse.environments": Readonly<Record<string, string>>
    }

    expect(settings["pulse.environments"]).toEqual({ "shop-test": "test", "prod-eu": "production" })
    expect(
      BoardParser.parse(read(SANDBOX, ".pulse/boards/shop-operations.board.json")),
    ).toHaveProperty("board.engines", profiles)
    expect(
      BoardParser.parse(read(SANDBOX, ".pulse/boards/order-fulfillment.board.json")),
    ).toHaveProperty("board.engines", ["shop-dev", "shop-test"])
  })
})

describe("the Camunda 8 sandbox's code", () => {
  test("starts, calls and awaits its clusters through the C8 adapter's helpers, as c8:up", () => {
    const tooling = [
      ...filesIn(SCRIPTS, "*.mjs").map((path) => `scripts/sandbox-c8/${path}`),
      "scripts/support/cluster-client.mjs",
    ]

    expect(tooling.filter((path) => HELPERS_OF_ITS_OWN.test(read(APP_ROOT, path)))).toEqual([])
  })

  test("opens the worker of every job type the seed deploys but the return label's", async () => {
    const clusters = await script<Clusters>("sandbox-c8/clusters.mjs")
    const locator = CompositionRoot.create().localSources(sandboxFiles).code
    const types = [...new Set(matchesIn(deployedModels(clusters), JOB_TYPE))].sort()
    const found = await Promise.all(
      types.map(async (taskType) => {
        const location = await locator.locate({ kind: "workerTask", taskType })
        return [taskType, location === undefined ? undefined : lineAt(location.uri, location.line)]
      }),
    )

    expect(Object.fromEntries(found)).toEqual({
      "book-carrier": '    @JobWorker(type = "book-carrier")',
      "charge-payment": '    @JobWorker(type = "charge-payment")',
      "create-return-label": undefined,
      "reserve-stock": '    @JobWorker(type = "reserve-stock")',
    })
  })

  test("is where its stack traces point, line by line and class by class", async () => {
    const traces = await script<StackTraces>("sandbox-c8/stack-traces.mjs")
    const trace = [
      traces.cardExpiredTrace("ORD-10129", "Card ending 1234 expired on 03/2025"),
      traces.carrierRejectedTrace("Carrier rejected parcel for ORD-10142"),
    ].join("\n")
    const shopFrames = StackFrames.in(trace).filter((frame) => frame.sourceGlob.includes("miragon"))
    const lines = await Promise.all(
      shopFrames.map(async (frame) => {
        const [uri = ""] = await sandboxFiles.find(frame.sourceGlob, 1)
        return lineAt(uri, frame.sourceLine).trim()
      }),
    )
    const locator = CompositionRoot.create().localSources(sandboxFiles).code
    const classes = new Set(
      StackFrames.classesIn(trace)
        .map((mention) => mention.className)
        .filter((className) => className.startsWith("io.miragon.")),
    )
    const declared = await Promise.all(
      [...classes].map((className) => locator.locate({ kind: "class", className })),
    )

    expect(lines).toEqual([
      'throw new PaymentFailedException("Payment for order " + orderId + " failed", expired);',
      "String paymentId = charge(orderId, cardLast4, cardExpiry, BigDecimal.valueOf(amount));",
      'throw new CardExpiredException("Card ending " + cardLast4 + " expired on " + cardExpiry);',
      "return gateway.authorize(cardLast4, cardExpiry, amount);",
      'throw new CarrierRejectedException("Carrier rejected parcel for " + orderId + ": "',
    ])
    expect(classes.size).toBe(6)
    expect(declared.filter((location) => location === undefined)).toEqual([])
  })
})

describe("the Camunda 8 sandbox's models", () => {
  test("hold in each process's latest deployed version every element its scripts name", async () => {
    const clusters = await script<Clusters>("sandbox-c8/clusters.mjs")
    const sources = filesIn(SCRIPTS, "*.mjs").map((path) => read(SCRIPTS, path))

    expect(matchesIn(sources, ELEMENT_ID)).not.toEqual([])
    expect(undeployedIds(sources, latestModels(clusters).join("\n"))).toEqual([])
  })
})

describe("the Camunda 8 sandbox's checks", () => {
  test("bite on an element only the undeployed shipment.bpmn of the project has", async () => {
    const models = latestModels(await script<Clusters>("sandbox-c8/clusters.mjs")).join("\n")

    expect(undeployedIds(['"Activity_PackParcel"', '"Activity_NotifyCustomer"'], models)).toEqual([
      "Activity_NotifyCustomer",
    ])
  })

  test("bite on a profile that misses its cluster's port", async () => {
    const clusters = await script<Clusters>("sandbox-c8/clusters.mjs")
    const planted = read(SANDBOX, ".pulse.json").replace(":18092/v2", ":18094/v2")

    expect(
      strayProfiles(new TargetsParser(".pulse.json").parse(planted).targets, clusters),
    ).toEqual(["shop-dev"])
  })
})
