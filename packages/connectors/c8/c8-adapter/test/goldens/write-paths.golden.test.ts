import { afterEach, beforeEach, describe, test, vi } from "vitest"
import { RuntimeError } from "@miragon/pulse-engine-core"
import { C8Adapter } from "../../src/index.js"
import { assertGolden } from "./golden.js"
import { type LoopbackEngine, sentLines, startEngine, withoutPorts } from "./loopback-engine.js"
import { WRITE_CASES, type WriteCall } from "./write-cases.js"

const CLOCK_START = Date.parse("2026-11-15T09:00:00.000Z")

async function outcomeOf(attempt: Promise<void>): Promise<Record<string, unknown>> {
  try {
    await attempt
    return { returned: "undefined" }
  } catch (error: unknown) {
    if (!RuntimeError.is(error)) {
      return { thrown: String(error) }
    }
    const { failure, message, hint } = error
    const unsure = (error as { readonly mayHaveApplied?: boolean }).mayHaveApplied
    return { failure, message, hint: hint ?? null, mayHaveApplied: unsure ?? null }
  }
}

function connectionOf(engine: LoopbackEngine) {
  return {
    endpoint: `${engine.origin}/v2`,
    credentials: { kind: "none" } as const,
    readOnly: false,
  }
}

async function probeOf(engine: LoopbackEngine, { call, write }: WriteCall) {
  const before = engine.requests.length
  const commands = new C8Adapter(fetch, () => CLOCK_START).commands(connectionOf(engine))
  const written = commands === undefined ? undefined : write(commands)
  const outcome = await outcomeOf(written ?? Promise.reject(new Error(`no ${call}`)))
  return { call, outcome, sent: sentLines(engine.requests.slice(before), true) }
}

beforeEach(() => {
  vi.stubEnv("TZ", "UTC")
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("what the C8 adapter reports when a cluster refuses a write", () => {
  test.each(WRITE_CASES.map((written) => [written.name, written] as const))(
    "%s",
    async (name, { answer, calls }) => {
      const engine = await startEngine(answer)
      const connection = connectionOf(engine)
      try {
        const probes = []
        for (const call of calls) {
          probes.push(await probeOf(engine, call))
        }
        assertGolden(name, withoutPorts({ case: name, connection, probes }))
      } finally {
        await engine.close()
      }
    },
  )
})
