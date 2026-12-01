/**
 * A process's counts per element on a real Camunda 8 cluster (#767, slice B2), the check
 * c8-runtime.engine.test.ts runs on its seeded world through the model tool
 * `engine_activity_counts`: per element the badges the web app's process screen draws for each
 * version, summed over the versions (D2), the newest incident raised at an element the one the
 * cluster's search of the process lists first there, and null for what the engine contract does not
 * hold. pulse-order's two versions sum ORD-1001 and ORD-2001 at their review and ORD-1002's failed
 * charge; pulse-dispatch's call activity holds the incident of the instance DSP-3001 called apart,
 * its message the called process's and so unread here. The suite reads, never writes, so the reads
 * it compares are of the same world.
 */

import { BpmnProcessId, type ProcessRuntime } from "@miragon/pulse-engine-core"
import { WORLD_ELEMENT, WORLD_PROCESS } from "@miragon/pulse-engine-core/testing"
import type { ProcessScreenData } from "@miragon/pulse-screens"
import { expect } from "vitest"
import type { ActivityCountsData } from "../../data/activity-counts-data.js"
import { ENGINE_ACTIVITY_COUNTS, ENGINE_SCREEN_PROCESS_DATA } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import { boundFailureText } from "../mcp/failure-text.js"

/** A tool or feed of the suite's server on its cluster, its decoded result for `args`. */
export type ClusterRead = <Data>(name: string, args: Record<string, unknown>) => Promise<Data>

/** The tool's call on the suite's server, decoded. */
export const clusterReadOf =
  (call: (name: string, args: Record<string, unknown>) => Promise<unknown>, engine: string) =>
  async <Data>(name: string, args: Record<string, unknown>): Promise<Data> =>
    feedPayload<Data>(await call(name, { engine, ...args }))

type Figures = Record<string, readonly [number, number, number | null]>

/** Each version's process screen of `process`, its badges summed per element. */
async function screensSummed(read: ClusterRead, process: string): Promise<Figures> {
  const latest = await read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, { process })
  const screens = await Promise.all(
    latest.versions.map(({ definition }) =>
      read<ProcessScreenData>(ENGINE_SCREEN_PROCESS_DATA, { process, version: definition.version }),
    ),
  )
  const figures: Record<string, [number, number, number | null]> = {}
  for (const badge of screens.flatMap(({ badges }) => badges)) {
    const [running, held, apart] = figures[badge.elementId] ?? [0, 0, 0]
    const called = badge.incidentsInCalledInstances
    // An undivided badge holds every incident together, its split unknown (engine-core's rule).
    figures[badge.elementId] =
      apart !== null && called !== null
        ? [running + badge.running, held + badge.incidents, apart + called]
        : [running + badge.running, held + badge.incidents + (apart ?? 0) + (called ?? 0), null]
  }
  return figures
}

const figuresOf = ({ activities }: ActivityCountsData): Figures =>
  Object.fromEntries(
    activities.map((row) => [
      row.activityId,
      [row.running, row.incidents, row.incidentsInCalledInstances] as const,
    ]),
  )

/** The counts of `process` on the cluster, held to its process screens and to what it leaves null. */
async function countsOf(read: ClusterRead, process: string): Promise<ActivityCountsData> {
  const counts = await read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, {
    processDefinitionKey: process,
  })
  expect(figuresOf(counts), process).toStrictEqual(await screensSummed(read, process))
  for (const row of counts.activities) {
    expect(row, `${process} ${row.activityId}`).toMatchObject({
      openTasks: null,
      oldestOpenTask: null,
      failedJobs: null,
      latestIncidentInCalledInstances: null,
    })
  }
  return counts
}

/** The check: pulse-order's counts over both versions and one, pulse-dispatch's call activity. */
export async function clusterCountsPerElement(
  read: ClusterRead,
  runtime: ProcessRuntime,
): Promise<void> {
  const order = await countsOf(read, WORLD_PROCESS.order)
  expect(order).toMatchObject({ version: 2, versionsCounted: 2 })
  expect(order).not.toHaveProperty("tenants")
  const charge = order.activities.find(
    ({ activityId }) => activityId === WORLD_ELEMENT.chargePayment,
  )
  const { items } = await runtime.searchIncidents(
    { bpmnProcessId: BpmnProcessId(WORLD_PROCESS.order) },
    { limit: 200 },
  )
  const newest = items.find(({ elementId }) => elementId === WORLD_ELEMENT.chargePayment)
  expect(newest).toBeDefined()
  expect(charge?.latestIncident).toStrictEqual({
    message: boundFailureText(newest?.message ?? ""),
    at: newest?.createdAt,
  })
  const first = await read<ActivityCountsData>(ENGINE_ACTIVITY_COUNTS, {
    processDefinitionKey: WORLD_PROCESS.order,
    version: 1,
  })
  expect(first).toMatchObject({ version: 1, versionsCounted: 1 })
  const dispatch = await countsOf(read, WORLD_PROCESS.dispatch)
  const call = dispatch.activities.find(
    ({ activityId }) => activityId === WORLD_ELEMENT.printShippingLabel,
  )
  expect(call).toMatchObject({ incidents: 0, incidentsInCalledInstances: 1, latestIncident: null })
}
