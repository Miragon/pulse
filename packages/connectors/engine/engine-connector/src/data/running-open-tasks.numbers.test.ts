/**
 * The same numbers on every surface (D2): Camunda 7's open user tasks per element (#941, the
 * owner's call 3 of 2026-12-12), over c7-core's recorded status world (`C7_STATUS_SCREENS` on
 * Operaton 2.1.5, whose APR-139-1 waits with three items at pulse-status-approval's multi-instance
 * user task while the body's root incident holds APR-139-2's token there) served on loopback and
 * read over the server's own SDK wire at the recording's instant. `engine_activity_counts` and the
 * process flow's "Running" count the same at each element, and the open user tasks they state are
 * the model's task list's rows at that element (element-tasks.test-support.ts), whose rows the task
 * list's numbers test holds to the user task waits of each instance's screen
 * (screens/task-list-data.numbers.test.ts).
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import { C7_STATUS_SCREENS, C7_STATUS_WORLD } from "@miragon/pulse-c7-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ClusterRead } from "../lib/core-adapter/c8-activity-counts.test-support.js"
import {
  holdElementTasks,
  readElementTasks,
} from "../lib/core-adapter/element-tasks.test-support.js"
import { STATUS_TASK_LISTS } from "../lib/core-adapter/status-screens.test-support.js"
import { engineModule } from "../module.js"
import { feedPayload } from "../tools/test-support/feed-payload.js"

const served: RecordedEngine[] = []

afterEach(async () => {
  vi.useRealTimers()
  await Promise.all(served.splice(0).map((engine) => engine.close()))
})

/** The module over the recorded status world, at its instant: its reads, and what it asked unanswered. */
async function bootStatusWorld() {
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
}

describe("Camunda 7's open user tasks per element over its recorded status world", () => {
  it("are the task list's on the tool and on Running, the multi-instance user task's three items", async () => {
    const { read, unanswered } = await bootStatusWorld()

    const stated = holdElementTasks(await readElementTasks(read, STATUS_TASK_LISTS))

    expect(stated).toEqual({ [C7_STATUS_WORLD.multiInstanceElement]: 3 })
    expect(unanswered()).toEqual([])
  })
})
