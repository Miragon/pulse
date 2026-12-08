/**
 * Output goldens of `pulse status` on a Camunda 8 cluster (#841 L4): what it prints as JSON and as
 * a table, byte for byte, its exit code and the requests the cluster saw (each search with its
 * body), through `run` and the real `fetch`: over c8-core's recorded status engine
 * (`C8_STATUS_ENGINE`) at its instant, of the whole cluster, of the processes the recording names
 * with `--fail-on warning` (exit 9 after the view), and its `--dry-run` with Basic auth, which
 * sends nothing; and over the cluster world of the error-path goldens (c8-cluster-world.ts), which
 * lists no process, so there is no status and `--fail-on` fails closed (exit 9). Camunda 7's
 * goldens stay in outputs/. A new recording (`pnpm record:c8-status`) moves the first three, the
 * dry-run reading none of its answers: intended change through
 * `pnpm --fail-if-no-match --filter @miragon/pulse-cli golden:update` (refused in CI).
 */

import { afterEach, beforeAll, describe, it, vi } from "vitest"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { clusterWorld } from "../../../test/support/c8-cluster-world.js"
import { execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import { assertGolden, linesOf } from "../../../test/support/golden.js"
import { startEngine, withoutPorts } from "../../../test/support/loopback-engine.js"
import { run } from "../run.js"

const { asOf, byKey } = C8_STATUS_ENGINE
const C8 = ["--flavor", "camunda8"]

const RECORDED: Readonly<Record<string, readonly string[]>> = {
  status: ["status", ...C8],
  "status-table": ["status", ...C8, "-o", "table"],
  "status-by-key-fail-on": [
    "status",
    ...C8,
    "--process-definition-key",
    byKey.join(","),
    "--fail-on",
    "warning",
  ],
  "status-dry-run": ["status", ...C8, "--dry-run", "--auth", "basic", "--auth-user", "demo"],
}

/** What the cluster saw, sorted: a status starts its reads in parallel. */
function sentOf(served: RecordedEngine): string[] {
  return served.seen
    .map(({ method, target, body }) => `${method} ${target}${body === "" ? "" : ` ${body}`}`)
    .sort()
}

async function golden(name: string, argv: readonly string[], origin: string, sent: () => string[]) {
  const runtime = fakeRuntime({
    env: { PULSE_CLI_URL: `${origin}/v2`, PULSE_CLI_PASSWORD: "demo-secret" },
    fetch: globalThis.fetch,
    now: () => Date.parse(asOf),
  })
  const outcome = await execute(run, argv, runtime)
  const printed = {
    argv,
    exitCode: outcome.code,
    stdoutLines: linesOf(outcome.stdout),
    stderrLines: linesOf(outcome.stderr),
    sent: sent(),
  }
  assertGolden("outputs-c8", name, withoutPorts(printed))
}

beforeAll(() => {
  vi.stubEnv("TZ", "UTC")
  return () => vi.unstubAllEnvs()
})

afterEach(() => {
  vi.useRealTimers()
})

describe("what pulse status prints on a cluster", () => {
  it.each(Object.entries(RECORDED))("%s", async (name, argv) => {
    // c8-core times the cluster's version by the clock: at the recording's instant, 0 ms
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(asOf) })
    const served = await startRecordedEngine(C8_STATUS_ENGINE.answers)
    try {
      await golden(name, argv, served.origin, () => sentOf(served))
    } finally {
      await served.close()
    }
  })

  it("status-unknown-fail-on", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(asOf) })
    const cluster = await startEngine(clusterWorld)
    try {
      cluster.begin(0)
      const argv = ["status", ...C8, "--fail-on", "critical", "-o", "table"]
      const sent = () => cluster.requests.map(({ method, target }) => `${method} ${target}`).sort()
      await golden("status-unknown-fail-on", argv, cluster.origin, sent)
    } finally {
      await cluster.close()
    }
  })
})
