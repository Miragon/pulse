/**
 * Where `pulse status` and the server's `engine_status` part on a Camunda 8 cluster (#941 call 2),
 * the CLI's half: of named processes `pulse status` counts the open user tasks the cluster lists,
 * the documented rule (docs/cli/workflow-commands.md), while `engine_status` applies decision 13's
 * guard, whose reading of a diagram's user tasks lives in the engine module, which the CLI does not
 * bundle. Over c8-core's recorded status engine (`C8_STATUS_ENGINE`) with every search of
 * pulse-order's user tasks answered as listing none (a login without the READ_USER_TASK grant, or
 * an exporter that lags) while its review runs two tokens, `pulse status` of the processes the
 * recording names prints the 0 the cluster lists, not named in `unread`; the server's half, null
 * named in `unread` over the same answers, is the engine module's
 * src/data/contract/cluster-process-open-tasks.numbers.test.ts.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedAnswer, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { execute, fakeRuntime } from "../../test/support/fake-runtime.js"
import { run } from "./run.js"

/** What `pulse status` prints of the open user tasks. */
interface PrintedTasks {
  readonly tasks: unknown
  readonly unread: readonly string[]
}

/** Whether `recorded` is a search of pulse-order's user tasks. */
function ofOrder(recorded: RecordedAnswer): boolean {
  const { filter } = (recorded.body ?? {}) as { readonly filter?: Record<string, unknown> }
  return recorded.path === "/v2/user-tasks/search" && filter?.processDefinitionId === "pulse-order"
}

/** The recording's answers, every search of pulse-order's user tasks answered as listing none. */
const noneListed = C8_STATUS_ENGINE.answers.map((recorded) => {
  if (!ofOrder(recorded) || !("answer" in recorded)) return recorded
  const answer = recorded.answer as { readonly page: Record<string, unknown> }
  return { ...recorded, answer: { items: [], page: { ...answer.page, totalItems: 0 } } }
})

beforeEach(() => {
  vi.stubEnv("TZ", "UTC")
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_STATUS_ENGINE.asOf) })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe("pulse status of named processes whose tasks the cluster lists none of", () => {
  it("prints the count of what the cluster lists, where engine_status says null", async () => {
    const served = await startRecordedEngine(noneListed)
    try {
      const runtime = fakeRuntime({
        env: { PULSE_CLI_URL: `${served.origin}/v2`, PULSE_CLI_FLAVOR: "camunda8" },
        fetch: globalThis.fetch,
        now: () => Date.parse(C8_STATUS_ENGINE.asOf),
      })
      const keys = C8_STATUS_ENGINE.byKey.join(",")

      const outcome = await execute(run, ["status", "--process-definition-key", keys], runtime)

      expect(outcome.stderr, outcome.stderr).toBe("")
      const printed = JSON.parse(outcome.stdout) as PrintedTasks
      expect(C8_STATUS_ENGINE.expected.cliStatusByKey).toMatchObject({ tasks: { open: 2 } })
      expect(printed.tasks).toStrictEqual({ open: 0 })
      expect(printed.unread).not.toContain("tasks")
      expect(served.unanswered).toEqual([])
    } finally {
      await served.close()
    }
  })
})
