import { InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { Diagrams } from "../../../src/reading/diagrams.js"
import { InstanceDetailReader } from "../../../src/reading/instance-detail-reader.js"
import type { CamundaClient, JobView, Rows } from "../../../src/rest/index.js"
import { clientWith, matchingIn, page } from "../../support/fake-transport.js"
import { aloneWaiting, detailWith } from "../../support/instance-tree.js"
import { element, incident, job } from "../../support/rows.js"

const JOBS = 1000
const INCIDENTS_THE_DETAIL_LISTS = 200
const READS_OF_EACH_JOB_KEY_FOR_ITS_WAIT_THE_MISSING_JOBS_AND_EACH_INCIDENTS_JOB = 3

function countingJobKeys(client: CamundaClient) {
  let reads = 0
  const counted = (rows: Rows<JobView>): Rows<JobView> => ({
    ...rows,
    items: rows.items.map(
      (row) =>
        new Proxy(row, {
          get(target, property, receiver) {
            if (property === "key") {
              reads += 1
            }
            return Reflect.get(target, property, receiver) as unknown
          },
        }),
    ),
  })
  const counting: CamundaClient = Object.assign(Object.create(client) as CamundaClient, {
    jobsOf: async (instanceKey: string, elementInstanceKeys: readonly string[]) =>
      counted(await client.jobsOf(instanceKey, elementInstanceKeys)),
    jobsByKey: async (jobKeys: readonly string[]) => counted(await client.jobsByKey(jobKeys)),
  })
  return { client: counting, reads: () => reads }
}

describe("the incidents of an instance of many jobs", () => {
  test("find each incident's job by its key, not by a scan of the jobs per incident", async () => {
    const charges = Array.from({ length: JOBS }, (_, n) =>
      element(String(10_000 + n), "Charge", "SERVICE_TASK", { processInstanceKey: "1" }),
    )
    const jobs = charges.map(({ elementInstanceKey }, n) =>
      job(String(50_000 + n), elementInstanceKey, {
        type: `charge-${String(n)}`,
        state: "FAILED",
        retries: n % 4,
      }),
    )
    const lastJobsAScanFromTheFrontReachesLast = jobs.slice(-INCIDENTS_THE_DETAIL_LISTS)
    const incidents = lastJobsAScanFromTheFrontReachesLast.map((row, n) =>
      incident(String(90_000 + n), {
        processInstanceKey: "1",
        elementInstanceKey: row.elementInstanceKey,
        jobKey: row.jobKey,
      }),
    )
    const rest = clientWith(
      aloneWaiting({ active: charges, jobs: matchingIn(jobs), incidents: page(incidents) }),
    ).client
    const { client, reads } = countingJobKeys(rest)
    const reader = new InstanceDetailReader(client, new Diagrams(client))

    const detail = await reader.read(InstanceId("1"))

    expect(
      detail?.incidents.map(({ id, job: ofIncident, retriesLeft }) => [
        id,
        ofIncident?.id,
        ofIncident?.type,
        retriesLeft,
      ]),
    ).toEqual(
      lastJobsAScanFromTheFrontReachesLast.map((row, n) => [
        incidents[n]?.incidentKey,
        row.jobKey,
        row.type,
        row.retries,
      ]),
    )
    expect(reads()).toBe(
      JOBS * READS_OF_EACH_JOB_KEY_FOR_ITS_WAIT_THE_MISSING_JOBS_AND_EACH_INCIDENTS_JOB,
    )
  })

  test("take the first row of a job the cluster lists twice, as a search from the front did", async () => {
    const charge = element("10", "Charge", "SERVICE_TASK", { processInstanceKey: "1" })
    const { reader } = detailWith(
      aloneWaiting({
        active: [charge],
        jobs: page([
          job("50", "10", { state: "FAILED", retries: 1 }),
          job("50", "10", { state: "FAILED", retries: 0 }),
        ]),
        incidents: page([
          incident("90", { processInstanceKey: "1", elementInstanceKey: "10", jobKey: "50" }),
        ]),
      }),
    )

    const detail = await reader.read(InstanceId("1"))

    expect(detail?.incidents.map(({ id, retriesLeft }) => [id, retriesLeft])).toEqual([["90", 1]])
  })
})
