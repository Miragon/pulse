import {
  IncidentId,
  InstanceId,
  RuntimeError,
  type ProcessCommands,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { EngineLane } from "../../src/core/index.js"
import { ConnectionBuilder } from "../../src/host-kit/connections/connection-builder.js"
import type { Connection } from "../../src/host-kit/connections/connection.js"
import { EngineRoot } from "../../src/host-kit/connections/engine-root.js"
import type { EngineTarget } from "../../src/host-kit/connections/engine-target.js"
import { OperationReferences } from "../../src/host-kit/connections/operation-references.js"
import { WriteAudit } from "../../src/host-kit/connections/write-audit.js"
import type { EngineAdapter, EngineCommands, EngineConnection } from "../../src/ports/index.js"
import { LOCAL_TARGET } from "./support/local-target.js"

const WORDING = { setting: "the writes setting", enableOnRemote: "Allow writes on remote engines" }
const CLUSTER: EngineTarget = {
  name: "c8-local",
  engine: "c8",
  endpoint: "http://localhost:8088/v2",
  auth: { kind: "none" },
  source: { kind: "file", path: "/work/.pulse.json" },
}
const ENGINE = "engine=c8-local origin=http://localhost:8088 environment=local"
const REFERENCE = /^\w+ ref=(\d+) /

interface Sent {
  readonly write: string
  readonly reference: number | undefined
}

class ReferencingAdapter implements EngineAdapter {
  readonly bpmn = {} as EngineAdapter["bpmn"]
  readonly localEndpoint = LOCAL_TARGET.endpoint
  readonly sent: Sent[] = []

  constructor(
    private readonly referenced: boolean,
    private readonly refusal?: RuntimeError,
  ) {}

  runtime(): ProcessRuntime {
    return {} as ProcessRuntime
  }

  commands(connection: EngineConnection): EngineCommands | undefined {
    return connection.readOnly === false ? this.commandsSending(undefined) : undefined
  }

  webUi(): undefined {
    return undefined
  }

  cli(): undefined {
    return undefined
  }

  private commandsSending(reference: number | undefined): EngineCommands {
    const sent = (write: string) => {
      this.sent.push({ write, reference })
      return this.refusal === undefined ? Promise.resolve() : Promise.reject(this.refusal)
    }
    const writes: Pick<ProcessCommands, "retryIncident" | "setVariable"> = {
      retryIncident: () => sent("retryIncident"),
      setVariable: () => sent("setVariable"),
    }
    return this.referenced
      ? { ...writes, withOperationReference: (handed) => this.commandsSending(handed) }
      : writes
  }
}

function connect(adapter: ReferencingAdapter, audit: WriteAudit): Connection {
  const root = EngineRoot.of({ c7: adapter, c8: adapter }, { local: "c7" })
  return new ConnectionBuilder(root, audit, WORDING).build(CLUSTER, { kind: "none" }, "local", {
    writes: "localOnly",
    live: undefined,
    lane: new EngineLane(),
  })
}

function recorded(referenced: boolean, refusal?: RuntimeError) {
  const lines: string[] = []
  const adapter = new ReferencingAdapter(referenced, refusal)
  const connection = connect(adapter, new WriteAudit({ info: (line) => lines.push(line) }))
  return { adapter, connection, lines }
}

function referenceOf(line: string | undefined): number | undefined {
  const named = REFERENCE.exec(line ?? "")?.[1]
  return named === undefined ? undefined : Number(named)
}

describe("the write line of an engine whose writes send a reference", () => {
  test("names the reference the host kit minted and handed to that write, and no caller", async () => {
    const { adapter, connection, lines } = recorded(true)

    await connection.commands?.retryIncident?.(IncidentId("7"))
    await connection.commands?.setVariable?.(InstanceId("200"), { name: "a", valueJson: "1" })

    expect(adapter.sent.map(({ write }) => write)).toEqual(["retryIncident", "setVariable"])
    expect(lines.map(referenceOf)).toEqual(adapter.sent.map(({ reference }) => reference))
    expect(new Set(lines.map(referenceOf)).size).toBe(2)
    expect(lines.map((line) => line.replace(/ref=\d+/, "ref=<sent>"))).toEqual([
      `retryIncident ref=<sent> ${ENGINE} incident=7 result=done`,
      `setVariable ref=<sent> ${ENGINE} instance=200 variable="a" type=inferred bytes=1 result=done`,
    ])
    expect(lines.join("\n")).not.toMatch(/caller|identity|user/)
  })

  test("names the reference of a write that failed, which may have applied", async () => {
    const late = new RuntimeError("engineFailure", "504")
    const { adapter, connection, lines } = recorded(true, late)

    await expect(connection.commands?.retryIncident?.(IncidentId("7"))).rejects.toBe(late)

    expect(lines).toHaveLength(1)
    expect(adapter.sent[0]?.reference).toEqual(expect.any(Number))
    expect(referenceOf(lines[0])).toBe(adapter.sent[0]?.reference)
    expect(lines[0]).toMatch(/ result=engineFailure$/)
  })

  test("mints the reference by the server's rule: 53 random bits, at least 1", async () => {
    const lines: string[] = []
    const adapter = new ReferencingAdapter(true)
    const high = (size: number) => Buffer.alloc(size, 0xff)
    const audit = new WriteAudit(
      { info: (line) => lines.push(line) },
      new OperationReferences(high),
    )

    await connect(adapter, audit).commands?.retryIncident?.(IncidentId("7"))

    expect(adapter.sent).toEqual([{ write: "retryIncident", reference: Number.MAX_SAFE_INTEGER }])
    expect(referenceOf(lines[0])).toBe(Number.MAX_SAFE_INTEGER)
  })
})

describe("the write line of an engine whose writes take no reference", () => {
  test("names none, and the write runs on the adapter's commands as they are", async () => {
    const { adapter, connection, lines } = recorded(false)

    await connection.commands?.retryIncident?.(IncidentId("7"))

    expect(adapter.sent).toEqual([{ write: "retryIncident", reference: undefined }])
    expect(lines).toEqual([`retryIncident ${ENGINE} incident=7 result=done`])
  })
})

describe("an operation reference the host kit mints", () => {
  test.each([
    ["the largest of 53 bits", 0xff, Number.MAX_SAFE_INTEGER],
    ["at least 1", 0, 1],
  ])("is %s", (_about, byte, reference) => {
    expect(new OperationReferences((size) => Buffer.alloc(size, byte)).mint()).toBe(reference)
  })

  test("drops the low 11 bits of its 64", () => {
    const bytes = Buffer.from([0, 0, 0, 0, 0, 0, 0x18, 0x07])

    expect(new OperationReferences(() => bytes).mint()).toBe(3)
  })

  test("is random by default, a safe integer of at least 1", () => {
    const minted = [1, 2, 3].map(() => new OperationReferences().mint())

    expect(minted.every((reference) => Number.isSafeInteger(reference) && reference >= 1)).toBe(
      true,
    )
    expect(new Set(minted).size).toBe(3)
  })
})
