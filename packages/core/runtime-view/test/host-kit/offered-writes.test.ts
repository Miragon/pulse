import { BulkOperationId, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { EngineLane } from "../../src/core/index.js"
import { ConnectionBuilder } from "../../src/host-kit/connections/connection-builder.js"
import { EngineRoot } from "../../src/host-kit/connections/engine-root.js"
import { WriteAudit } from "../../src/host-kit/connections/write-audit.js"
import { WritePolicy } from "../../src/host-kit/connections/write-policy.js"
import type { EngineAdapter, EngineCommands } from "../../src/ports/index.js"
import { LOCAL_TARGET } from "./support/local-target.js"

const WORDING = { setting: "the writes setting", enableOnRemote: "Allow writes on remote engines" }
const TURN_OFF = "on local. Turn this off with the writes setting."
const READS_ONLY = "Read-only. Pulse reads this engine and changes no data on it."

const RETRIES = { retryIncident: () => Promise.resolve() }
const CHANGES = { setVariable: () => Promise.resolve() }
const MOVES = { moveToken: () => Promise.resolve() }
const CANCELS = {
  cancelInstances: () => Promise.resolve(BulkOperationId("bulk-1")),
  stopBulkOperation: () => Promise.resolve(),
}
const MIGRATIONS = { migrateInstances: () => Promise.resolve(BulkOperationId("bulk-2")) }

function connectionAnswering(commands: EngineCommands) {
  return new ConnectionBuilder(
    {
      runtime: () => ({}) as ProcessRuntime,
      commands: () => commands,
      canWrite: () => true,
      webUi: () => undefined,
      cli: () => undefined,
    },
    new WriteAudit({ info: () => undefined }),
    WORDING,
  ).build(LOCAL_TARGET, { kind: "none" }, "local", {
    writes: "localOnly",
    live: undefined,
    lane: new EngineLane(),
  })
}

function adapterAnswering(
  commands: EngineCommands,
): EngineAdapter & { readonly localEndpoint: string } {
  return {
    bpmn: {} as EngineAdapter["bpmn"],
    localEndpoint: LOCAL_TARGET.endpoint,
    runtime: () => ({}) as ProcessRuntime,
    commands: () => commands,
    webUi: () => undefined,
    cli: () => undefined,
  }
}

describe("an engine whose adapter answers no write port", () => {
  test("is read-only: its root says it writes nothing and hands out no commands", () => {
    const root = EngineRoot.of(
      { c7: adapterAnswering({}), c8: adapterAnswering(MIGRATIONS) },
      { local: "c7" },
    )

    expect(root.canWrite(LOCAL_TARGET)).toBe(false)
    expect(root.commands(LOCAL_TARGET, { kind: "none" })).toBeUndefined()
    expect(root.canWrite({ ...LOCAL_TARGET, engine: "c8" })).toBe(false)
  })

  test("gets a read-only connection without commands, which says so", () => {
    for (const commands of [{}, MIGRATIONS]) {
      const connection = connectionAnswering(commands)

      expect(connection.commands).toBeUndefined()
      expect(connection.badge.access).toEqual({ writable: false, note: READS_ONLY })
    }
  })
})

describe("the note of an engine that takes writes", () => {
  test.each([
    [
      "every port",
      { ...RETRIES, ...CHANGES, ...MOVES, ...CANCELS, ...MIGRATIONS },
      "retry incidents, change variables, move tokens, cancel and migrate instances",
    ],
    [
      "every port but the migration",
      { ...RETRIES, ...CHANGES, ...MOVES, ...CANCELS },
      "retry incidents, change variables, move tokens and cancel instances",
    ],
    ["the retry alone", RETRIES, "retry incidents"],
    [
      "the retry and the variable change",
      { ...RETRIES, ...CHANGES },
      "retry incidents and change variables",
    ],
    [
      "the move and the migration without the bulk port",
      { ...MOVES, ...MIGRATIONS },
      "move tokens",
    ],
    [
      "the bulk port and the migration",
      { ...CANCELS, ...MIGRATIONS },
      "cancel and migrate instances",
    ],
  ] as const)("names the writes Pulse offers on %s", (_ports, commands, writes) => {
    expect(connectionAnswering(commands).badge.access).toEqual({
      writable: true,
      note: `Pulse may ${writes} ${TURN_OFF}`,
    })
  })

  test("reads as read-only where it offers no write", () => {
    const none = { retries: false, variables: false, moves: false, cancels: false, migrates: false }

    expect(WritePolicy.offering(LOCAL_TARGET, WORDING, none)).toEqual({
      writable: false,
      note: READS_ONLY,
    })
  })
})
