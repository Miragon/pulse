import { FailingRuntime, type ProcessRuntime } from "../../src/index.js"
import {
  ConformanceKit,
  FakeEngine,
  FakeWorld,
  PatchedRuntime,
  type SeededJobWorld,
  type SeededWorld,
} from "../../src/testing/index.js"

export interface SabotagedWorlds {
  readonly world: SeededWorld
  readonly jobWorld: SeededJobWorld
}

export type WorldSabotage = (
  runtime: ProcessRuntime,
  worlds: SabotagedWorlds,
) => Partial<ProcessRuntime>

interface Law<Harness> {
  readonly name: string
  run(harness: Harness): Promise<void>
}

type FakeState = ReturnType<typeof FakeWorld.seed>["state"]

export class LawHarnesses {
  static async failingLaws(sabotage?: WorldSabotage): Promise<string[]> {
    const { jobWorld } = FakeWorld.seedWithJobs()
    const runtimeOf = (state: FakeState, world: SeededWorld): ProcessRuntime => {
      const runtime = new FakeEngine(state)
      return sabotage === undefined
        ? runtime
        : new PatchedRuntime(runtime, sabotage(runtime, { world, jobWorld }))
    }
    const read = FakeWorld.seed()
    const tenants = FakeWorld.seedWithTenants()
    const jobs = FakeWorld.seedWithJobs()
    const unreachableRuntime = FailingRuntime.unreachable("http://unreachable.invalid")
    const failing = [
      ...(await LawHarnesses.failing(ConformanceKit.runtimeLaws(), {
        runtime: runtimeOf(read.state, read.world),
        unreachableRuntime,
        world: read.world,
      })),
      ...(await LawHarnesses.failing(ConformanceKit.tenantLaws(), {
        runtime: runtimeOf(tenants.state, tenants.world),
        world: tenants.world,
        tenantWorld: tenants.tenantWorld,
      })),
      ...(await LawHarnesses.failing(ConformanceKit.jobLaws(), {
        runtime: runtimeOf(jobs.state, jobs.world),
        world: jobs.world,
        jobWorld: jobs.jobWorld,
      })),
    ]
    return failing.sort()
  }

  private static async failing<Harness>(
    laws: readonly Law<Harness>[],
    harness: Harness,
  ): Promise<string[]> {
    const failing: string[] = []
    for (const law of laws) {
      await law.run(harness).catch(() => failing.push(law.name))
    }
    return failing
  }
}
