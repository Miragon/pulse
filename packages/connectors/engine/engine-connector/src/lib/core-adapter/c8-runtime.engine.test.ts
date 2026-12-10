/**
 * The engine contract's conformance kit over the MCP server's own Camunda 8 wire: the runtime the
 * server runs on a Camunda 8 engine (`runtimeOf` on what `resolveRuntimeEngine` resolves: c8-core's
 * `C8Runtime` over `createC8Connection`, its token source and its words), one per read as the
 * server builds one per call (c8-runtime-per-read.test-support.ts), configured as an
 * operator configures it (a `camunda8` profile of ENGINES_JSON through the module's
 * configuration, its secret in the ENGINE_SECRET_* variable `auth.passwordEnv` or
 * `auth.clientSecretEnv` names), against a local cluster in Testcontainers
 * (c8-cluster.test-support.ts: `PULSE_ENGINE_IMAGE` names the `camunda/camunda` image,
 * `PULSE_C8_STORAGE`, `PULSE_C8_SECURITY` and `PULSE_C8_TENANCY` the leg), seeded with the kit's world through
 * c8-core's `C8WorldSeed` and the Zeebe diagrams of c8-core's world/. The read laws hold here as on
 * the C8 adapter's wire, the unreachable cluster at 127.0.0.1:9 included; c8-core's recorded board
 * (`C8_BOARD_ENGINE`), read through the board feed over the seeded world, shows every tile with
 * the numbers the kit's fake world gives and its recording holds; `engine_status` and the web app's
 * verdict feed judge it as c8-core's recorded status engine (`C8_STATUS_ENGINE`) does;
 * `engine_activity_counts` counts what the process screens draw, summed, its elements' jobs
 * without retries as the process's own (#841 J6) and the world's open user tasks at the review
 * (U3, c8-activity-counts.test-support.ts); `engine_process_stats` what they show now and the
 * world's starts and ends in their windows (c8-process-stats.test-support.ts); the cockpit's
 * overview,
 * incidents and process judge and count it as `engine_status`, the screens and
 * `engine_activity_counts` do, its instance list lists it as the model's list does, and its
 * instance and history read an instance as the web app's instance screen does
 * (c8-routes.test-support.ts), and its causes as the overview does, an incident opening at its
 * instance (c8-causes.test-support.ts), and its jobs as the contract counts and lists them (#841
 * J4, c8-jobs.test-support.ts); `engine_inspect_process_instance` an instance as the instance
 * screen holds it (#841 M1, c8-inspect.test-support.ts); `engine_format_incident_issue` drafts an
 * incident as the contract lists it and refuses what a cluster cannot draft (#841 M4,
 * c8-incident-issue.test-support.ts);
 * and no tool of the Camunda 7 REST API reaches the cluster:
 * alone it registers none, beside a Camunda 7 engine the call-time net refuses it as the default,
 * with nothing sent. `engine_get_process_instance_variables` reads an instance's own variables, an
 * ended one's too, and a value past the cluster's preview whole by its name, on a process of its
 * own, deployed after the world's reads (#841 M3, c8-variables.test-support.ts), and
 * `engine_activity_counts` counts the open user tasks of `pulse-refund`'s Camunda user task and
 * job-worker user tasks at their elements, deployed after those (#841 U3,
 * c8-open-tasks.test-support.ts), and `engine_process_stats` and `engine_status` count their sum,
 * the status of the whole cluster the cluster's (U4). The job laws hold
 * on the kit's job world, seeded after the routes
 * (c8-job-world.test-support.ts). With multi-tenancy the kit's tenant laws hold here too, on
 * its tenant world with its instances (c8-tenants.test-support.ts), as the server's lists of a
 * process read
 * the instance and incident filters by tenant (#767, B7). The retry laws hold last (#842 S5),
 * through `engine_retry_incident` on a server with OAuth as the cluster's writer, on the kit's
 * retry world, and a reader's retry is refused `forbidden` (c8-retries.test-support.ts); then the
 * variable laws through `engine_change_variable` alike, on the kit's variable part (#842 S9), and
 * the cancel laws through `engine_cancel_process_instance` on the kit's cancel world (S8).
 *
 * It skips on a Camunda 7 image and fails on an image of neither (engine-image.test-support.ts), so
 * CI's Engines legs, which start Camunda 7 engines, skip it; CI's Camunda 8 legs run it
 * (.github/workflows/engines-camunda8.yml: H2 with Basic for a pull request that concerns
 * Camunda 8, the camunda8 scope of scripts/ci-scopes.mjs, then its tenant laws with Basic and
 * multi-tenancy; Elasticsearch without security and OIDC nightly, the tenant laws with OIDC too),
 * and locally a leg runs one at a time:
 * `PULSE_ENGINE_IMAGE=camunda/camunda:8.10.9 PULSE_C8_SECURITY=oidc pnpm --fail-if-no-match
 * --filter @miragon/pulse-engine-connector test:engines` (Docker).
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest"
import type { z } from "zod"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { BoardData } from "@miragon/pulse-board"
import { BoardFigures } from "@miragon/pulse-board/testing"
import { C8_BOARD_ENGINE, C8_STATUS_ENGINE, C8WorldSeed } from "@miragon/pulse-c8-core/testing"
import { BulkOperationId, DefinitionId, IncidentId, InstanceId } from "@miragon/pulse-engine-core"
import {
  type ConformanceHarness,
  ConformanceKit,
  type SeededWorld,
  WORLD_DEPLOYMENTS,
  WORLD_INSTANCES,
  WORLD_LOCAL_VARIABLE,
} from "@miragon/pulse-engine-core/testing"
import { engineConfigSchema, engineModule } from "../../module.js"
import { createConfiguredEngineRegistry } from "../../plugin.js"
import type {
  EngineScreenData,
  FindScreenData,
  InstanceScreenData,
  ProcessScreenData,
} from "@miragon/pulse-screens"
import { ScreenFigures, WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import type { ScreenFormData } from "../../data/json-forms.js"
import {
  ENGINE_BOARD_DATA,
  ENGINE_GET_SCREEN,
  ENGINE_SCREEN_FIND_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
  ENGINE_SCREEN_PROCESSES_DATA,
  ENGINE_SCREEN_VERDICT_DATA,
  ENGINE_STATUS,
} from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import type { BoardStartData } from "../../view-models.board.js"
import { runtimeOf } from "../engine/engine-runtime.js"
import { resolveRuntimeEngine } from "../engine/resolve-engine.js"
import { clusterCountsPerElement, clusterReadOf } from "./c8-activity-counts.test-support.js"
import { clusterProcessNumbers } from "./c8-process-stats.test-support.js"
import { causesOfCluster } from "./c8-causes.test-support.js"
import { inspectsOfCluster } from "./c8-inspect.test-support.js"
import { jobsOfCluster } from "./c8-jobs.test-support.js"
import {
  incidentsOfCluster,
  instanceOfCluster,
  instancesOfCluster,
  overviewOfCluster,
  processOfCluster,
} from "./c8-routes.test-support.js"
import { fakeWorldBoard } from "./compared-boards.test-support.js"
import {
  C8_MULTI_TENANT,
  C8_SECURITY,
  C8_STORAGE,
  C8_TENANCY,
  type RunningC8Cluster,
  seedEngineOf,
  startC8Cluster,
} from "./c8-cluster.test-support.js"
import { openC8Tenants, seedC8TenantWorld } from "./c8-tenants.test-support.js"
import { seedC8JobWorldAt } from "./c8-job-world.test-support.js"
import { incidentIssueOfCluster } from "./c8-incident-issue.test-support.js"
import { openTasksOfCluster } from "./c8-open-tasks.test-support.js"
import { incidentTypesOfCluster } from "./c8-incident-types.test-support.js"
import { statusFigures } from "./c8-status.test-support.js"
import { variablesOfCluster } from "./c8-variables.test-support.js"
import { runtimePerRead } from "./c8-runtime-per-read.test-support.js"
import { engineImageOf } from "./engine-image.test-support.js"
import { profileOf } from "./c8-profiles.test-support.js"
import {
  readerRefusedOn,
  type CancelHarness,
  cancelHarnessOf,
  retryHarnessOf,
  type RetryHarness,
  variableHarnessOf,
  type VariableHarness,
} from "./c8-retries.test-support.js"
import { SCREEN_LIST_CHECKS } from "./screen-lists.test-support.js"

const ENGINE_IMAGE = engineImageOf(process.env.PULSE_ENGINE_IMAGE)
/** The engine the recorded board names: the profile the read laws and the board read. */
const ENGINE = C8_BOARD_ENGINE.engine
const UNREACHABLE_URL = "http://127.0.0.1:9/v2"

