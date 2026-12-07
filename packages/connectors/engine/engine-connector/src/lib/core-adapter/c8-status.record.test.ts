/**
 * The recording script of c8-core's recorded status engine (`C8_STATUS_ENGINE`, its
 * src/testing/status-engine.json, #767 slice B6), the server's half: it records only with
 * RECORD_C8_STATUS=1, which `record:c8-status` of this package sets (Docker), and
 * `pnpm record:c8-status` from the repository's root runs it, then the CLI's half
 * (apps/cli/src/cli/status-world-c8.numbers.test.ts with the same variable, #841 L4), which adds
 * what `pulse status` prints over the answers this half keeps. Every other run skips it,
 * `pnpm test` among them, and loads none of its engine code.
 *
 * It starts camunda/camunda:8.10.9 on H2 without security (c8-cluster.test-support.ts), seeds the
 * kit's world with c8-core's `C8WorldSeed` and the Zeebe diagrams of c8-core's world/, waits until
 * the cluster exported its two open incidents, pulse-order's starts and end and its two open user
 * tasks, puts a recording
 * proxy in front of it and reads, with the clock held at one instant (`asOf`, the second after the
 * export), what `engine_status` of the whole cluster and of the named processes (`byKey`: one
 * deployed, one not), the web app's verdict feed and the chat overview's health give of it, through
 * the module's own tools, by the default thresholds and at the two on the world's edge (critical
 * from the open root incidents the status counts, and from one more), and what
 * `engine_process_stats` and the web app's process screen give of pulse-order and pulse-dispatch
 * (#767 B4); then the cockpit's routes beside the model's and the web app's reads of the same
 * numbers (c8-cockpit-reads.test-support.ts), each process's jobs without retries among them (#841
 * J5), its counts per element with their jobs without retries (J6) and open user tasks (U3) beside
 * the instance screen of each instance that runs, the process screen of each of its versions, the
 * jobs of the cluster and of pulse-order beside the model's job list of each (M6), the model's
 * incident list of the cluster narrowed by each of its filters (M5) and the model's task lists
 * beside the process and instance screens of the same tasks (U6), whose answers the routes' and the
 * lists' numbers tests replay, and last the cluster's status of the whole cluster and of `byKey` as
 * `pulse status` reads it (c8-cli-status.test-support.ts), whose answers the CLI's half replays;
 * then it writes the cluster's answers and what each surface gave, `cliStatus` and
 * `cliStatusByKey` empty for the CLI's half to write. It fails where the recorded engine could not
 * replay an answer (recording-proxy.test-support.ts).
 */

import fs from "node:fs"
import { expect, test, vi } from "vitest"

const RECORDING_RUN = process.env.RECORD_C8_STATUS === "1"
if (RECORDING_RUN && process.env.CI) {
  throw new Error("RECORD_C8_STATUS is forbidden in CI: the recording changes only by a diff.")
}

const IMAGE = "camunda/camunda:8.10.9"
/** A cluster to start, seed and wait for, then the reads: well past a test's usual limit. */
const RECORDING_TAKES_MS = 600_000
/** How long the cluster may take to export what the seed raised. */
const EXPORTED_WITHIN_MS = 120_000
const RECORDING = new URL(
  "../../../../../c8/c8-core/src/testing/status-engine.json",
  import.meta.url,
)
const ENGINE = "c8-conformance"
const BY_KEY = ["pulse-order", "pulse-nowhere"]

const ABOUT =
  "The answers of one cluster of Camunda 8 to the reads of engine_status, of the web app's " +
  "verdict feed, of the chat overview's health, of engine_process_stats, of the web app's process " +
  "screen and of the cockpit's routes beside the model's and the web app's reads of the same " +
  "numbers and of the CLI's pulse status, under /v2, recorded by pnpm record:c8-status " +
  "from the world C8WorldSeed seeds on camunda/camunda:8.10.9 with H2 and no security, once it " +
  "exported the world's two open incidents (pulse-order's charge, pulse-label's label) and " +
  "pulse-order's four starts and one end and its two open user tasks: engine_status and " +
  "pulse status of the whole cluster and of byKey (a deployed process and one the cluster " +
  "lacks), the verdict feed and the overview's health at " +
  "asOf by the default thresholds, what the status, the verdict and the health judge critical " +
  "from the open root incidents the status counts and from one more, and the numbers (the last " +
  "14 days by day in UTC) and process screens of pulse-order and pulse-dispatch. The overview's " +
  "processes, the cockpit's incidents, instance lists, causes and jobs beside the model's job " +
  "lists, the model's task lists beside the process and instance screens of the same tasks, " +
  "each process's jobs " +
  "without retries on the overview, engine_status, the process view, the jobs view and " +
  "engine_process_stats, its counts per element with their jobs without retries and open user " +
  "tasks (engine_activity_counts) beside the instance screen of each instance that runs, " +
  "the process screen of each of its versions and the model's incident list narrowed by each " +
  "of its filters have no expected " +
  "form here: their numbers tests hold each to what the model and the web app show over the " +
  "same answers."

