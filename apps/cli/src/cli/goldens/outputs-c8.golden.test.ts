/**
 * Output goldens of `pulse status` (#841 L4), `pulse inspect` and `pulse wait` (#963) on a Camunda 8
 * cluster: what each prints as JSON and as a table, byte for byte, its exit code and the requests the
 * cluster saw (each search with its body), through `run` and the real `fetch`. The status: over
 * c8-core's recorded status engine (`C8_STATUS_ENGINE`) at its instant, of the whole cluster, of
 * the processes the recording names with `--fail-on warning` (exit 9 after the view), and its
 * `--dry-run` with Basic auth, which sends nothing; and over the cluster world of the error-path
 * goldens (c8-cluster-world.ts), which lists no process, so there is no status and `--fail-on` fails
 * closed (exit 9). The inspection: over c8-core's recorded screen engine (`C8_SCREEN_ENGINE`), of
 * DSP-3001, which waits in the instance it called, whole and as a table, and its `--dry-run` by
 * filters; and the refusal of a business key two instances carry (exit 2). The wait: for an instance
 * that ended, for one whose incident the cluster shows for 10 s (exit 9 after the view, the clock a
 * fake one) and its `--dry-run`, over instances of its own, since the recording holds no poll.
 * Camunda 7's goldens stay in outputs/. A new recording (`pnpm record:c8-status`, `pnpm record:c8-screens`) moves what is read
 * over it, a dry-run reading none of its answers: intended change through
 * `pnpm --fail-if-no-match --filter @miragon/pulse-cli golden:update` (refused in CI).
 */

import { afterEach, beforeAll, describe, it, vi } from "vitest"
import { C8_SCREEN_ENGINE, C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { clusterWorld } from "../../../test/support/c8-cluster-world.js"
import { instancesWorld } from "../../../test/support/cluster-inspection.js"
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

/** DSP-3001, which waits at its call activity for the incident of the instance it called. */
const DISPATCH = (C8_SCREEN_ENGINE.expected.instance as { instance: { id: string } }).instance.id

const INSPECTED: Readonly<Record<string, readonly string[]>> = {
  inspect: ["inspect", ...C8, DISPATCH, "--history", "--stacktrace"],
  "inspect-table": ["inspect", ...C8, DISPATCH, "--history", "--stacktrace", "-o", "table"],
  "inspect-dry-run": ["inspect", ...C8, "--business-key", "DSP-3001", "--dry-run"],
}

/** What the cluster saw, sorted: a status starts its reads in parallel. */
function sentOf(served: RecordedEngine): string[] {
  return served.seen
    .map(({ method, target, body }) => `${method} ${target}${body === "" ? "" : ` ${body}`}`)
    .sort()
}

interface Asked {
  readonly origin: string
  readonly sent: () => string[]
}

async function golden(
  name: string,
  argv: readonly string[],
  { origin, sent }: Asked,
  clock: { readonly now?: () => number } = { now: () => Date.parse(asOf) },
) {
  const runtime = fakeRuntime({
    env: { PULSE_CLI_URL: `${origin}/v2`, PULSE_CLI_PASSWORD: "demo-secret" },
    fetch: globalThis.fetch,
    ...clock,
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

describe("what pulse inspect prints on a cluster", () => {
  it.each(Object.entries(INSPECTED))("%s", async (name, argv) => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_SCREEN_ENGINE.asOf) })
    const served = await startRecordedEngine(C8_SCREEN_ENGINE.answers)
    try {
      await golden(name, argv, { origin: served.origin, sent: () => sentOf(served) })
    } finally {
      await served.close()
    }
  })

  it("inspect-ambiguous", async () => {
    const two = [
      { key: "20", businessId: "B-2", at: 0, ended: true },
      { key: "21", businessId: "B-2", at: 5 },
    ] as const
    const cluster = await startEngine(instancesWorld(two))
    try {
      cluster.begin(0)
      const argv = ["inspect", ...C8, "--business-key", "B-2", "--no-variables"]
      const sent = () => cluster.requests.map(({ method, target }) => `${method} ${target}`).sort()
      await golden("inspect-ambiguous", argv, { origin: cluster.origin, sent })
    } finally {
      await cluster.close()
    }
  })
})

const ENDED = { key: "20", businessId: "B-2", at: 0, ended: true } as const
const BROKEN = { key: "21", businessId: "B-3", at: 5, incident: true } as const

describe("what pulse wait prints on a cluster", () => {
  it.each([
    ["wait", ["20", "--until", "ended"]],
    ["wait-incident-table", ["21", "--until", "ended", "-o", "table"]],
    ["wait-dry-run", ["--business-key", "B-2", "--until", "activity:Pack", "--dry-run"]],
  ])("%s", async (name, args) => {
    const cluster = await startEngine(instancesWorld([ENDED, BROKEN]))
    try {
      cluster.begin(0)
      const sent = () => cluster.requests.map(({ method, target }) => `${method} ${target}`)
      await golden(name, ["wait", ...C8, ...args], { origin: cluster.origin, sent }, {})
    } finally {
      await cluster.close()
    }
  })
})

describe("what pulse status prints on a cluster", () => {
  it.each(Object.entries(RECORDED))("%s", async (name, argv) => {
    // c8-core times the cluster's version by the clock: at the recording's instant, 0 ms
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(asOf) })
    const served = await startRecordedEngine(C8_STATUS_ENGINE.answers)
    try {
      await golden(name, argv, { origin: served.origin, sent: () => sentOf(served) })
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
      await golden("status-unknown-fail-on", argv, { origin: cluster.origin, sent })
    } finally {
      await cluster.close()
    }
  })
})
