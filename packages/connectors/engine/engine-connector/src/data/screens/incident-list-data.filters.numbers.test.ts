/**
 * The model's incident list narrowed by its filters on both dialects (#841, slice M5; D2), over
 * answers recorded by their scripts: a cluster's (c8-core's `C8_STATUS_ENGINE`, the kit's world on
 * camunda/camunda:8.10.9) and Camunda 7's status world (c7-core's `C7_STATUS_SCREENS` on Operaton
 * 2.1.5, whose root incidents include one at a multi-instance body and two in tenants), each
 * served on loopback and read over the server's own wire at the recording's instant. The screen
 * engines (`C8_SCREEN_ENGINE`, `C7_SCREEN_ENGINE`) have no recording script, so the filtered lists
 * joined the status recordings, as the job lists did (job-list-data.numbers.test.ts). Each filtered
 * page is the whole engine's first page's rows that hold its filter (by instance, element, type and
 * time, and all of them in a process), in their order, without processes or a sum; the engine
 * answers every request from the recording, so the filters reached it and the rows are its own,
 * never the server's filtering; and the incident list's feed, asked alike, gives the same page from
 * the floor the tool read it into.
 */

import { afterEach, describe, expect, it, vi } from "vitest"
import type { z } from "zod"
import { C7_STATUS_SCREENS } from "@miragon/pulse-c7-core/testing"
import { C8_STATUS_ENGINE } from "@miragon/pulse-c8-core/testing"
import { type RecordedEngine, startRecordedEngine } from "@miragon/pulse-http/testing/loopback"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import type { ClusterRead } from "../../lib/core-adapter/c8-activity-counts.test-support.js"
import {
  holdIncidentFilters,
  readIncidentFilters,
  screenCallOf,
} from "../../lib/core-adapter/incident-filters.test-support.js"
import { engineModule } from "../../module.js"
import { ENGINE_SCREEN_INCIDENTS_DATA } from "../../tool-names.js"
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
  readonly boot: () => Promise<{
    readonly read: ClusterRead
    readonly seen: () => number
    readonly unanswered: () => readonly unknown[]
  }>
}

/** Camunda 7's status world, its engine at history level FULL. */
const STATUS_WORLD: Recorded = {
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
    return { read, seen: () => engine.seen.length, unanswered: () => engine.unanswered }
  },
}

/** A cluster seeded with the kit's world. */
const CLUSTER: Recorded = {
  boot: async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(C8_STATUS_ENGINE.asOf) })
    const { engine, read } = await bootRecordedCluster()
    return { read, seen: () => engine.seen.length, unanswered: () => engine.unanswered }
  },
}

describe.each([
  ["Camunda 7's status world, over the SDK wire", STATUS_WORLD],
  ["a cluster of the kit's world, over the server's Camunda 8 wire", CLUSTER],
])("the model's incident list narrowed by its filters over %s", (_name, recorded) => {
  it("gives each filter the whole list's rows that hold it, read from the engine", async () => {
    const { read, unanswered } = await recorded.boot()

    const filtered = await readIncidentFilters(screenCallOf(read))

    expect(unanswered()).toEqual([])
    expect(filtered.filtered.length).toBeGreaterThan(5)
    holdIncidentFilters(filtered)
  })

  it("gives the feed asked alike the tool's page, from the floor the tool read it into", async () => {
    const { read, seen } = await recorded.boot()
    const { filtered } = await readIncidentFilters(screenCallOf(read))
    const before = seen()

    for (const { filter, page } of filtered) {
      const { processDefinitionKey, tenantId, ...args } = filter.args
      if (processDefinitionKey !== undefined || tenantId !== undefined) continue
      expect(await read(ENGINE_SCREEN_INCIDENTS_DATA, args), JSON.stringify(args)).toEqual(page)
    }

    expect(seen()).toBe(before)
  })
})
