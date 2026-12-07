/**
 * The cockpit's process of a Camunda 8 cluster where a count of an element's jobs without retries
 * fails (#841 J6): its counts per element are an enrichment of the view, and their jobs without
 * retries one apart from their other counts, so the view keeps the element statistics (the
 * diagram's badges, the values per activity, the incidents per activity and the affected
 * activities), each row's jobs without retries null ("—"), as it did before the elements counted
 * them; `engine_activity_counts`, where they are primary as on Camunda 7, fails the call. The two
 * share one read on the answer's floor, each judging its failure by its own rule, and an answer
 * without them stays for no one, so the next call counts them again.
 */

import { describe, expect, it } from "vitest"
import { type JobFilter, type ProcessRuntime, RuntimeError } from "@miragon/pulse-engine-core"
import { clusterOf, worldRuntime } from "../cluster-incidents.test-support.js"
import { ENGINE_ACTIVITY_COUNTS, ENGINE_PROCESS_INCIDENTS_DATA } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { ProcessIncidentsData } from "../../view-models.js"
import { buildContractActivityCounts } from "./activity-counts.js"

const ORDER = { processDefinitionKey: "pulse-order" }
const REFUSED = new RuntimeError("unreachable", "The cluster is down.")

/**
 * The kit's world as a cluster that refuses each count of an element's jobs while `failing.now`
 * says so, every such count it was asked in `counted`; the process's own count still answers.
 */
function refusingElements() {
  const failing = { now: true }
  const counted: JobFilter[] = []
  const world = worldRuntime()
  const runtime = (): ProcessRuntime =>
    worldRuntime({
      countJobs: (filter) => {
        if (filter.elementId === undefined) return world.countJobs(filter)
        counted.push(filter)
        return failing.now ? Promise.reject(REFUSED) : world.countJobs(filter)
      },
    })
  return { failing, counted, runtime }
}

/** A row of the counts per element, the tool's or the view's. */
interface Row {
  readonly activityId: string
  readonly failedJobs: number | null
}

/** Each row's jobs without retries, by its element. */
const jobsOf = (activities: readonly Row[] = []) =>
  Object.fromEntries(activities.map(({ activityId, failedJobs }) => [activityId, failedJobs]))

/** The process feed of pulse-order on `server`. */
const processOf = async (server: ReturnType<typeof clusterServer>) =>
  (await server.call(ENGINE_PROCESS_INCIDENTS_DATA, ORDER)) as unknown as ProcessIncidentsData

describe("the process of a Camunda 8 cluster whose count of an element's jobs fails", () => {
  it("keeps its counts per element and incidents per activity, each row's jobs null, where the tool fails", async () => {
    const { failing, counted, runtime } = refusingElements()
    const server = clusterServer(runtime)

    const view = await processOf(server)
    const tool = await server.result(ENGINE_ACTIVITY_COUNTS, ORDER)

    expect(view.elements).not.toBeNull()
    expect(jobsOf(view.elements?.activities)).toEqual({
      Activity_ReviewOrder: null,
      Activity_ChargePayment: null,
    })
    expect(view.elements?.activities).toContainEqual(
      expect.objectContaining({ activityId: "Activity_ChargePayment", incidents: 1 }),
    )
    expect(view.activities).toEqual([
      expect.objectContaining({ activityId: "Activity_ChargePayment" }),
    ])
    expect(view).toMatchObject({
      failedJobs: 1,
      affectedActivityCount: 1,
      affectedDiagramActivityCount: 1,
    })
    expect(tool.isError).toBe(true)
    expect(tool.content.map(({ text }) => text).join("")).toMatch(
      /^\[unreachable\] The cluster is down\./,
    )
    // Neither answer stayed: once the cluster counts again, so does the view.
    failing.now = false
    const again = await processOf(server)
    expect(jobsOf(again.elements?.activities)).toEqual({
      Activity_ReviewOrder: 0,
      Activity_ChargePayment: 1,
    })
    expect(counted).toHaveLength(3)
  })

  it("shares one read with the tool, which fails by the count's failure while the view keeps its rows", async () => {
    const { counted, runtime } = refusingElements()
    const { engine } = clusterOf(runtime)

    const [tool, view] = await Promise.allSettled([
      buildContractActivityCounts(engine, ORDER),
      buildContractActivityCounts(engine, ORDER, { counts: "enrichment" }),
    ])

    expect(tool).toEqual({ status: "rejected", reason: REFUSED })
    expect(view.status === "fulfilled" && jobsOf(view.value.activities)).toEqual({
      Activity_ReviewOrder: null,
      Activity_ChargePayment: null,
    })
    expect(counted).toHaveLength(1)
  })
})
