import { afterEach, beforeEach, describe, it, type MockInstance, vi } from "vitest"
import { assertGolden } from "../golden.js"
import { CLOCK_START } from "./c8-error-goldens.js"
import { withoutPorts } from "./fake-engines.js"
import { ERROR_PATH_C8_DIR } from "./goldens.js"
import { WRITE_CASES, writeGoldenOf } from "./write-cases-c8.js"

/**
 * Error-path goldens of a Camunda 8 cluster's writes (#842 S5, #942): what the model reads when a
 * cluster refuses `engine_retry_incident`, `engine_change_variable` or
 * `engine_cancel_process_instance`, through the real app under OAuth against a loopback cluster
 * (write-cases-c8.ts), with the audit line of each call and the requests in the order they left.
 * The README of `__golden__/error-paths-c8` lists them in its second table, which
 * error-paths-c8.golden.test.ts holds to the golden files.
 * Intended change: `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`.
 */

let logged: MockInstance<(line: string) => void>

beforeEach(() => {
  for (const level of ["info", "warn"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {})
  }
  logged = vi.spyOn(console, "log").mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ["Date"], now: CLOCK_START })
  vi.stubEnv("TZ", "UTC")
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

describe("what the server reports when a Camunda 8 cluster refuses a write", () => {
  it.each(WRITE_CASES.map((written) => [written.name, written] as const))(
    "%s",
    async (name, written) => {
      const audit = () => logged.mock.calls.map(([line]) => String(line))
      assertGolden(name, withoutPorts(await writeGoldenOf(written, audit)), ERROR_PATH_C8_DIR)
    },
  )
})
