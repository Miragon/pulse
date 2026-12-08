import {
  BulkOperationId,
  DefinitionId,
  ElementId,
  IncidentId,
  InstanceId,
  type ProcessCommands,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { EngineLane } from "../../src/core/index.js"
import { AnsweredCommands } from "../../src/host-kit/connections/answered-commands.js"
import { ConnectionBuilder } from "../../src/host-kit/connections/connection-builder.js"
import { WriteAudit } from "../../src/host-kit/connections/write-audit.js"
import type { EngineCommands } from "../../src/ports/index.js"
import { LOCAL_TARGET } from "./support/local-target.js"

const INSTANCE = InstanceId("instance-1")
const BULK = BulkOperationId("bulk-1")
const PLAN = {
  sourceDefinitionId: DefinitionId("order:1"),
  targetDefinitionId: DefinitionId("order:2"),
  mappings: [],
}
const MOVE = {
  fromElementId: ElementId("Activity_Charge"),
  toElementId: ElementId("Activity_Review"),
  reason: "Charged by hand",
}
const WRITES = [
  "cancelInstances",
  "migrateInstances",
  "moveToken",
  "retryIncident",
  "setVariable",
  "stopBulkOperation",
]

function recording(): { commands: ProcessCommands; calls: string[] } {
  const calls: string[] = []
  const called = <Result>(write: string, result: Result): Promise<Result> => {
    calls.push(write)
    return Promise.resolve(result)
  }
  return {
    calls,
    commands: {
      retryIncident: () => called("retryIncident", undefined),
      setVariable: () => called("setVariable", undefined),
      moveToken: () => called("moveToken", undefined),
      cancelInstances: () => called("cancelInstances", BULK),
      migrateInstances: () => called("migrateInstances", BULK),
      stopBulkOperation: () => called("stopBulkOperation", undefined),
    },
  }
}

async function writeThrough(commands: EngineCommands): Promise<void> {
  await commands.retryIncident?.(IncidentId("incident-1"))
  await commands.setVariable?.(INSTANCE, { name: "amount", valueJson: "1" })
  await commands.moveToken?.(INSTANCE, MOVE)
  await commands.cancelInstances?.([INSTANCE])
  await commands.migrateInstances?.(PLAN, [INSTANCE])
  await commands.stopBulkOperation?.(BULK)
}

describe("the commands of the ports an engine answers", () => {
  test("keep those ports alone, each written through the commands given", async () => {
    const { commands, calls } = recording()
    const answered = AnsweredCommands.alike(
      { setVariable: () => Promise.reject(new Error()) },
      commands,
    )

    expect(Object.keys(answered)).toEqual(["setVariable"])
    await writeThrough(answered)
    expect(calls).toEqual(["setVariable"])
  })

  test("keep every port of an engine that answers each, the bulk Stop with the bulk cancel", async () => {
    const { commands, calls } = recording()
    const answered = AnsweredCommands.alike(commands, commands)

    expect(Object.keys(answered).sort()).toEqual(WRITES)
    await writeThrough(answered)
    expect([...calls].sort()).toEqual(WRITES)
  })

  test("refuse a write of a port the engine does not answer as unsupported", async () => {
    const { commands, calls } = recording()
    const joined = new AnsweredCommands({ moveToken: (id, move) => commands.moveToken(id, move) })
    const refused = { failure: "unsupported" }

    await expect(joined.retryIncident(IncidentId("incident-1"))).rejects.toMatchObject(refused)
    await expect(joined.setVariable(INSTANCE, { name: "a", valueJson: "1" })).rejects.toMatchObject(
      refused,
    )
    await expect(joined.cancelInstances([INSTANCE])).rejects.toMatchObject(refused)
    await expect(joined.migrateInstances(PLAN, [INSTANCE])).rejects.toMatchObject(refused)
    await expect(joined.stopBulkOperation(BULK)).rejects.toMatchObject(refused)
    await joined.moveToken(INSTANCE, MOVE)
    expect(calls).toEqual(["moveToken"])
  })
})

describe("a connection to an engine that answers some write ports", () => {
  test("carries those ports alone, audited", async () => {
    const lines: string[] = []
    const builder = new ConnectionBuilder(
      {
        runtime: () => ({}) as ProcessRuntime,
        commands: () => ({ retryIncident: () => Promise.resolve() }),
        canWrite: () => true,
        webUi: () => undefined,
        cli: () => undefined,
      },
      new WriteAudit({ info: (line) => lines.push(line) }),
      { setting: "the writes setting", enableOnRemote: "Allow writes on remote engines" },
    )
    const connection = builder.build(LOCAL_TARGET, { kind: "none" }, "local", {
      writes: "localOnly",
      live: undefined,
      lane: new EngineLane(),
    })

    expect(Object.keys(connection.commands ?? {})).toEqual(["retryIncident"])
    await writeThrough(connection.commands ?? {})
    expect(lines).toEqual([
      "retryIncident engine=local origin=http://localhost:8080 environment=local incident=incident-1 result=done",
    ])
  })
})
