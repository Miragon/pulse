import type { BoardData } from "@miragon/pulse-board"
import { BoardFigures } from "@miragon/pulse-board/testing"
import { C8_BOARD_ENGINE, C8_SCREEN_ENGINE } from "@miragon/pulse-c8-core/testing"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  type WaitState,
} from "@miragon/pulse-engine-core"
import {
  ConformanceKit,
  FakeEngine,
  FakeWorld,
  type ConformanceHarness,
} from "@miragon/pulse-engine-core/testing"
import type {
  EngineScreenData,
  FindScreenData,
  InstanceListData,
  InstanceScreenData,
  ProcessScreenData,
} from "@miragon/pulse-screens"
import {
  EngineScreen,
  Finder,
  InstanceList,
  InstanceScreen,
  ProcessScreen,
  ScreenJson,
} from "@miragon/pulse-screens/builder"
import { ScreenFigures, WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { C8Adapter } from "../src/index.js"
import { RecordedBoard } from "./support/recorded-board.js"
import {
  CAMUNDA_IMAGE,
  MULTI_TENANT,
  RUNS_ON_CAMUNDA_8,
  SECURITY,
  STORAGE,
  TENANCY,
  startCluster,
  type RunningCluster,
} from "./support/engine-container.js"
import {
  registerReaderRetry,
  retryHarnessOf,
  type RetryHarness,
} from "./support/incident-retries.js"
import {
  type CancelHarness,
  cancelHarnessOf,
  registerReaderCancel,
} from "./support/instance-cancellations.js"
import { registerJobSearch } from "./support/job-search.js"
import { registerJobWorkerTasks } from "./support/job-worker-tasks.js"
import { registerPersonChecks } from "./support/person-checks.js"
import { registerScopeWalk } from "./support/scope-walk.js"
import { registerSecurityChecks } from "./support/security-checks.js"
import { registerTaskSearch } from "./support/task-search.js"
import {
  registerReaderVariableChange,
  variableHarnessOf,
  type VariableHarness,
} from "./support/variable-changes.js"
import { registerVariablePreview } from "./support/variable-preview.js"
import { registerVersionNames } from "./support/version-names.js"
import {
  ClusterCalls,
  DEFAULT_TENANT,
  deployModel,
  openTenants,
  seedJobWorld,
  seedTenantWorld,
  seedWorld,
  until,
} from "./support/seed-world.js"

const UNREACHABLE_URL = "http://127.0.0.1:9/v2"
const WAITING_ORDER = "ORD-77"
const VARIABLES_ONE_PAST_THE_READ = 1001
const VARIABLES_READ = 1000

function namedWaits(seen: readonly WaitState[]): readonly WaitState[] | undefined {
  const named =
    seen.every((wait) => wait.kind !== "other") &&
    seen.some((wait) => wait.kind === "message" && wait.messageName !== undefined)
  return seen.length === 3 && named ? seen : undefined
}

describe.skipIf(!RUNS_ON_CAMUNDA_8)(
  `the C8 adapter against ${CAMUNDA_IMAGE}, ${STORAGE}, security ${SECURITY}, tenancy ${TENANCY}`,
  () => {
    const adapter = new C8Adapter()
    let starting: Promise<RunningCluster> | undefined
    let cluster: RunningCluster | undefined
    let harness: ConformanceHarness | undefined

    beforeAll(async () => {
      starting = startCluster()
      cluster = await starting
      if (MULTI_TENANT) {
        await openTenants(cluster)
      }
      harness = {
        runtime: adapter.runtime({ endpoint: cluster.url, credentials: cluster.reader }),
        unreachableRuntime: adapter.runtime({
          endpoint: UNREACHABLE_URL,
          credentials: { kind: "none" },
        }),
        world: await seedWorld(cluster.url, cluster.seed),
      }
    })

    afterAll(async () => {
      const started = await starting?.catch(() => undefined)
      await started?.stop()
    })

    new ConformanceKit(test).registerRuntimeLaws(() => {
      if (harness === undefined) {
        return Promise.reject(new Error("the cluster did not start"))
      }
      return Promise.resolve(harness)
    })

    test("board: c8-core's recorded board over the seeded world has the numbers of the kit's world", async () => {
      const { runtime } = harness ?? expect.fail("the cluster did not start")
      const board = await RecordedBoard.build(runtime)
      const fake = await RecordedBoard.build(new FakeEngine(FakeWorld.seed().state))

      expect(board.engines.map(({ state }) => state)).toEqual(["ready"])
      expect(BoardFigures.of(board)).toEqual(BoardFigures.of(fake))
      expect(BoardFigures.of(board)).toEqual(BoardFigures.of(C8_BOARD_ENGINE.expected as BoardData))
    })

    test("screens: the engine screen over the seeded world has the numbers of the kit's world", async () => {
      const { runtime } = harness ?? expect.fail("the cluster did not start")
      const model = await EngineScreen.read(C8_SCREEN_ENGINE.engine, runtime, () => new Date())
      const figures = ScreenFigures.engine(ScreenJson.engine(model))

      expect(figures).toEqual(ScreenFigures.engine(WORLD_SCREENS.engine))
      expect(figures).toEqual(
        ScreenFigures.engine(C8_SCREEN_ENGINE.expected.engine as EngineScreenData),
      )
    })

    test("screens: the instance screens of DSP-3001 and its called instance have the kit's numbers", async () => {
      const { runtime, world } = harness ?? expect.fail("the cluster did not start")
      const read = async (id: string): Promise<InstanceScreenData> => {
        const model = await InstanceScreen.read(
          C8_SCREEN_ENGINE.engine,
          InstanceId(id),
          runtime,
          () => new Date(),
        )
        return model === undefined ? expect.fail(`no instance ${id}`) : ScreenJson.instance(model)
      }
      const instance = await read(world.instanceIds["DSP-3001"])
      const [called] = instance.calls.flatMap((link) =>
        link.kind === "instances" ? link.instances : [],
      )
      const screens = { instance, calledInstance: await read(called?.id ?? "none") }

      for (const name of ["instance", "calledInstance"] as const) {
        const figures = ScreenFigures.instance(screens[name])
        const recorded = C8_SCREEN_ENGINE.expected[name] as InstanceScreenData
        expect(figures).toEqual(ScreenFigures.instance(WORLD_SCREENS[name]))
        expect(figures).toEqual(ScreenFigures.instance(recorded))
      }
    })

    test("screens: the process screens and the instance list over the seeded world have the kit's numbers", async () => {
      const { runtime } = harness ?? expect.fail("the cluster did not start")
      const read = async (bpmnProcessId: string, version?: number): Promise<ProcessScreenData> => {
        const latest = await ProcessScreen.read(
          C8_SCREEN_ENGINE.engine,
          { bpmnProcessId: BpmnProcessId(bpmnProcessId), tenantId: null },
          runtime,
          () => new Date(),
        )
        const definitionId = latest?.versions.find(
          ({ definition }) => definition.version === version,
        )?.definition.id
        const model =
          definitionId === undefined
            ? latest
            : await ProcessScreen.read(
                C8_SCREEN_ENGINE.engine,
                { bpmnProcessId: BpmnProcessId(bpmnProcessId), tenantId: null, definitionId },
                runtime,
                () => new Date(),
              )
        if (model === undefined) {
          throw new Error(`the engine holds no version of ${bpmnProcessId}`)
        }
        return ScreenJson.process(model)
      }
      const processes = {
        process: await read("pulse-order"),
        olderVersion: await read("pulse-order", 1),
        callingProcess: await read("pulse-dispatch"),
      }
      const definitionId = processes.olderVersion.selected?.id
      if (definitionId === undefined) {
        throw new Error("the engine holds no version 1 of pulse-order")
      }
      const list = ScreenJson.instanceList(
        await InstanceList.read(
          C8_SCREEN_ENGINE.engine,
          { definitionId: DefinitionId(definitionId), filter: { scope: "all" } },
          runtime,
          () => new Date(),
        ),
      )

      for (const name of ["process", "olderVersion", "callingProcess"] as const) {
        const figures = ScreenFigures.process(processes[name])
        expect(figures).toEqual(ScreenFigures.process(WORLD_SCREENS[name]))
        expect(figures).toEqual(
          ScreenFigures.process(C8_SCREEN_ENGINE.expected[name] as ProcessScreenData),
        )
      }
      const figures = ScreenFigures.instanceList(list)
      expect(figures).toEqual(ScreenFigures.instanceList(WORLD_SCREENS.instanceList))
      expect(figures).toEqual(
        ScreenFigures.instanceList(C8_SCREEN_ENGINE.expected.instanceList as InstanceListData),
      )
    })

    test("screens: the finder finds ORD-1003 and the instance DSP-3001 called, with its caller's business id", async () => {
      const { runtime, world } = harness ?? expect.fail("the cluster did not start")
      const find = async (text: string): Promise<FindScreenData> =>
        ScreenJson.find(await Finder.read(C8_SCREEN_ENGINE.engine, text, runtime, () => new Date()))
      const dispatch = await InstanceScreen.read(
        C8_SCREEN_ENGINE.engine,
        InstanceId(world.instanceIds["DSP-3001"]),
        runtime,
        () => new Date(),
      )
      const [called] = (dispatch === undefined ? [] : ScreenJson.instance(dispatch).calls).flatMap(
        (link) => (link.kind === "instances" ? link.instances : []),
      )
      const byKey = ScreenFigures.find(await find("ORD-1003"))
      const byId = ScreenFigures.find(await find(called?.id ?? "none"))
      const worldById = ScreenFigures.find(WORLD_SCREENS.findById)

      expect(byKey).toEqual(ScreenFigures.find(WORLD_SCREENS.find))
      expect(byKey).toEqual(ScreenFigures.find(C8_SCREEN_ENGINE.expected.find as FindScreenData))
      expect(byId).toEqual({
        ...worldById,
        hits: worldById.hits.map(([, ...rest]) => ["DSP-3001", ...rest]),
      })
      expect(byId).toEqual(ScreenFigures.find(C8_SCREEN_ENGINE.expected.findById as FindScreenData))
    })

    test("screens: the finder lists DSP-3001 by its business id first, the instance it called below, marked", async () => {
      const { runtime, world } = harness ?? expect.fail("the cluster did not start")

      const found = ScreenJson.find(
        await Finder.read(C8_SCREEN_ENGINE.engine, "DSP-3001", runtime, () => new Date()),
      )

      expect(
        found.hits.map(({ definition, called }) => [definition.bpmnProcessId, called]),
      ).toEqual([
        ["pulse-dispatch", undefined],
        ["pulse-label", true],
      ])
      expect(found.hits[0]?.id).toBe(world.instanceIds["DSP-3001"])
      expect(found).not.toHaveProperty("searchedRuntime")
    })

    test("names the event and the message an instance waits for", async () => {
      const { url, seed, reader } = cluster ?? expect.fail("the cluster did not start")
      const calls = new ClusterCalls(url, seed)
      const definition = await deployModel(calls, "waits")
      const { processInstanceKey } = await calls.post<{ readonly processInstanceKey: string }>(
        "/process-instances",
        {
          processDefinitionKey: definition,
          tenantId: DEFAULT_TENANT,
          variables: { orderId: WAITING_ORDER },
        },
      )
      const runtime = adapter.runtime({ endpoint: url, credentials: reader })

      const waits = await until("three named wait states", async () => {
        const detail = await runtime.getInstanceDetail(InstanceId(processInstanceKey))
        return namedWaits(detail?.waitStates ?? [])
      })

      const byElement = new Map(waits.map((wait) => [wait.elementId, wait]))
      expect(byElement.get(ElementId("Event_Message"))).toMatchObject({
        kind: "message",
        messageName: "Payment received",
        correlationKey: WAITING_ORDER,
      })
      expect(byElement.get(ElementId("Event_Timer"))?.kind).toBe("timer")
      expect(byElement.get(ElementId("Event_Signal"))?.kind).toBe("signal")
    })

    test("an instance past its 1,000 variables says its variables alone cut, its screen counts that tab alone as a bound", async () => {
      const { url, seed, reader } = cluster ?? expect.fail("the cluster did not start")
      const calls = new ClusterCalls(url, seed)
      const definition = await deployModel(calls, "waits")
      const lines = Array.from(
        { length: VARIABLES_ONE_PAST_THE_READ - 1 },
        (_, index): [string, number] => [`line${String(index)}`, index],
      )
      const { processInstanceKey } = await calls.post<{ readonly processInstanceKey: string }>(
        "/process-instances",
        {
          processDefinitionKey: definition,
          tenantId: DEFAULT_TENANT,
          variables: { orderId: "ORD-1000-LINES", ...Object.fromEntries(lines) },
        },
      )
      const runtime = adapter.runtime({ endpoint: url, credentials: reader })
      const id = InstanceId(processInstanceKey)

      const detail = await until("the 1,000 variables read and three wait states", async () => {
        const read = await runtime.getInstanceDetail(id)
        const settled = read?.variables.length === VARIABLES_READ && read.waitStates.length === 3
        return settled ? read : undefined
      })
      const model = await InstanceScreen.read(
        C8_SCREEN_ENGINE.engine,
        id,
        runtime,
        () => new Date(),
      )
      const screen =
        model === undefined ? expect.fail(`no instance ${id}`) : ScreenJson.instance(model)

      expect(detail.truncated).toStrictEqual({
        path: false,
        incidents: false,
        waitStates: false,
        variables: true,
      })
      expect(screen.cut).toStrictEqual(["variables"])
      expect(screen.headline?.code).not.toBe("incidentsAtLeast")
    })

    registerSecurityChecks(() => cluster ?? expect.fail("the cluster did not start"))

    registerVariablePreview(() => cluster ?? expect.fail("the cluster did not start"))

    registerScopeWalk(() => cluster ?? expect.fail("the cluster did not start"))

    registerVersionNames(() => cluster ?? expect.fail("the cluster did not start"))

    registerJobSearch(() => cluster ?? expect.fail("the cluster did not start"))

    new ConformanceKit(test).registerJobLaws(async () => {
      const { runtime, world } = harness ?? expect.fail("the cluster did not start")
      const { url, seed } = cluster ?? expect.fail("the cluster did not start")
      return { runtime, world, jobWorld: await seedJobWorld(url, seed) }
    })

    registerTaskSearch(() => cluster ?? expect.fail("the cluster did not start"))

    registerJobWorkerTasks(() => cluster ?? expect.fail("the cluster did not start"))

    if (MULTI_TENANT) {
      new ConformanceKit(test).registerTenantLaws(async () => {
        const { runtime, world } = harness ?? expect.fail("the cluster did not start")
        const { url, seed } = cluster ?? expect.fail("the cluster did not start")
        return { runtime, world, tenantWorld: await seedTenantWorld(url, seed) }
      })
    }

    let retries: Promise<RetryHarness> | undefined
    const retryWorld = (): Promise<RetryHarness> => {
      const started = cluster ?? expect.fail("the cluster did not start")
      const { runtime, world } = harness ?? expect.fail("the cluster did not start")
      retries ??= retryHarnessOf(adapter, { cluster: started, runtime, world })
      return retries
    }
    new ConformanceKit(test).registerIncidentRetryLaws(retryWorld)

    registerReaderRetry(
      adapter,
      () => cluster ?? expect.fail("the cluster did not start"),
      retryWorld,
    )

    let variables: Promise<VariableHarness> | undefined
    const variableWorld = (): Promise<VariableHarness> => {
      const started = cluster ?? expect.fail("the cluster did not start")
      const { runtime, world } = harness ?? expect.fail("the cluster did not start")
      variables ??= variableHarnessOf(adapter, { cluster: started, runtime, world })
      return variables
    }
    new ConformanceKit(test).registerVariableChangeLaws(variableWorld)

    registerReaderVariableChange(
      adapter,
      () => cluster ?? expect.fail("the cluster did not start"),
      variableWorld,
    )

    let cancels: Promise<CancelHarness> | undefined
    const cancelWorld = (): Promise<CancelHarness> => {
      const started = cluster ?? expect.fail("the cluster did not start")
      const { runtime, world } = harness ?? expect.fail("the cluster did not start")
      cancels ??= cancelHarnessOf(adapter, { cluster: started, runtime, world })
      return cancels
    }
    new ConformanceKit(test).registerInstanceCancellationLaws(cancelWorld)

    registerReaderCancel(
      adapter,
      () => cluster ?? expect.fail("the cluster did not start"),
      cancelWorld,
    )

    registerPersonChecks(
      adapter,
      () => cluster ?? expect.fail("the cluster did not start"),
      () => harness ?? expect.fail("the cluster did not start"),
    )
  },
)
