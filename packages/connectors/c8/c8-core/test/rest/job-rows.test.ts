import { describe, expect, test } from "vitest"
import { clientWith, page, type SearchBody } from "../support/fake-transport.js"
import { jobRow } from "../support/job-cluster.js"
import { ENDED_AT, STARTED_AT } from "../support/rows.js"

const JOBS = "POST /jobs/search"
const FILTER = { endTime: { $exists: false } }

describe("the cluster's jobs search", () => {
  test("asks by the filter it is given, the fewest retries first, then by key, in a window", async () => {
    const { camunda, client } = clientWith([{ route: JOBS, answer: page([]) }])

    await client.jobs(FILTER, { limit: 50, after: "c1" })

    expect(camunda.bodiesOf(JOBS) as SearchBody[]).toStrictEqual([
      {
        filter: FILTER,
        sort: [
          { field: "retries", order: "ASC" },
          { field: "jobKey", order: "ASC" },
        ],
        page: { limit: 50, after: "c1" },
      },
    ])
  })

  test("reads a row's instance, process, version, tenant, element, message, end and whether it failed with retries left", async () => {
    const row = jobRow("7", {
      state: "FAILED",
      retries: 1,
      hasFailedWithRetriesLeft: true,
      errorMessage: "timeout",
      endTime: ENDED_AT,
    })
    const { client } = clientWith([
      { route: JOBS, answer: page([row], { totalItems: 10_000, hasMoreTotalItems: true }) },
    ])

    expect(await client.jobs(FILTER, { limit: 0 })).toStrictEqual({
      items: [
        {
          key: "7",
          type: "charge-payment",
          state: "FAILED",
          kind: "BPMN_ELEMENT",
          elementInstanceKey: "300",
          retries: 1,
          createdAt: STARTED_AT,
          definitionKey: "100",
          bpmnProcessId: "order",
          tenantId: "<default>",
          elementId: "Charge",
          message: "timeout",
          endedAt: ENDED_AT,
          instanceKey: "200",
          failedWithRetriesLeft: true,
        },
      ],
      total: 10_000,
      capped: true,
    })
  })

  test("reads a row that does not say it failed with retries left as one that did not", async () => {
    const row = jobRow("7", { hasFailedWithRetriesLeft: undefined })
    const { client } = clientWith([{ route: JOBS, answer: page([row]) }])

    const [found] = (await client.jobs(FILTER, { limit: 1 })).items

    expect(found?.failedWithRetriesLeft).toBe(false)
  })

  test.each([
    ["its instance", { processInstanceKey: null }, "processInstanceKey is missing"],
    ["its retries", { retries: null }, "retries is missing"],
    ["retries of another type", { retries: "1" }, "retries is not a number"],
  ])("refuses a row without %s", async (_name, extra, message) => {
    const { client } = clientWith([{ route: JOBS, answer: page([jobRow("7", extra)]) }])

    await expect(client.jobs(FILTER, { limit: 1 })).rejects.toMatchObject({
      name: "UnexpectedAnswerError",
      message,
    })
  })
})
