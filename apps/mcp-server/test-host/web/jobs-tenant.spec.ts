import { expect, test, type Page } from "@playwright/test"
import { TENANT_ENGINE } from "../engines.js"
import { JOBS_IN, TENANT, TENANT_KEY } from "../tenant-engine.js"
import { collectErrors, originOf, recordCalls, signIn, type PageCall } from "./web-sim.js"

/**
 * The jobs of a process whose key is in other tenants too (owner decision 2026-12-11), on the
 * `tenants` deployment over the stub's tenant engine (tenant-engine.ts: "Print label" without a
 * tenant and in north, three jobs in none and two in north, one of each without retries): the
 * jobs address names their tenant beside their process, `tenant=north` the jobs in north and
 * `tenant=` those in none, and the page reads it on a load and a reload, so the list reopens
 * narrowed as it was, the cockpit started with the tenant (`onlyTenant`), never the key's jobs in
 * every tenant nor the tool's refusal of an argument it did not take. The scope a reader picks
 * keeps the tenant in the address it writes, and a reload keeps both. The cockpit's query the page
 * wrote for the jobs in a tenant before (0.35.0 to 0.40.0) opens them at their address until 0.42.0.
 */

const JOBS = `/app/engines/${TENANT_ENGINE}/jobs?process=${TENANT_KEY}`

const heading = (page: Page) => page.getByRole("heading", { level: 1 })
const jobRows = (page: Page) =>
  page
    .getByRole("region", { name: "Jobs", exact: true })
    .getByRole("row", { name: /^Job at Print label, instance / })
const scope = (page: Page, name: RegExp) =>
  page.getByRole("radiogroup", { name: "Show jobs" }).getByRole("radio", { name })

/** Where the page is: its path and query. */
const here = (page: Page) => {
  const url = new URL(page.url())
  return `${url.pathname}${url.search}`
}

/** The arguments of the page's starts of the cockpit, in order. */
const starts = (calls: readonly PageCall[]) =>
  calls.filter((call) => call.name === "engine_open_cockpit").map((call) => call.arguments)

/** The page shows `rows` jobs at `url`, `all` in the scope All, one of them without retries. */
async function showsJobs(page: Page, url: string, rows: number, all = rows) {
  await expect(heading(page)).toHaveText(`${TENANT_ENGINE} · Jobs`, { timeout: 15_000 })
  await expect(jobRows(page)).toHaveCount(rows, { timeout: 15_000 })
  await expect(scope(page, /^All/)).toContainText(String(all))
  await expect(scope(page, /^Without retries/)).toContainText("1")
  expect(here(page)).toBe(url)
}

const ARGS = { view: "jobs", engine: TENANT_ENGINE, processDefinitionKey: TENANT_KEY }

test.describe("the jobs of a process in one tenant", () => {
  for (const [what, tenant, onlyTenant, count] of [
    ["in a tenant", TENANT, TENANT, JOBS_IN.north],
    ["in no tenant", "", null, JOBS_IN.none],
  ] as const) {
    test(`${what} reopen narrowed after a reload, the scope a reader picks too`, async ({
      page,
    }) => {
      const errors = collectErrors(page)
      const calls = recordCalls(page)
      const url = `${JOBS}&tenant=${tenant}`
      await signIn(page, url, { deployment: "tenants" })
      await showsJobs(page, url, count)
      await page.reload()
      await showsJobs(page, url, count)
      expect(starts(calls)).toEqual([
        { ...ARGS, onlyTenant },
        { ...ARGS, onlyTenant },
      ])
      // The jobs without retries of the same tenant: the address the page writes keeps it.
      await scope(page, /^Without retries/).click()
      const failed = `${url}&failed=true`
      await showsJobs(page, failed, 1, count)
      await page.reload()
      await showsJobs(page, failed, 1, count)
      expect(starts(calls).at(-1)).toEqual({ ...ARGS, onlyTenant, failedOnly: true })
      expect(errors).toEqual([])
    })
  }

  test("spans every tenant of the key without a tenant in the address", async ({ page }) => {
    await signIn(page, JOBS, { deployment: "tenants" })
    await expect(heading(page)).toHaveText(`${TENANT_ENGINE} · Jobs`, { timeout: 15_000 })
    await expect(jobRows(page)).toHaveCount(JOBS_IN.every)
    await expect(scope(page, /^Without retries/)).toContainText("2")
    expect(here(page)).toBe(JOBS)
  })

  test("in a tenant open from the cockpit's query the page wrote before, at their address", async ({
    page,
  }) => {
    await signIn(page, JOBS, { deployment: "tenants" })
    await expect(jobRows(page)).toHaveCount(JOBS_IN.every, { timeout: 15_000 })
    const errors = collectErrors(page)
    const calls = recordCalls(page)
    const url = `${JOBS}&tenant=${TENANT}`
    const old = `/app/cockpit?view=jobs&engine=${TENANT_ENGINE}&processDefinitionKey=${TENANT_KEY}&onlyTenant=${TENANT}`
    await page.goto(`${originOf("tenants")}${old}`)
    await showsJobs(page, url, JOBS_IN.north)
    await page.reload()
    await showsJobs(page, url, JOBS_IN.north)
    const onlyTenant = TENANT
    expect(starts(calls)).toEqual([
      { ...ARGS, onlyTenant },
      { ...ARGS, onlyTenant },
    ])
    expect(errors).toEqual([])
  })
})
