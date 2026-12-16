/**
 * The cockpit's process of a Camunda 8 cluster where a count of an element's open user tasks fails
 * (#841 U3): its counts per element are an enrichment of the view, and their open user tasks one
 * apart from their other counts, as their jobs without retries are
 * (cluster-process.element-jobs.test.ts), so the view keeps the element statistics, the jobs
 * without retries and the incidents per activity, each row's open user tasks null ("—");
 * `engine_activity_counts`, where they are primary as on Camunda 7, fails the call. An answer
 * without them stays for no one, so the next call counts them again.
 */

import { describe, expect, it } from "vitest"
import { type ProcessRuntime, RuntimeError, type TaskFilter } from "@miragon/pulse-engine-core"
import { worldRuntime } from "../cluster-incidents.test-support.js"
import { ENGINE_ACTIVITY_COUNTS, ENGINE_PROCESS_INCIDENTS_DATA } from "../../tool-names.js"
import { clusterServer } from "../../tools/test-support/cluster-server.js"
import type { ProcessIncidentsData } from "../../view-models.js"

const ORDER = { processDefinitionKey: "pulse-order" }
const REFUSED = new RuntimeError("unreachable", "The cluster is down.")

/** The kit's world as a cluster that refuses each count of open user tasks while `failing.now`. */
function refusingTasks() {
  const failing = { now: true }
  const counted: TaskFilter[] = []
  const world = worldRuntime()
  const runtime = (): ProcessRuntime =>
    worldRuntime({
      countOpenTasks: (filter) => {
        counted.push(filter)
        return failing.now ? Promise.reject(REFUSED) : world.countOpenTasks(filter)
      },
    })
  return { failing, counted, runtime }
}

/** Each row's open user tasks and jobs without retries, by its element. */
const countsOf = (view: ProcessIncidentsData) =>
  Object.fromEntries(
    (view.elements?.activities ?? []).map(({ activityId, openTasks, failedJobs }) => [
      activityId,
      [openTasks, failedJobs],
    ]),
  )

/** The process feed of pulse-order on `server`. */
const processOf = async (server: ReturnType<typeof clusterServer>) =>
  (await server.call(ENGINE_PROCESS_INCIDENTS_DATA, ORDER)) as unknown as ProcessIncidentsData

describe("the process of a Camunda 8 cluster whose count of an element's open user tasks fails", () => {
  it("keeps its counts per element, each row's open user tasks null, where the tool fails", async () => {
    const { failing, counted, runtime } = refusingTasks()
    const server = clusterServer(runtime)

    const view = await processOf(server)
    const tool = await server.result(ENGINE_ACTIVITY_COUNTS, ORDER)

    expect(countsOf(view)).toEqual({
      Activity_ReviewOrder: [null, 0],
      Activity_ChargePayment: [null, 1],
    })
    expect(view.activities).toEqual([
      expect.objectContaining({ activityId: "Activity_ChargePayment" }),
    ])
    expect(tool.isError).toBe(true)
    expect(tool.content.map(({ text }) => text).join("")).toMatch(
      /^\[unreachable\] The cluster is down\./,
    )
    // Neither answer stayed: once the cluster counts again, so does the view.
    failing.now = false
    expect(countsOf(await processOf(server))).toEqual({
      Activity_ReviewOrder: [2, 0],
      Activity_ChargePayment: [0, 1],
    })
    // Each read counts the review and the charge, whose token ORD-1002's incident holds on
    // order@1, a version other than the diagram's (#941): the view, the tool, the view again.
    expect(counted).toHaveLength(6)
  })
})
