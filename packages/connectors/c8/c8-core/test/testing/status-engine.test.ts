import { describe, expect, it } from "vitest"
import { C8_STATUS_ENGINE } from "../../src/testing/status-engine.js"

interface Group {
  readonly message: string
  readonly rootCause?: string
}

interface Status {
  readonly engine: Readonly<Record<string, unknown>>
  readonly status: string | null
  readonly incidents: readonly Group[]
  readonly definitions: readonly unknown[]
  readonly tasks: unknown
  readonly unread: readonly string[]
}

const SERVER_CUT = 300
const RECORDED_ROOT = "http://127.0.0.1:<port>/v2"

function flattened(message: string): string {
  const flat = message.replace(/\s+/g, " ").trim()
  return flat.length > SERVER_CUT ? `${flat.slice(0, SERVER_CUT)}…` : flat
}

function withoutMessages(groups: readonly Group[]) {
  return groups.map((group) =>
    Object.fromEntries(Object.entries(group).filter(([key]) => key !== "message")),
  )
}

function statedByBoth(status: Status) {
  return Object.fromEntries(
    Object.entries(status).filter(([key]) => !["engine", "incidents", "statusRule"].includes(key)),
  )
}

const { expected } = C8_STATUS_ENGINE

describe.each([
  ["the whole cluster", expected.cliStatus, expected.engineStatus],
  ["the processes byKey names", expected.cliStatusByKey, expected.engineStatusByKey],
])("C8_STATUS_ENGINE's pulse status of %s", (_scope, printed, given) => {
  const cli = printed as Status
  const server = given as Status

  it("states what the server's engine_status states", () => {
    expect(statedByBoth(cli)).toEqual(statedByBoth(server))
    expect(withoutMessages(cli.incidents)).toEqual(withoutMessages(server.incidents))
  })

  it("prints each group's message whole, which the server flattens and cuts", () => {
    expect(cli.incidents.length).toBeGreaterThan(0)
    expect(cli.incidents.map(({ message }) => flattened(message))).toEqual(
      server.incidents.map(({ message }) => message),
    )
  })

  it("names the recorded cluster's root where the server names its engine, at its version", () => {
    const { id, ...timed } = server.engine
    expect(id).toBe(C8_STATUS_ENGINE.engine)
    expect(cli.engine).toEqual({ url: RECORDED_ROOT, ...timed })
  })
})

describe("C8_STATUS_ENGINE's pulse status", () => {
  it("judges the kit's world as engine_status does: two incidents, a warning, the open tasks counted", () => {
    const cli = expected.cliStatus as Status
    expect(cli.status).toBe("warning")
    expect(cli.incidents).toHaveLength(2)
    expect(cli.tasks).toEqual({ open: 2 })
    expect(cli.unread).not.toContain("tasks")
  })
})
