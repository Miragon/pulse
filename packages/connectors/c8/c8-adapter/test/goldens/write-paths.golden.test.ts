import { afterEach, beforeEach, describe, test, vi } from "vitest"
import { IncidentId, RuntimeError } from "@miragon/pulse-engine-core"
import { C8Adapter } from "../../src/index.js"
import { RETRIED_INCIDENT_KEY } from "./error-cases.js"
import { assertGolden } from "./golden.js"
import { sentLines, startEngine, withoutPorts } from "./loopback-engine.js"
import { WRITE_CASES } from "./write-cases.js"

const CLOCK_START = Date.parse("2026-11-15T09:00:00.000Z")
const CALL = `retryIncident ${RETRIED_INCIDENT_KEY}`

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

beforeEach(() => {
  vi.stubEnv("TZ", "UTC")
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe("what the C8 adapter reports when a cluster refuses a write", () => {
  test.each(WRITE_CASES.map((written) => [written.name, written] as const))(
    "%s",
    async (name, { answer }) => {
      const engine = await startEngine(answer)
      const connection = {
        endpoint: `${engine.origin}/v2`,
        credentials: { kind: "none" } as const,
        readOnly: false,
      }
      try {
        const commands = new C8Adapter(fetch, () => CLOCK_START).commands(connection)
        const retry = commands?.retryIncident?.(IncidentId(RETRIED_INCIDENT_KEY))
        const outcome = await outcomeOf(retry ?? Promise.reject(new Error("no retry")))
        const probes = [{ call: CALL, outcome, sent: sentLines(engine.requests, true) }]
        assertGolden(name, withoutPorts({ case: name, connection, probes }))
      } finally {
        await engine.close()
      }
    },
  )
})
