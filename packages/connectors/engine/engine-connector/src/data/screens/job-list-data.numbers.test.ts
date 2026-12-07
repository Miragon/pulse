/**
 * The same numbers on every surface (D2): the model's jobs screen (`engine_get_screen` `jobs`, its
 * feed's builder over the screens' `JobList`, #841 M6) lists and counts what the cockpit's jobs
 * view lists and counts of the same scope (where a process's two part,
 * job-list-data.apart.test.ts), on both dialects, over answers recorded by their scripts: a
 * cluster's (c8-core's `C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9, where the
 * view is the same builder mapped) and Camunda 7's status world (c7-core's `C7_STATUS_SCREENS` on
 * Operaton 2.1.5, where the view is the job executor's own reads, `buildJobPanelData`: `POST /job`
 * and `/job/count`, and the form the contract's job search), each served on loopback and read over
 * the server's own wire at the recording's instant (job-lists.test-support.ts names the lists).
 * Each segment's count is the view's, a lower bound on both alike where a cluster stopped counting,
 * and the rows are the view's, in its order, each the same job with its instance and its retries.
 * The cluster's jobs without retries are the kit world's (`WORLD_SCREENS.jobList`).
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import { C7_STATUS_SCREENS } from "@miragon/pulse-c7-core/testing"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { ScreenFigures, WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ClusterRead } from "../../lib/core-adapter/c8-activity-counts.test-support.js"
import {
  CLUSTER_JOB_LISTS,
  holdJobsBeside,
  type JobsAsked,
  readJobsBeside,
} from "../../lib/core-adapter/job-lists.test-support.js"
import { STATUS_JOB_LISTS } from "../../lib/core-adapter/status-screens.test-support.js"
import { engineModule } from "../../module.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import {
  bootRecordedCluster,
  capped,
  closeRecordedClusters,
} from "../contract/recorded-cluster.test-support.js"

const served: RecordedEngine[] = []

afterEach(async () => {
  await closeRecordedClusters()
  await Promise.all(served.splice(0).map((engine) => engine.close()))
})

/** A dialect's recorded answers, read through the module over the server's own wire. */
interface Recorded {
  readonly lists: readonly JobsAsked[]
  readonly boot: () => Promise<{
    readonly read: ClusterRead
    readonly unanswered: () => readonly unknown[]
  }>
}

/** Camunda 7's status world, its engine at history level FULL. */
const STATUS_WORLD: Recorded = {
  lists: STATUS_JOB_LISTS,
  boot: async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: Date.parse(C7_STATUS_SCREENS.asOf) })
    const engine = await startRecordedEngine(C7_STATUS_SCREENS.answers)
    served.push(engine)
    const name = C7_STATUS_SCREENS.engine
    const profiles = { [name]: { url: `${engine.origin}/engine-rest`, flavor: "operaton" } }
    const recording = recordingModuleServer()
    engineModule
      .createPlugin(engineModule.configFromEnv({ ENGINES_JSON: JSON.stringify({ profiles }) }))
      .register(recording.server)
    const read: ClusterRead = async <Data>(tool: string, args: Record<string, unknown>) => {
      const registered = recording.tool(tool)
      const input = (registered.config.inputSchema as z.ZodObject).parse({ engine: name, ...args })
      return feedPayload<Data>(await registered.call(input))
    }
    return { read, unanswered: () => engine.unanswered }
  },
}

/** A cluster seeded with the kit's world. */
const CLUSTER: Recorded = {
  lists: CLUSTER_JOB_LISTS,
  boot: async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_STATUS_ENGINE.asOf) })
    const { engine, read } = await bootRecordedCluster()
    return { read, unanswered: () => engine.unanswered }
  },
}

describe.each([
  ["Camunda 7's status world, over the SDK wire", STATUS_WORLD],
  ["a cluster of the kit's world, over the server's Camunda 8 wire", CLUSTER],
])("the model's job list beside the cockpit's jobs over %s", (_name, recorded) => {
  it.each(recorded.lists.map((asked) => [JSON.stringify(asked), asked] as const))(
    "%s: each count, the rows and the cursor are the view's",
    async (_asked, asked) => {
      const { read, unanswered } = await recorded.boot()

      const beside = await readJobsBeside(read, asked)

      expect(unanswered()).toEqual([])
      expect(beside.view.jobs.length).toBeGreaterThan(0)
      holdJobsBeside(beside)
    },
  )
})

describe("the model's job list over a recorded cluster of the kit's world", () => {
  it("lists the world's two jobs without retries, as the kit's fake engine does", async () => {
    const { read } = await CLUSTER.boot()

    const { form } = await readJobsBeside(read, { failedOnly: true })

    const { rows, more, counts } = ScreenFigures.jobList(form)
    const world = ScreenFigures.jobList(WORLD_SCREENS.jobList)
    expect([rows, more, counts.withoutRetries]).toEqual([world.rows, world.more, 2])
  })

  it("says a count the cluster stopped at as a lower bound, alike beside the view", async () => {
    const jobs = capped(({ path }) => path === "/v2/jobs/search")
    const { engine, read } = await bootRecordedCluster(jobs)
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_STATUS_ENGINE.asOf) })

    const beside = await readJobsBeside(read, {})

    expect(engine.unanswered).toEqual([])
    expect(beside.form.counts.atLeast).toEqual(["all", "withoutRetries"])
    holdJobsBeside(beside)
  })
})