/**
 * The module's configuration over the cluster: the reader's profile under the name the recorded
 * board gives the engine, an unreachable cluster beside it, and the recorded board's file in
 * ENGINE_BOARDS_DIR; `withCamunda7` adds a Camunda 7 engine nothing listens on and makes the
 * cluster the default.
 */
function configurationOf(cluster: RunningC8Cluster, boardsDir: string, withCamunda7 = false) {
  const { profile, secrets } = profileOf(cluster.url, cluster.reader)
  fs.writeFileSync(path.join(boardsDir, "orders.board.json"), C8_BOARD_ENGINE.text)
  return engineModule.configFromEnv({
    ENGINES_JSON: JSON.stringify({
      profiles: {
        [ENGINE]: profile,
        unreachable: { url: UNREACHABLE_URL, flavor: "camunda8" },
        ...(withCamunda7 ? { shop: { url: "http://127.0.0.1:9/engine-rest" } } : {}),
      },
      ...(withCamunda7 ? { defaultProfile: ENGINE } : {}),
    }),
    ENGINE_BOARDS_DIR: boardsDir,
    ...secrets,
  })
}

function branded<Key extends string, Id>(
  ids: Readonly<Record<Key, string>>,
  brand: (id: string) => Id,
): Record<Key, Id> {
  const entries = Object.entries<string>(ids).map(([key, id]) => [key, brand(id)])
  return Object.fromEntries(entries) as Record<Key, Id>
}