/** A world diagram, read from c8-core's world/ in the repository. */
function worldDiagram(process: string): string {
  const file = new URL(`../../../../../c8/c8-core/world/${process}.bpmn`, import.meta.url)
  return fs.readFileSync(file, "utf8")
}

/** The kit's world seeded on the cluster at `url` by its seeding login. */
async function seedWorld(cluster: { url: string; seed: unknown }) {
  const { C8WorldSeed } = await import("@miragon/pulse-c8-core/testing")
  const { WORLD_DEPLOYMENTS, WORLD_INSTANCES, WORLD_LOCAL_VARIABLE } =
    await import("@miragon/pulse-engine-core/testing")
  const { seedEngineOf } = await import("./c8-cluster.test-support.js")
  const diagrams = Object.fromEntries(
    WORLD_DEPLOYMENTS.map(({ process }) => [process, worldDiagram(process)]),
  )
  await C8WorldSeed.seed(seedEngineOf(cluster.url, cluster.seed as never), {
    deployments: WORLD_DEPLOYMENTS,
    instances: WORLD_INSTANCES,
    localVariable: WORLD_LOCAL_VARIABLE,
    diagrams,
  })
}

/**
 * Waits until the cluster at `url` lists the world's two open incidents in two groups, the four
 * instances of pulse-order started and the one ended, and the world's two open user tasks.
 */
async function untilExported(url: string): Promise<void> {
  const { c8StatusServer } = await import("./c8-status.test-support.js")
  const deadline = Date.now() + EXPORTED_WITHIN_MS
  for (;;) {
    const server = c8StatusServer(ENGINE, url)
    const [status, stats, tasks] = (await Promise.all([
      server.status(),
      server.stats("pulse-order"),
      server.read("engine_get_screen", { screen: "tasks" }),
    ])) as [
      { rootIncidentsTotal: number; incidents: readonly unknown[] },
      { totals: unknown },
      { data: { totals: { openTasks: number } } },
    ]
    const ran = JSON.stringify(stats.totals) === JSON.stringify({ started: 4, ended: 1 })
    const waiting = tasks.data.totals.openTasks === 2
    if (status.rootIncidentsTotal === 2 && status.incidents.length === 2 && ran && waiting) return
    if (Date.now() > deadline) {
      throw new Error(`not exported: ${JSON.stringify([status, stats.totals, tasks.data.totals])}`)
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

test.skipIf(!RECORDING_RUN)(
  "records the cluster's answers to the status reads and what each surface gives",
  async () => {
    const { startC8Cluster } = await import("./c8-cluster.test-support.js")
    const { startRecordingProxy } = await import("./recording-proxy.test-support.js")
    const { readC8Status } = await import("./c8-status.test-support.js")
    const { readAsPulseStatus } = await import("./c8-cli-status.test-support.js")
    const cluster = await startC8Cluster(IMAGE)
    try {
      expect(cluster.reader).toEqual({ type: "none" })
      await seedWorld(cluster)
      await untilExported(cluster.url)
      const asOf = new Date(Math.ceil(Date.now() / 1000) * 1000 + 1000)
      const proxy = await startRecordingProxy(new URL(cluster.url).origin)
      vi.useFakeTimers({ toFake: ["Date"], now: asOf })
      try {
        const surfaces = await readC8Status(ENGINE, `${proxy.origin}/v2`, BY_KEY)
        await readAsPulseStatus(ENGINE, `${proxy.origin}/v2`, BY_KEY)
        expect(proxy.problems).toEqual([])
        const expected = { cliStatus: null, cliStatusByKey: null, ...surfaces }
        const recording = {
          about: ABOUT,
          engine: ENGINE,
          asOf: asOf.toISOString(),
          byKey: BY_KEY,
          answers: proxy.answers(),
          expected,
        }
        fs.writeFileSync(RECORDING, `${JSON.stringify(recording, undefined, 2)}\n`)
      } finally {
        vi.useRealTimers()
        await proxy.close()
      }
    } finally {
      await cluster.stop()
    }
  },
  RECORDING_TAKES_MS,
)
