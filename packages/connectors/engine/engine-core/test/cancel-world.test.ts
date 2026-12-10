import { describe, expect, test } from "vitest"
import {
  RuntimeError,
  type InstanceCancellations,
  type InstanceDetail,
  type InstanceId,
  type ProcessRuntime,
} from "../src/index.js"
import {
  ConformanceKit,
  FakeEngine,
  FakeWorld,
  INSTANCE_CANCELLATION_CASE,
  PatchedRuntime,
  WORLD_CANCEL_INSTANCES,
  WORLD_COMMAND_INSTANCES,
  type CommandHarness,
  type InstanceCancelWorld,
} from "../src/testing/index.js"

type CancelHarness = CommandHarness<InstanceCancellations, InstanceCancelWorld>

function harnessOf(
  sabotage?: (
    fake: FakeEngine,
    world: InstanceCancelWorld,
  ) => InstanceCancellations["cancelInstance"],
): CancelHarness {
  const { state, world } = FakeWorld.seedForCancels()
  const fake = new FakeEngine(state)
  const cancelInstance =
    sabotage?.(fake, world) ?? ((id: InstanceId, reason: string) => fake.cancelInstance(id, reason))
  return { runtime: fake satisfies ProcessRuntime, commands: { cancelInstance }, world }
}

const CALLED = "fake-label-of-CMD-CALLER"

function readsOfACancelEndingTheRootAlone(): CancelHarness {
  const { runtime: fake, commands, world } = harnessOf()
  const before = new Map<InstanceId, InstanceDetail>()
  const cancelInstance = async (id: InstanceId, reason: string) => {
    for (const called of (await fake.getInstanceDetail(id))?.calledInstances ?? []) {
      const detail = await fake.getInstanceDetail(called.id)
      if (detail !== undefined) before.set(called.id, detail)
    }
    await commands.cancelInstance(id, reason)
  }
  const runtime = new PatchedRuntime(fake, {
    getInstanceDetail: (id) =>
      before.has(id) ? Promise.resolve(before.get(id)) : fake.getInstanceDetail(id),
  })
  return { runtime, commands: { cancelInstance }, world }
}

async function failing(harness: CancelHarness): Promise<string[]> {
  const failed: string[] = []
  for (const law of ConformanceKit.instanceCancellationLaws()) {
    await law.run(harness).catch(() => void failed.push(law.name))
  }
  return failed
}

const rejected = (message: string) => Promise.reject(new RuntimeError("rejected", message))

describe("the cancel world", () => {
  test("stands apart from the command world: a root that fails, two callers and an ended one", () => {
    expect(
      WORLD_CANCEL_INSTANCES.map(({ businessKey, deployment }) => [businessKey, deployment]),
    ).toEqual([
      ["CMD-CANCEL", "order@2"],
      ["CMD-CALLER", "dispatch@1"],
      ["CMD-DONE", "order@2"],
      ["CMD-CHAIN", "dispatch@1"],
    ])
    const commandKeys: string[] = WORLD_COMMAND_INSTANCES.map(({ businessKey }) => businessKey)
    expect(
      WORLD_CANCEL_INSTANCES.filter(({ businessKey }) => commandKeys.includes(businessKey)),
    ).toEqual([])
  })

  test("registers the cancel laws by a topic of their own, outside the command laws", () => {
    const names: string[] = []
    new ConformanceKit((name) => void names.push(name)).registerInstanceCancellationLaws(() =>
      Promise.reject(new Error("no law ran")),
    )
    expect(names).toEqual(
      Object.values(INSTANCE_CANCELLATION_CASE).map((name) => `conformance: ${name}`),
    )
    expect(names.every((name) => name.startsWith("conformance: instance cancellations: "))).toBe(
      true,
    )
    const commandLaws: string[] = ConformanceKit.commandLaws().map(({ name }) => name)
    expect(
      Object.values(INSTANCE_CANCELLATION_CASE).filter((name) => commandLaws.includes(name)),
    ).toEqual([])
  })

  test("holds on the fake: every cancel law passes", async () => {
    expect(await failing(harnessOf())).toEqual([])
  })

  test("a cancel that ends the root alone, what it called left running, fails its law alone", async () => {
    expect(await failing(readsOfACancelEndingTheRootAlone())).toEqual([
      INSTANCE_CANCELLATION_CASE.cancelEndsCalled,
    ])
  })
})

describe("a saboteur of the cancel fails exactly its law", () => {
  test.each([
    {
      flaw: "a cancel that ends nothing",
      law: INSTANCE_CANCELLATION_CASE.cancelEnds,
      sabotage:
        (fake: FakeEngine, world: InstanceCancelWorld) => (id: InstanceId, reason: string) =>
          id === world.instanceIds["CMD-CANCEL"]
            ? Promise.resolve()
            : fake.cancelInstance(id, reason),
    },
    {
      flaw: "a cancel that takes a called instance",
      law: INSTANCE_CANCELLATION_CASE.cancelRefusesCalled,
      sabotage: (fake: FakeEngine) => (id: InstanceId, reason: string) =>
        id === CALLED ? Promise.resolve() : fake.cancelInstance(id, reason),
    },
    {
      flaw: "a refusal of a called instance that names no root",
      law: INSTANCE_CANCELLATION_CASE.cancelRefusesCalled,
      sabotage: (fake: FakeEngine) => (id: InstanceId, reason: string) =>
        id === CALLED ? rejected("This instance is no root.") : fake.cancelInstance(id, reason),
    },
    {
      flaw: "a cancel that takes a blank reason",
      law: INSTANCE_CANCELLATION_CASE.cancelRejected,
      sabotage: (fake: FakeEngine) => (id: InstanceId, reason: string) =>
        reason.trim() === "" ? Promise.resolve() : fake.cancelInstance(id, reason),
    },
    {
      flaw: "a cancel of an ended instance that answers as done",
      law: INSTANCE_CANCELLATION_CASE.cancelRejected,
      sabotage:
        (fake: FakeEngine, world: InstanceCancelWorld) => (id: InstanceId, reason: string) =>
          id === world.instanceIds["CMD-DONE"]
            ? Promise.resolve()
            : fake.cancelInstance(id, reason),
    },
    {
      flaw: "a cancel of an unknown instance that fails as unexpected",
      law: INSTANCE_CANCELLATION_CASE.cancelRejected,
      sabotage:
        (fake: FakeEngine, world: InstanceCancelWorld) => (id: InstanceId, reason: string) =>
          id === world.unknown.instanceId
            ? Promise.reject(new RuntimeError("unexpectedResponse", "HTTP 500"))
            : fake.cancelInstance(id, reason),
    },
  ])("$flaw", async ({ law, sabotage }) => {
    expect(await failing(harnessOf(sabotage))).toEqual([law])
  })
})