/** A world diagram, read from c8-core's world/ in the repository. */
function worldDiagram(process: string): string {
  const file = new URL(`../../../../../c8/c8-core/world/${process}.bpmn`, import.meta.url)
  return fs.readFileSync(file, "utf8")
}

/** The kit's world, seeded by c8-core as the cluster's seeding login, its ids branded. */
async function seedWorld(cluster: RunningC8Cluster): Promise<SeededWorld> {
  const diagrams = Object.fromEntries(
    WORLD_DEPLOYMENTS.map(({ process }) => [process, worldDiagram(process)]),
  )
  const world = await C8WorldSeed.seed(seedEngineOf(cluster.url, cluster.seed), {
    deployments: WORLD_DEPLOYMENTS,
    instances: WORLD_INSTANCES,
    localVariable: WORLD_LOCAL_VARIABLE,
    diagrams,
  })
  return {
    definitionIds: branded(world.definitionIds, DefinitionId),
    instanceIds: branded(world.instanceIds, InstanceId),
    unknown: {
      definitionId: DefinitionId(world.unknown.definitionId),
      instanceId: InstanceId(world.unknown.instanceId),
      incidentId: IncidentId(world.unknown.incidentId),
      bulkOperationId: BulkOperationId(world.unknown.bulkOperationId),
    },
  }
}

/** The module's plugin over the configuration, as the server registers it: its tools by name. */
function serverOf(config: Record<string, unknown>) {
  const recording = recordingModuleServer()
  engineModule.createPlugin(config).register(recording.server)
  return {
    names: () => [...recording.tools.keys()],
    call: (name: string, args: Record<string, unknown>) => {
      const tool = recording.tool(name)
      return tool.call((tool.config.inputSchema as z.ZodObject).parse(args))
    },
  }
}

const textOf = (result: { content: readonly unknown[] }) =>
  result.content.map((part) => (part as { text?: string }).text ?? "").join("")

/** The started cluster, the server over it (alone, and beside a Camunda 7 engine) and the kit's harness. */
interface Suite {
  readonly cluster: RunningC8Cluster
  readonly server: ReturnType<typeof serverOf>
  readonly besideCamunda7: ReturnType<typeof serverOf>
  readonly harness: ConformanceHarness
}

