import { vi } from "vitest"
import {
  BULK_CANCELLATION_CASE,
  ConformanceKit,
  FakeEngine,
  FakeWorld,
  INCIDENT_RETRY_CASE,
  INSTANCE_MIGRATION_CASE,
  MIGRATION_STOP_CASE,
  TOKEN_MOVE_CASE,
  VARIABLE_CHANGE_CASE,
  type CommandCaseName,
  type CommandHarness,
} from "../../src/testing/index.js"

const WORKS_OFF_WITHIN_ON_A_MOCKED_CLOCK = {
  withinMs: 2_000,
  wait: (ms: number) => {
    vi.setSystemTime(Date.now() + ms)
    return Promise.resolve()
  },
}

export const PORT_CASES = {
  incidentRetries: INCIDENT_RETRY_CASE,
  variableChanges: VARIABLE_CHANGE_CASE,
  tokenMoves: TOKEN_MOVE_CASE,
  bulkCancellations: BULK_CANCELLATION_CASE,
  instanceMigrations: INSTANCE_MIGRATION_CASE,
} as const

export type CommandPort = keyof typeof PORT_CASES

export const JOINT_CASES: readonly {
  readonly ports: readonly CommandPort[]
  readonly cases: Readonly<Record<string, string>>
}[] = [{ ports: ["bulkCancellations", "instanceMigrations"], cases: MIGRATION_STOP_CASE }]

export class CommandHarnesses {
  static conforming(): CommandHarness {
    const { state, world } = FakeWorld.seedForCommands()
    const engine = new FakeEngine(state)
    return {
      runtime: engine,
      commands: engine,
      world,
      asyncWork: WORKS_OFF_WITHIN_ON_A_MOCKED_CLOCK,
    }
  }

  static async failingCases(harness: CommandHarness): Promise<CommandCaseName[]> {
    const failing: CommandCaseName[] = []
    for (const conformanceCase of ConformanceKit.commandLaws()) {
      await conformanceCase
        .run(harness)
        .catch(() => failing.push(conformanceCase.name as CommandCaseName))
    }
    return failing.sort()
  }

  static lawsOf(port: CommandPort): string[] {
    return Object.values<string>(PORT_CASES[port])
  }

  static touchedBy(port: CommandPort): string[] {
    return [
      ...CommandHarnesses.lawsOf(port),
      ...JOINT_CASES.filter(({ ports }) => ports.includes(port)).flatMap(({ cases }) =>
        Object.values(cases),
      ),
    ]
  }

  static onePort(names: readonly string[]): boolean {
    return (Object.keys(PORT_CASES) as CommandPort[]).some((port) =>
      names.every((name) => CommandHarnesses.touchedBy(port).includes(name)),
    )
  }
}
