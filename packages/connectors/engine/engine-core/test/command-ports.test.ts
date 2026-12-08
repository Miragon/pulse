import { afterEach, describe, expect, test, vi } from "vitest"
import { RuntimeError, type ProcessCommands } from "../src/index.js"
import {
  ConformanceKit,
  PatchedCommands,
  type CommandConformanceCase,
  type CommandHarness,
} from "../src/testing/index.js"
import {
  CommandHarnesses,
  JOINT_CASES,
  PORT_CASES,
  type CommandPort,
} from "./support/command-harnesses.js"

afterEach(() => {
  vi.useRealTimers()
})

const TOPICS: Readonly<Record<CommandPort, string>> = {
  incidentRetries: "incident retries: ",
  variableChanges: "variable changes: ",
  tokenMoves: "token moves: ",
  bulkCancellations: "bulk cancellations: ",
  instanceMigrations: "instance migrations: ",
}

const LAWS: Readonly<Record<CommandPort, () => readonly CommandConformanceCase<never>[]>> = {
  incidentRetries: () => ConformanceKit.incidentRetryLaws(),
  variableChanges: () => ConformanceKit.variableChangeLaws(),
  tokenMoves: () => ConformanceKit.tokenMoveLaws(),
  bulkCancellations: () => ConformanceKit.bulkCancellationLaws(),
  instanceMigrations: () => ConformanceKit.instanceMigrationLaws(),
}

type Alone = (kit: ConformanceKit, harness: CommandHarness) => void

const ALONE: Readonly<Record<CommandPort, Alone>> = {
  incidentRetries: (kit, { commands, ...harness }) => {
    kit.registerIncidentRetryLaws(() =>
      Promise.resolve({
        ...harness,
        commands: { retryIncident: (incidentId) => commands.retryIncident(incidentId) },
      }),
    )
  },
  variableChanges: (kit, { commands, ...harness }) => {
    kit.registerVariableChangeLaws(() =>
      Promise.resolve({
        ...harness,
        commands: {
          setVariable: (instanceId, change) => commands.setVariable(instanceId, change),
        },
      }),
    )
  },
  tokenMoves: (kit, { commands, ...harness }) => {
    kit.registerTokenMoveLaws(() =>
      Promise.resolve({
        ...harness,
        commands: { moveToken: (instanceId, move) => commands.moveToken(instanceId, move) },
      }),
    )
  },
  bulkCancellations: (kit, { commands, ...harness }) => {
    kit.registerBulkCancellationLaws(() =>
      Promise.resolve({
        ...harness,
        commands: {
          cancelInstances: (instanceIds, options) => commands.cancelInstances(instanceIds, options),
          stopBulkOperation: (bulkOperationId) => commands.stopBulkOperation(bulkOperationId),
        },
      }),
    )
  },
  instanceMigrations: (kit, { commands, ...harness }) => {
    kit.registerInstanceMigrationLaws(() =>
      Promise.resolve({
        ...harness,
        commands: {
          migrateInstances: (plan, instanceIds) => commands.migrateInstances(plan, instanceIds),
        },
      }),
    )
  },
}

const REFUSALS: Readonly<Record<CommandPort, Partial<ProcessCommands>>> = {
  incidentRetries: { retryIncident: () => unsupported() },
  variableChanges: { setVariable: () => unsupported() },
  tokenMoves: { moveToken: () => unsupported() },
  bulkCancellations: {
    cancelInstances: () => unsupported(),
    stopBulkOperation: () => unsupported(),
  },
  instanceMigrations: { migrateInstances: () => unsupported() },
}

const PORTS = Object.keys(PORT_CASES) as CommandPort[]

function unsupported(): Promise<never> {
  return Promise.reject(new RuntimeError("unsupported", "this engine answers no such write"))
}

async function registeredAlone(port: CommandPort): Promise<{ names: string[]; failed: string[] }> {
  const names: string[] = []
  const failed: string[] = []
  const bodies: (() => Promise<void>)[] = []
  ALONE[port](
    new ConformanceKit((name, body) => {
      names.push(name)
      bodies.push(() => body().catch(() => void failed.push(name)))
    }),
    CommandHarnesses.conforming(),
  )
  for (const body of bodies) {
    await body()
  }
  return { names, failed }
}

describe("each write port", () => {
  test.each(PORTS)("%s names its laws by a topic of its own", (port) => {
    const names = LAWS[port]().map((law) => law.name)
    expect(names).toEqual(CommandHarnesses.lawsOf(port))
    expect(names.every((name) => name.startsWith(TOPICS[port]))).toBe(true)
    expect(ConformanceKit.commandLaws().filter((law) => names.includes(law.name))).toHaveLength(
      names.length,
    )
  })

  test("together are the command laws, port by port, then the laws two ports hold together", () => {
    expect(ConformanceKit.commandLaws().map((law) => law.name)).toEqual([
      ...PORTS.flatMap((port) => CommandHarnesses.lawsOf(port)),
      ...JOINT_CASES.flatMap(({ cases }) => Object.values(cases)),
    ])
  })

  test.each(PORTS)(
    "%s registers its laws alone and passes them on commands that answer it alone",
    async (port) => {
      const { names, failed } = await registeredAlone(port)
      expect(names).toEqual(CommandHarnesses.lawsOf(port).map((name) => `conformance: ${name}`))
      expect(failed).toEqual([])
    },
  )

  test.each(PORTS)(
    "%s refused as unsupported fails exactly its own laws and those it holds with another port",
    async (port) => {
      const harness = CommandHarnesses.conforming()
      const refusing = {
        ...harness,
        commands: new PatchedCommands(harness.commands, REFUSALS[port]),
      }
      expect(await CommandHarnesses.failingCases(refusing)).toEqual(
        [...CommandHarnesses.touchedBy(port)].sort(),
      )
    },
  )
})

describe("the whole set of command laws", () => {
  test("registers every port's laws under one prepared harness", async () => {
    const names: string[] = []
    const bodies: (() => Promise<void>)[] = []
    let prepared = 0
    new ConformanceKit((name, body) => {
      names.push(name)
      bodies.push(body)
    }).registerCommandLaws(() => {
      prepared += 1
      return Promise.resolve(CommandHarnesses.conforming())
    })
    for (const body of bodies) {
      await body()
    }
    expect(names).toEqual(ConformanceKit.commandLaws().map((law) => `conformance: ${law.name}`))
    expect(prepared).toBe(1)
  })
})
