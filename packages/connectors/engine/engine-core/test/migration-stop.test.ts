import { afterEach, describe, expect, test, vi } from "vitest"
import { RuntimeError, type BulkOperationId } from "../src/index.js"
import {
  COMMAND_CASE,
  ConformanceKit,
  MIGRATION_STOP_CASE,
  PatchedCommands,
  PatchedRuntime,
  type CommandHarness,
} from "../src/testing/index.js"
import { CommandHarnesses } from "./support/command-harnesses.js"

afterEach(() => {
  vi.useRealTimers()
})

interface Migrations {
  readonly started: Set<BulkOperationId>
  readonly stopped: Set<BulkOperationId>
}

type StopSabotage = (harness: CommandHarness, migrations: Migrations) => CommandHarness

function sabotaged(sabotage: StopSabotage): CommandHarness {
  const harness = CommandHarnesses.conforming()
  const migrations: Migrations = { started: new Set(), stopped: new Set() }
  const recording: CommandHarness = {
    ...harness,
    commands: new PatchedCommands(harness.commands, {
      migrateInstances: async (plan, instanceIds) => {
        const id = await harness.commands.migrateInstances(plan, instanceIds)
        migrations.started.add(id)
        return id
      },
      stopBulkOperation: async (id) => {
        await harness.commands.stopBulkOperation(id)
        if (migrations.started.has(id)) migrations.stopped.add(id)
      },
    }),
  }
  return sabotage(recording, migrations)
}

const STOP_SABOTAGES: readonly (readonly [string, StopSabotage, string])[] = [
  [
    "the Stop refuses a migration operation, as if it stopped cancellations alone",
    (harness, { started }) => ({
      ...harness,
      commands: new PatchedCommands(harness.commands, {
        stopBulkOperation: (id) =>
          started.has(id)
            ? Promise.reject(new RuntimeError("rejected", `${id} is no cancellation`))
            : harness.commands.stopBulkOperation(id),
      }),
    }),
    "is no cancellation",
  ],
  [
    "the Stop is acknowledged but ignored for a migration operation",
    (harness, { started }) => ({
      ...harness,
      commands: new PatchedCommands(harness.commands, {
        stopBulkOperation: (id) =>
          started.has(id) ? Promise.resolve() : harness.commands.stopBulkOperation(id),
      }),
    }),
    "the operation runs on after Stop",
  ],
  [
    "a stopped migration operation is forgotten",
    (harness, { stopped }) => ({
      ...harness,
      runtime: new PatchedRuntime(harness.runtime, {
        getBulkOperation: (id) =>
          stopped.has(id) ? Promise.resolve(undefined) : harness.runtime.getBulkOperation(id),
      }),
    }),
    "is unknown after Stop",
  ],
]

describe("the migration stop laws", () => {
  test("name a topic of their own and belong to the migration and the bulk port together", () => {
    const names = ConformanceKit.migrationStopLaws().map((law) => law.name)
    expect(names).toEqual(Object.values(MIGRATION_STOP_CASE))
    expect(names.every((name) => name.startsWith("migration stops: "))).toBe(true)
    expect(CommandHarnesses.touchedBy("instanceMigrations")).toEqual(expect.arrayContaining(names))
    expect(CommandHarnesses.touchedBy("bulkCancellations")).toEqual(expect.arrayContaining(names))
  })

  test("register alone and pass on commands that answer the two ports alone", async () => {
    const { commands, ...harness } = CommandHarnesses.conforming()
    const names: string[] = []
    const bodies: (() => Promise<void>)[] = []
    new ConformanceKit((name, body) => {
      names.push(name)
      bodies.push(body)
    }).registerMigrationStopLaws(() =>
      Promise.resolve({
        ...harness,
        commands: {
          migrateInstances: (plan, instanceIds) => commands.migrateInstances(plan, instanceIds),
          cancelInstances: (instanceIds, options) => commands.cancelInstances(instanceIds, options),
          stopBulkOperation: (id) => commands.stopBulkOperation(id),
        },
      }),
    )
    for (const body of bodies) {
      await body()
    }
    expect(names).toEqual([`conformance: ${MIGRATION_STOP_CASE.migrationStopHalts}`])
  })

  test.each(STOP_SABOTAGES)(
    "catch an engine where %s, and no other law",
    async (_flaw, sabotage, why) => {
      const failing = await CommandHarnesses.failingCases(sabotaged(sabotage))
      expect(failing).toEqual([COMMAND_CASE.migrationStopHalts])
      expect(CommandHarnesses.onePort(failing)).toBe(true)
      const [law] = ConformanceKit.migrationStopLaws()
      await expect(law!.run(sabotaged(sabotage))).rejects.toThrow(why)
    },
  )
})