describe.skipIf(ENGINE_IMAGE.dialect !== "c8")(
  `c8-core's runtime over the MCP server's Camunda 8 wire against ${ENGINE_IMAGE.name}, ${C8_STORAGE}, security ${C8_SECURITY}, tenancy ${C8_TENANCY}`,
  () => {
    let boardsDir: string | undefined
    let starting: Promise<RunningC8Cluster> | undefined
    let suite: Suite | undefined

    beforeAll(async () => {
      boardsDir = fs.mkdtempSync(path.join(os.tmpdir(), "pulse-c8-engine-"))
      starting = startC8Cluster(ENGINE_IMAGE.name)
      const cluster = await starting
      if (C8_MULTI_TENANT) await openC8Tenants(cluster)
      const config = configurationOf(cluster, boardsDir)
      const registry = createConfiguredEngineRegistry(engineConfigSchema.parse(config))
      const runtime = (id: string) =>
        runtimePerRead(() => runtimeOf(resolveRuntimeEngine(id, registry)))
      const harness = {
        runtime: runtime(ENGINE),
        unreachableRuntime: runtime("unreachable"),
        world: await seedWorld(cluster),
      }
      suite = {
        cluster,
        server: serverOf(config),
        besideCamunda7: serverOf(configurationOf(cluster, boardsDir, true)),
        harness,
      }
    })

    afterAll(async () => {
      if (boardsDir !== undefined) fs.rmSync(boardsDir, { recursive: true, force: true })
      const started = await starting?.catch(() => undefined)
      await started?.stop()
    })

    const prepared = (): Suite => {
      if (suite === undefined) throw new Error("the cluster did not start")
      return suite
    }

    new ConformanceKit(test).registerRuntimeLaws(() =>
      Promise.resolve().then(() => prepared().harness),
    )

    test("board: the feed's build of c8-core's recorded board reads every tile, with the numbers of the kit's world", async () => {
      const result = await prepared().server.call(ENGINE_BOARD_DATA, { board: "orders" })
      const data = feedPayload<BoardStartData>(result)
      expect(data.engines.map(({ state }) => state)).toEqual(["ready"])
      expect(BoardFigures.of(data)).toEqual(BoardFigures.of(await fakeWorldBoard(C8_BOARD_ENGINE)))
      // The recording still holds what the cluster answers; else record it again from this world.
      expect(BoardFigures.of(data)).toEqual(BoardFigures.of(C8_BOARD_ENGINE.expected as BoardData))
    })

    // The web app reads a Camunda 8 engine whole through these feeds (D10's point 5), the numbers
    // the C8 adapter's screens give over the same world (c8-conformance.engine.test.ts).
    test("screens: the web app's engine, process, instance and search feeds give the kit world's numbers", async () => {
      const { server, harness } = prepared()
      const read = async <Data>(feed: string, args: Record<string, unknown>) =>
        feedPayload<Data>(await server.call(feed, { engine: ENGINE, ...args }))
      const engine = await read<EngineScreenData>(ENGINE_SCREEN_PROCESSES_DATA, {})
      expect(ScreenFigures.engine(engine)).toEqual(ScreenFigures.engine(WORLD_SCREENS.engine))
      const process = await read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, {
        process: "pulse-order",
      })
      expect(ScreenFigures.process(process)).toEqual(ScreenFigures.process(WORLD_SCREENS.process))
      const instance = await read<InstanceScreenData>(ENGINE_SCREEN_INSTANCE_DATA, {
        instance: harness.world.instanceIds["DSP-3001"],
      })
      expect(ScreenFigures.instance(instance)).toEqual(
        ScreenFigures.instance(WORLD_SCREENS.instance),
      )
      // The search: the ended ORD-1003 by its exact business key, nothing by a part of it.
      const found = await read<FindScreenData>(ENGINE_SCREEN_FIND_DATA, { text: "ORD-1003" })
      expect(ScreenFigures.find(found)).toEqual(ScreenFigures.find(WORLD_SCREENS.find))
      const part = await read<FindScreenData>(ENGINE_SCREEN_FIND_DATA, { text: "ORD-100" })
      expect(part.hits).toEqual([])
    })

    // A cluster's status (#767): the model's triage and the web app's verdict over the same scan.
    test("status: engine_status and the verdict feed judge the kit world's cluster as c8-core's recorded status engine does", async () => {
      const { server } = prepared()
      const status = feedPayload(await server.call(ENGINE_STATUS, { engine: ENGINE }))
      const { expected } = C8_STATUS_ENGINE
      expect(statusFigures(status)).toEqual(statusFigures(expected.engineStatus))
      const verdict = feedPayload(await server.call(ENGINE_SCREEN_VERDICT_DATA, { engine: ENGINE }))
      expect(verdict).toEqual(expected.verdict)
    })

    // The model's counts per element on a cluster (#767, B2): the process screen's, summed; its
    // elements' jobs without retries the process's own (#841 J6): the charge's and the render's.
    test("numbers: engine_activity_counts sums each version's process screen badges and counts each element's jobs without retries, null what a cluster does not hold", () => {
      const { server, harness } = prepared()
      return clusterCountsPerElement(clusterReadOf(server.call, ENGINE), harness.runtime)
    })

    // A process's numbers on a cluster (#767, B4): the process screen's now, the windows' counts.
    test("numbers: engine_process_stats counts what the process screen shows and the world's starts and ends, null what a cluster does not hold", () =>
      clusterProcessNumbers(clusterReadOf(prepared().server.call, ENGINE)))

    // The cockpit's overview and incidents on a cluster (#767, C2): engine_status's verdict and
    // the screens' counts.
    test("routes: the cockpit's overview judges and counts the kit world's cluster as engine_status and the engine screen do", () =>
      overviewOfCluster(clusterReadOf(prepared().server.call, ENGINE)))

    // Their causes (#767, C7): the overview's counts, the instance screen's causes, the activity's
    // rows, and an incident by its id opening at its instance.
    test("routes: the cockpit's incidents and causes count the kit world's cluster as the model's incident list and the overview do", async () => {
      await incidentsOfCluster(clusterReadOf(prepared().server.call, ENGINE))
      await causesOfCluster(clusterReadOf(prepared().server.call, ENGINE))
    })

    // The cockpit's process on a cluster (#767, C4): the process screen's, the counts per element.
    test("routes: the cockpit's process counts the kit world's cluster as the process screen and engine_activity_counts do", () =>
      processOfCluster(clusterReadOf(prepared().server.call, ENGINE)))

    // The cockpit's instance list on a cluster (#767, C3): the model's list of the process.
    test("routes: the cockpit's instance list lists and counts the kit world's process as the model's list does", () => {
      const { server, harness } = prepared()
      return instancesOfCluster(clusterReadOf(server.call, ENGINE), harness.world)
    })

    // An instance and its history on a cluster (#767, C5): the web app's instance screen's.
    test("routes: the cockpit's instance and its history read DSP-3001 as the web app's instance screen does", () => {
      const { server, harness } = prepared()
      const instance = harness.world.instanceIds["DSP-3001"]
      return instanceOfCluster(clusterReadOf(server.call, ENGINE), instance)
    })

    // An instance's inspection on a cluster (#841 M1): the instance screen's, in Camunda 7's keys.
    test("model: engine_inspect_process_instance reads DSP-3001 and the instance it called as the instance screen does, DSP-3001 by its business key as by its key, an ended order and the latest dispatch", () => {
      const { server, harness } = prepared()
      return inspectsOfCluster(clusterReadOf(server.call, ENGINE), harness.world)
    })

    // The model's lists on a cluster are screens (#767): engine_get_screen's instances, find and
    // incidents.
    for (const [name, check] of SCREEN_LIST_CHECKS) {
      test(name, () => {
        const { server, harness } = prepared()
        const screen = async (args: Record<string, unknown>) =>
          feedPayload<ScreenFormData>(
            await server.call(ENGINE_GET_SCREEN, { engine: ENGINE, ...args }),
          )
        return check({ screen, world: harness.world })
      })
    }

    // The cockpit's jobs on a cluster (#841 J4), before the job world: the read world's two.
    test("routes: the cockpit's jobs list and count the kit world's jobs as the contract does", () => {
      const { server, harness } = prepared()
      return jobsOfCluster(clusterReadOf(server.call, ENGINE), harness.runtime)
    })

    // An incident's ticket draft on a cluster (#841 M4), before the job world: ORD-1002's.
    test("tools: engine_format_incident_issue drafts ORD-1002's incident as the contract lists it, and refuses what a cluster cannot draft", () => {
      const { server, harness } = prepared()
      return incidentIssueOfCluster(server.call, ENGINE, harness)
    })

    // The incident list's types on a cluster (#841 M5): each its version names reads.
    test("screens: engine_get_screen narrows the incident list by each type the cluster's version names, and refuses one none names", () =>
      incidentTypesOfCluster(prepared().server.call, ENGINE, ENGINE_IMAGE.name))

    // Every view of the cockpit reads a cluster since #841 J4: only a tool refuses it.
    test("no tool of the Camunda 7 REST API reaches the cluster: alone none registers, beside one the default refuses, nothing sent", async () => {
      const { server, besideCamunda7 } = prepared()
      expect(server.names()).not.toContain("engine_list_process_instances")
      expect(besideCamunda7.names()).toContain("engine_list_process_instances")
      const sent = vi.spyOn(globalThis, "fetch")
      try {
        const tool = await besideCamunda7.call("engine_list_process_instances", {})
        expect(textOf(tool)).toMatch(
          new RegExp(`^\\[ENGINE_DIALECT_NOT_SERVED\\] Engine "${ENGINE}" is a Camunda 8 engine`),
        )
        expect(sent).not.toHaveBeenCalled()
      } finally {
        sent.mockRestore()
      }
    })

    // An instance's own variables on a cluster (#841 M3), last before the job laws: the long values
    // start an instance of a process the world's reads above do not know.
    test("model: engine_get_process_instance_variables reads ORD-1002 and the ended ORD-1003 as the world holds them, and a value past the cluster's preview whole by its name", () => {
      const { cluster, server, harness } = prepared()
      const seed = seedEngineOf(cluster.url, cluster.seed)
      return variablesOfCluster(clusterReadOf(server.call, ENGINE), harness.world, seed)
    })

    // A process's open user tasks per element on a cluster (#841 U3), after the world's reads:
    // pulse-refund's job-worker user tasks are jobs the world's job reads would count.
    test("numbers: engine_activity_counts counts a Camunda user task's and each job-worker user task's open task at its element, the oldest where the cluster lists it, engine_process_stats and engine_status their sum", () => {
      const { cluster, server, harness } = prepared()
      const seed = seedEngineOf(cluster.url, cluster.seed)
      return openTasksOfCluster(clusterReadOf(server.call, ENGINE), harness.runtime, seed)
    })

    new ConformanceKit(test).registerJobLaws(async () => {
      const { cluster, harness } = prepared()
      const { runtime, world } = harness
      const jobWorld = await seedC8JobWorldAt(seedEngineOf(cluster.url, cluster.seed))
      return { runtime, world, jobWorld }
    })

    if (C8_MULTI_TENANT) {
      new ConformanceKit(test).registerTenantLaws(async () => {
        const { cluster, harness } = prepared()
        const { runtime, world } = harness
        return { runtime, world, tenantWorld: await seedC8TenantWorld(cluster) }
      })
    }

    // The retry laws last (#842 S5), on the retry world seeded after every other check, through
    // engine_retry_incident as the writer, and a reader's retry refused, the incident kept open.
    let retries: Promise<RetryHarness> | undefined
    const retryWorld = () =>
      (retries ??= retryHarnessOf(prepared().cluster, ENGINE, prepared().harness))
    new ConformanceKit(test).registerIncidentRetryLaws(retryWorld)
    test.skipIf(C8_SECURITY === "none")(
      "tools: engine_retry_incident as a login that only reads is refused forbidden, naming the grant, the incident kept open",
      async () => readerRefusedOn(prepared().cluster, ENGINE, await retryWorld()),
    )

    // The variable laws (#842 S9), on the variable part seeded then, through engine_change_variable.
    let variables: Promise<VariableHarness> | undefined
    new ConformanceKit(test).registerVariableChangeLaws(
      () => (variables ??= variableHarnessOf(prepared().cluster, ENGINE, prepared().harness)),
    )
    // The cancel laws (#842 S8), on the cancel world seeded then, through the admin's cancel.
    let cancels: Promise<CancelHarness> | undefined
    new ConformanceKit(test).registerInstanceCancellationLaws(
      () => (cancels ??= cancelHarnessOf(prepared().cluster, ENGINE, prepared().harness)),
    )
  },
)
