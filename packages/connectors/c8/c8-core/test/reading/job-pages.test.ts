import type { Page, PageRequest } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { JobSummary } from "@miragon/pulse-engine-core"
import type { JobFilter } from "../../src/model/jobs.js"
import { DefinitionRefsCache } from "../../src/reading/definition-refs-cache.js"
import { JobSearch } from "../../src/reading/job-search.js"
import { clientWith, problem, type SearchBody } from "../support/fake-transport.js"
import { type JobRow, jobRow, jobSearchOver } from "../support/job-cluster.js"
import { definition } from "../support/rows.js"

const JOBS = "POST /jobs/search"
const KNOWN = "100"
const GONE = "404"
const NONE = "none"

function rowOf(index: number, version: string): JobRow {
  const named =
    version === NONE
      ? { processDefinitionKey: null, processDefinitionId: null }
      : { processDefinitionKey: version }
  return jobRow(String(index + 1), { retries: 0, ...named })
}

function searchOver(versions: readonly string[], counted?: number) {
  const rows = versions.map((version, index) => rowOf(index, version))
  const { camunda, client } = clientWith([
    { route: JOBS, answer: jobSearchOver(rows, counted) },
    { route: `GET /process-definitions/${KNOWN}`, answer: definition(KNOWN, "order", 4) },
    ...(versions.includes(GONE)
      ? [{ route: `GET /process-definitions/${GONE}`, answer: problem(404, "NOT_FOUND", "gone") }]
      : []),
  ])
  const jobs = new JobSearch(client, new DefinitionRefsCache(client))
  const pages = () => (camunda.bodiesOf(JOBS) as SearchBody[]).map((body) => body.page)
  return { jobs, pages }
}

async function walk(
  jobs: JobSearch,
  limit: number,
  filter: JobFilter = {},
): Promise<Page<JobSummary>[]> {
  const pages: Page<JobSummary>[] = []
  let request: PageRequest = { limit }
  for (;;) {
    const found = await jobs.search(filter, request)
    pages.push(found)
    if (found.next === undefined) {
      return pages
    }
    request = { limit, after: found.next }
  }
}

const idsOf = (pages: readonly Page<JobSummary>[]) =>
  pages.map((found) => found.items.map(({ id }) => id))

describe("the pages of the jobs search", () => {
  test("leave out a job whose version is gone or that names none, filled from the next pages by the cluster's cursor", async () => {
    const { jobs, pages } = searchOver([KNOWN, GONE, NONE, KNOWN, KNOWN])

    const found = await walk(jobs, 2)

    expect(idsOf(found)).toEqual([["1", "4"], ["5"]])
    expect(found.map(({ next }) => next)).toEqual(["4:4", undefined])
    expect(pages()).toEqual([
      { limit: 2 },
      { limit: 1, after: "2" },
      { limit: 1, after: "3" },
      { limit: 2, after: "4" },
    ])
  })

  test("count the jobs they leave out, as the cluster counts them", async () => {
    const { jobs } = searchOver([KNOWN, GONE, NONE])

    expect(await jobs.count({ withoutRetries: true })).toStrictEqual({ count: 3 })
    expect(idsOf(await walk(jobs, 10, { withoutRetries: true }))).toEqual([["1"]])
  })

  test("go on past a count the cluster stopped, which is a lower bound", async () => {
    const { jobs, pages } = searchOver([KNOWN, KNOWN, KNOWN, KNOWN, KNOWN], 3)

    expect(await jobs.count({})).toStrictEqual({ count: 3, atLeast: true })
    expect(idsOf(await walk(jobs, 2))).toEqual([["1", "2"], ["3", "4"], ["5"]])
    expect(pages().slice(-3)).toEqual([
      { limit: 2 },
      { limit: 2, after: "2" },
      { limit: 2, after: "4" },
    ])
  })

  test("fail in words past 100 jobs it cannot name for one page, searching no more", async () => {
    const gone = Array.from({ length: 101 }, () => GONE)
    const { jobs, pages } = searchOver([KNOWN, ...gone, KNOWN, KNOWN])

    await expect(jobs.search({}, { limit: 2 })).rejects.toThrow(
      "The cluster lists more than 100 open jobs that name no version it answers before a page fills, more than Pulse skips for one page.",
    )
    expect(pages()).toHaveLength(101)
  })
})
