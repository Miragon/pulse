/**
 * The same numbers on every surface, the CLI's half on a Camunda 8 cluster (#841 L4): c8-core's
 * recorded status engine (`C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9 with its
 * two open incidents, its jobs without retries and its open user tasks) served on loopback by the
 * transport's recorded engine and read by `pulse status`, of the whole cluster and of the processes
 * the recording names (`byKey`), end to end over the CLI's own wire with the clock at the
 * recording's instant. It asks only what the recording answers and prints exactly what the
 * recording expects of it (`cliStatus`, `cliStatusByKey`), which the server's `engine_status` is
 * held to beside it (engine-status-c8.numbers.test.ts) and c8-core holds both to each other
 * (test/testing/status-engine.test.ts).
 *
 * With RECORD_C8_STATUS=1 (`record:c8-status` of this package, the CLI's half of
 * `pnpm record:c8-status`) it writes what it printed into the recording instead, over the answers
 * the engine module's half just wrote there, which read the cluster as `pulse status` reads it.
 */

import { readFileSync, writeFileSync } from "node:fs"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { C8_STATUS_ENGINE, type C8StatusEngine } from "@miragon/pulse-c8-core/testing"
import { startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { execute, fakeRuntime } from "../../test/support/fake-runtime.js"
import { withoutPorts } from "../../test/support/loopback-engine.js"
import { run } from "./run.js"

const RECORDING = new URL(
  "../../../../packages/connectors/c8/c8-core/src/testing/status-engine.json",
  import.meta.url,
)
const RECORDING_RUN = process.env.RECORD_C8_STATUS === "1"
if (RECORDING_RUN && process.env.CI) {
  throw new Error("RECORD_C8_STATUS is forbidden in CI: the recording changes only by a diff.")
}

/** The recording: the one the engine module's half just wrote when recording, else c8-core's. */
const recorded: C8StatusEngine = RECORDING_RUN
  ? (JSON.parse(readFileSync(RECORDING, "utf8")) as C8StatusEngine)
  : C8_STATUS_ENGINE

/** What `pulse status` with `args` prints over the recording at its instant, and what it missed. */
async function pulseStatus(args: readonly string[]) {
  const served = await startRecordedEngine(recorded.answers)
  try {
    const runtime = fakeRuntime({
      env: { PULSE_CLI_URL: `${served.origin}/v2`, PULSE_CLI_FLAVOR: "camunda8" },
      fetch: globalThis.fetch,
      now: () => Date.parse(recorded.asOf),
    })
    const outcome = await execute(run, ["status", ...args], runtime)
    expect(outcome.stderr, outcome.stderr).toBe("")
    expect(outcome.code).toBe(0)
    return {
      printed: withoutPorts(JSON.parse(outcome.stdout) as unknown),
      unanswered: served.unanswered.map(({ method, target }) => `${method} ${target}`),
    }
  } finally {
    await served.close()
  }
}

beforeAll(() => {
  vi.stubEnv("TZ", "UTC")
})

afterEach(() => {
  vi.useRealTimers()
})

afterAll(() => {
  if (RECORDING_RUN) writeFileSync(RECORDING, `${JSON.stringify(recorded, undefined, 2)}\n`)
  vi.unstubAllEnvs()
})

/** The expectations `pulse status` writes when recording, else is held to. */
const expected: Record<"cliStatus" | "cliStatusByKey", unknown> = recorded.expected

describe("pulse status over c8-core's recorded status engine", () => {
  it.each([
    ["the whole cluster", [] as readonly string[], "cliStatus"] as const,
    ["the processes the recording names", recorded.byKey, "cliStatusByKey"] as const,
  ])(
    "of %s asks only what the cluster answered and prints what the recording expects",
    async (_name, keys, key) => {
      // c8-core times the cluster's version by the clock, as the server's tool does in its half
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(recorded.asOf) })
      const args = keys.length === 0 ? [] : ["--process-definition-key", keys.join(",")]
      const { printed, unanswered } = await pulseStatus(args)
      expect(unanswered).toEqual([])
      if (RECORDING_RUN) {
        expected[key] = printed
        return
      }
      expect(printed).toEqual(expected[key])
    },
  )
})
