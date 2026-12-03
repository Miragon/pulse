import { describe, expect, test } from "vitest"
import { clientWith, pagedByCursor, type SearchBody, searchOf } from "../support/fake-transport.js"
import { job } from "../support/rows.js"

type Job = ReturnType<typeof job>

const keys = (count: number) => Array.from({ length: count }, (_, index) => String(index + 1))

const jobsOf = (elements: readonly string[], each = 1): Job[] =>
  elements.flatMap((element) =>
    Array.from({ length: each }, (_, n) => job(`${element}-${String(n)}`, element)),
  )

function among(jobs: readonly Job[], field: "elementInstanceKey" | "jobKey") {
  return (body: string) => {
    const named = new Set((searchOf(body).filter[field] as { $in: string[] }).$in)
    return pagedByCursor(jobs.filter((row) => named.has(row[field])))(body)
  }
}

const JOBS = "POST /jobs/search"
const pagesOf = (bodies: readonly unknown[]) => (bodies as SearchBody[]).map((body) => body.page)

describe("an instance's jobs", () => {
  test("of 1,000 elements, one job each, end on one short page of 1,001, not three of 500", async () => {
    const elements = keys(1_000)
    const { camunda, client } = clientWith([
      { route: JOBS, answer: among(jobsOf(elements), "elementInstanceKey") },
    ])

    const jobs = await client.jobsOf("7", elements)

    expect([jobs.items.length, jobs.cut]).toEqual([1_000, false])
    expect(pagesOf(camunda.bodiesOf(JOBS))).toEqual([{ limit: 1_001 }])
  })

  test.each([
    [2, 500],
    [499, 500],
    [500, 501],
    [700, 701],
  ])(
    "of %i elements come in a page one row larger than the keys it names, 500 at least",
    async (count, limit) => {
      const elements = keys(count)
      const { camunda, client } = clientWith([
        { route: JOBS, answer: among(jobsOf(elements), "elementInstanceKey") },
      ])

      expect((await client.jobsOf("7", elements)).items).toHaveLength(count)
      expect(pagesOf(camunda.bodiesOf(JOBS))).toEqual([{ limit }])
    },
  )

  test("by 1,000 keys come in one short page of 1,001", async () => {
    const jobs = jobsOf(keys(1_000))
    const { camunda, client } = clientWith([{ route: JOBS, answer: among(jobs, "jobKey") }])

    const found = await client.jobsByKey(jobs.map((row) => row.jobKey))

    expect([found.items.length, found.cut]).toEqual([1_000, false])
    expect(pagesOf(camunda.bodiesOf(JOBS))).toEqual([{ limit: 1_001 }])
  })

  test("of 1,000 elements that hold more than 1,001 come in further pages of 1,001", async () => {
    const elements = keys(1_000)
    const jobs = [
      ...jobsOf(elements),
      ...jobsOf(elements.slice(0, 300)).map((row, n) => ({ ...row, jobKey: `again-${String(n)}` })),
    ]
    const { camunda, client } = clientWith([
      { route: JOBS, answer: among(jobs, "elementInstanceKey") },
    ])

    expect((await client.jobsOf("7", elements)).items).toHaveLength(1_300)
    expect(pagesOf(camunda.bodiesOf(JOBS))).toEqual([
      { limit: 1_001 },
      { limit: 1_001, after: "1001" },
    ])
  })

  test("stop at 10,000 of 1,000 elements and say that they were cut", async () => {
    const elements = keys(1_000)
    const { camunda, client } = clientWith([
      { route: JOBS, answer: among(jobsOf(elements, 11), "elementInstanceKey") },
    ])

    const jobs = await client.jobsOf("7", elements)

    expect([jobs.items.length, jobs.cut]).toEqual([10_000, true])
    const pages = pagesOf(camunda.bodiesOf(JOBS))
    expect(pages).toHaveLength(10)
    expect(Math.max(...pages.map((asked) => asked.limit))).toBe(1_001)
    expect(pages.at(-1)).toEqual({ limit: 992, after: "9009" })
  })
})
