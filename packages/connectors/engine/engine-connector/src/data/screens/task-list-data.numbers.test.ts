/**
 * The same numbers on every surface (D2): the model's tasks screen (`engine_get_screen` `tasks`,
 * its feed's builder over the screens' `TaskList`, #841 U6) lists and counts the open user tasks
 * the web app's screens show of the same instances and versions, on both dialects, over answers
 * recorded by their scripts: a cluster's (c8-core's `C8_STATUS_ENGINE`, the kit's world on
 * camunda/camunda:8.10.9) and Camunda 7's status world (c7-core's `C7_STATUS_SCREENS` on Operaton
 * 2.1.5, whose three items wait at one multi-instance user task), each served on loopback and read
 * over the server's own wire at the recording's instant (task-lists.test-support.ts names the
 * lists). The whole engine's list holds every task the narrower lists hold, in its order; an
 * instance's tasks are the user task waits of its instance screen; a version's tasks at its user
 * task count the tokens its process screen counts running there. The cluster's tasks are the kit
 * world's (`WORLD_SCREENS.taskList`), and a count the cluster stopped at is a lower bound.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import { C7_STATUS_SCREENS } from "@miragon/pulse-c7-core/testing"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { ScreenFigures, WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ClusterRead } from "../../lib/core-adapter/c8-activity-counts.test-support.js"
import { STATUS_TASK_LISTS } from "../../lib/core-adapter/status-screens.test-support.js"
import {
  CLUSTER_TASK_LISTS,
  holdTaskLists,
  readTaskLists,
  type TasksAsked,
} from "../../lib/core-adapter/task-lists.test-support.js"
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
  readonly asked: TasksAsked
  readonly boot: () => Promise<{
    readonly read: ClusterRead
    readonly unanswered: () => readonly unknown[]
  }>
}

/** Camunda 7's status world, its engine at history level FULL. */
const STATUS_WORLD: Recorded = {
  asked: STATUS_TASK_LISTS,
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
  asked: CLUSTER_TASK_LISTS,
  boot: async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_STATUS_ENGINE.asOf) })
    const { engine, read } = await bootRecordedCluster()
    return { read, unanswered: () => engine.unanswered }
  },
}

describe.each([
  ["Camunda 7's status world, over the SDK wire", STATUS_WORLD],
  ["a cluster of the kit's world, over the server's Camunda 8 wire", CLUSTER],
])("the model's task lists beside the screens of the same tasks over %s", (_name, recorded) => {
  it("lists in each scope the whole engine's tasks of it, an instance's its waits, a version's its running tokens", async () => {
    const { read, unanswered } = await recorded.boot()

    const lists = await readTaskLists(read, recorded.asked)

    expect(unanswered()).toEqual([])
    expect(lists.whole.rows.length).toBeGreaterThan(0)
    expect(lists.instances.length).toBeGreaterThan(0)
    holdTaskLists(lists, recorded.asked)
  })
})

describe("the model's task list over a recorded cluster of the kit's world", () => {
  it("lists the world's two open tasks, as the kit's fake engine does", async () => {
    const { read } = await CLUSTER.boot()

    const { whole } = await readTaskLists(read, CLUSTER_TASK_LISTS)

    expect(ScreenFigures.taskList(whole)).toEqual(ScreenFigures.taskList(WORLD_SCREENS.taskList))
  })

  it("says a count the cluster stopped at as a lower bound", async () => {
    const tasks = capped(({ path }) => path === "/v2/user-tasks/search")
    const { engine, read } = await bootRecordedCluster(tasks)
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_STATUS_ENGINE.asOf) })

    const { whole } = await readTaskLists(read, CLUSTER_TASK_LISTS)

    expect(engine.unanswered).toEqual([])
    expect(whole.totals).toEqual({ openTasks: 2, openTasksAtLeast: true })
  })
})
