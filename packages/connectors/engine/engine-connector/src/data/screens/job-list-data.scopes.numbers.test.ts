/**
 * The same numbers on every surface (D2): the model's jobs screen narrowed to an element
 * (`activityId`) and to an instance (`processInstanceId`, #941) lists and counts the jobs the
 * process's own list holds there and, at an element, the jobs without retries
 * `engine_activity_counts` counts there, on both dialects, over answers recorded by their scripts:
 * a cluster's (c8-core's `C8_STATUS_ENGINE`, the kit's world on camunda/camunda:8.10.9, its two
 * jobs without retries at pulse-order's charge and pulse-label's render) and Camunda 7's status
 * world (c7-core's `C7_STATUS_SCREENS` on Operaton 2.1.5, whose approval's job fails at the
 * multi-instance body of the activity its element list and its counts name, and whose label in
 * pulse-north fails at its render), each served on loopback and read over the server's own wire at
 * the recording's instant (job-scopes.test-support.ts names the lists). The cockpit's jobs view
 * takes neither filter, so the process's list, held to the view in job-list-data.numbers.test.ts,
 * stands in for it.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import { C7_STATUS_SCREENS } from "@miragon/pulse-c7-core/testing"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ClusterRead } from "../../lib/core-adapter/c8-activity-counts.test-support.js"
import {
  CLUSTER_JOB_SCOPES,
  holdJobScopes,
  type JobScopesAsked,
  readJobScopes,
} from "../../lib/core-adapter/job-scopes.test-support.js"
import { STATUS_JOB_SCOPES } from "../../lib/core-adapter/status-screens.test-support.js"
import { engineModule } from "../../module.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import {
  bootRecordedCluster,
  closeRecordedClusters,
} from "../contract/recorded-cluster.test-support.js"

const served: RecordedEngine[] = []

afterEach(async () => {
  await closeRecordedClusters()
  await Promise.all(served.splice(0).map((engine) => engine.close()))
})

/** A dialect's recorded answers, read through the module over the server's own wire. */
interface Recorded {
  readonly asked: readonly JobScopesAsked[]
  readonly boot: () => Promise<{
    readonly read: ClusterRead
    readonly unanswered: () => readonly unknown[]
  }>
}

/** Camunda 7's status world, its engine at history level FULL. */
const STATUS_WORLD: Recorded = {
  asked: STATUS_JOB_SCOPES,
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
  asked: CLUSTER_JOB_SCOPES,
  boot: async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_STATUS_ENGINE.asOf) })
    const { engine, read } = await bootRecordedCluster()
    return { read, unanswered: () => engine.unanswered }
  },
}

describe.each([
  ["Camunda 7's status world, over the SDK wire", STATUS_WORLD],
  ["a cluster of the kit's world, over the server's Camunda 8 wire", CLUSTER],
])("the model's job lists at an element and of an instance over %s", (_name, recorded) => {
  it("lists and counts what the process's list holds there, and at an element what the counts per element count", async () => {
    const { read, unanswered } = await recorded.boot()

    const scopes = await readJobScopes(read, recorded.asked)

    expect(unanswered()).toEqual([])
    for (const scope of scopes) {
      expect(scope.elements.length, scope.asked.processDefinitionKey).toBeGreaterThan(0)
      expect(scope.instances.length, scope.asked.processDefinitionKey).toBeGreaterThan(0)
      holdJobScopes(scope)
    }
  })
})
