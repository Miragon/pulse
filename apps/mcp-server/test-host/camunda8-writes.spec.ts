import { expect, test, type FrameLocator, type Page } from "@playwright/test"
import { c8Requests, FAILED_JOB_KEY, FAILED_ORDER_KEY, INCIDENT_KEY } from "./c8-engine.js"
import { expectAxeClean, hostLog, openCockpit } from "./c8-host.js"
import {
  C8_ENGINE,
  C8_WRITABLE_ENGINE,
  C8_WRITES_ADMIN_HOST_ENV,
  C8_WRITES_CONTROL_ENV,
  C8_WRITES_HOST_ENV,
} from "./engines.js"

/**
 * The retry of a cluster's incident in the chat's cockpit of the BUILT bundle (#842 S6): on the
 * deployment under OAuth whose cluster's profile says `"readOnly": false` (global-setup.ts), the
 * instance's incident of a job without retries offers Retry, which asks first, naming the incident,
 * its instance and the engine, and then runs `engine_retry_incident` through the host: the loopback
 * cluster of its own takes the job's retries and the incident's resolution, in that order, and its
 * toast says the outcome once. The cluster still reads the incident open after the write, as its
 * search shows a write late: the row read again keeps the retry scheduled and offers no second one.
 * The same instance on the read-only profile of the other deployment offers none.
 *
 * Its variables' edit there (#842 S9) asks first, naming the variable and its new value, then runs
 * `engine_change_variable`: the cluster takes the variable in the instance's own scope with every
 * digit of a number past 2^53, and the row keeps the saved value while the cluster still reads
 * the old one. The read-only profile offers no edit.
 *
 * Its cancel (#842 S8), on the same cluster's deployment under `engine:admin`, asks first with a
 * reason, then sends `engine_cancel_process_instance`'s plan and the call with its token: the
 * cluster reads the instance, then takes its cancellation with a reference, and the bar keeps the
 * cancelled state while the cluster still reads the instance running. Under `operations` and on the
 * read-only profile no Cancel shows.
 */

test.describe.configure({ mode: "default" })

function envOf(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} is unset. Run via \`playwright test -c test-host\``)
  return value
}

const INSTANCE_ARGS = { view: "instance-detail", processInstanceId: FAILED_ORDER_KEY }
/** A number past 2^53, which reaches the cluster with every digit. */
const BEYOND_2_53 = "9007199254740993"

/** What the writable deployment's cluster was asked, as `METHOD target`. */
const asked = () => c8Requests(envOf(C8_WRITES_CONTROL_ENV))

/** The cockpit on the writable cluster's instance with the incident, in a host that writes. */
async function writableInstance(page: Page, host = C8_WRITES_HOST_ENV): Promise<FrameLocator> {
  const query = new URLSearchParams({
    tool: "engine_open_cockpit",
    args: JSON.stringify({ ...INSTANCE_ARGS, engine: C8_WRITABLE_ENGINE }),
    structuredContent: "keep",
    resultDelayMs: "0",
    theme: "light",
    locale: "en-US",
    width: "960",
    maxHeight: "2000",
  })
  await page.goto(`${envOf(host)}/?${query.toString()}`)
  return page.frameLocator("#app")
}

/** The instance's incidents tab and its incident's row, at "Charge payment". */
async function incidentRow(app: FrameLocator) {
  await expect(app.getByRole("heading", { level: 1, name: /ORD-7001/ })).toBeVisible({
    timeout: 15_000,
  })
  await app.getByRole("tab", { name: /^Incidents/ }).click()
  return app.getByRole("row", { name: /Charge payment/ })
}

test.describe("the retry of a cluster's incident in the chat's cockpit", () => {
  test("asks first, then the cluster takes the job's retries and the incident's resolution", async ({
    page,
  }) => {
    const app = await writableInstance(page)
    const row = await incidentRow(app)
    await row.getByRole("button", { name: /^Retry \(/ }).click()
    const dialog = app.getByRole("alertdialog")
    await expect(dialog.getByText("Retry this incident?")).toBeVisible()
    for (const line of [`Incident${INCIDENT_KEY}`, "Business keyORD-7001", "Enginec8-writable"]) {
      await expect(dialog).toContainText(line)
    }
    await expectAxeClean(page, `the retry's confirmation on ${C8_WRITABLE_ENGINE}`)
    const reads = async () =>
      (await hostLog(page)).toolCalls.filter(({ name }) => name === "engine_instance_detail_data")
        .length
    const readBefore = await reads()
    await dialog.getByRole("button", { name: "Retry", exact: true }).click()

    const toast = app.locator('[data-slot="toast-viewport"]')
    await expect(toast).toContainText(
      "Incident in instance ORD-7001 retried. The cluster's lists show it a few seconds later.",
    )
    await expect(dialog).toHaveCount(0)
    const sent = await asked()
    const writes = sent.filter((line) => line.startsWith("PATCH ") || line.endsWith("/resolution"))
    expect(writes).toEqual([
      `PATCH /v2/jobs/${FAILED_JOB_KEY}`,
      `POST /v2/incidents/${INCIDENT_KEY}/resolution`,
    ])
    // The incident is read first, after the writes nothing is sent again.
    const read = sent.lastIndexOf(`GET /v2/incidents/${INCIDENT_KEY}`)
    expect(read).toBeGreaterThanOrEqual(0)
    expect(read).toBeLessThan(sent.indexOf(`PATCH /v2/jobs/${FAILED_JOB_KEY}`))
    const retried = (await hostLog(page)).toolCalls.filter(
      ({ name }) => name === "engine_retry_incident",
    )
    expect(retried.map(({ arguments: args }) => args)).toEqual([
      { incidentId: INCIDENT_KEY, engine: C8_WRITABLE_ENGINE },
    ])
    // Focus stays in the view, never on the page's body.
    const focused = await app.locator(":focus").count()
    expect(focused).toBe(1)
    // Read again, the incident is still open on the cluster: its row keeps the retry scheduled.
    await expect.poll(reads).toBeGreaterThan(readBefore)
    await expect(row).toContainText("Retry scheduled")
    await expect(row.getByRole("button", { name: /^Retry/ })).toHaveCount(0)
  })

  test("offers no retry and no variable's edit on the same instance where the cluster's profile is read-only", async ({
    page,
  }) => {
    const app = await openCockpit(page, { args: { ...INSTANCE_ARGS, engine: C8_ENGINE } })
    const row = await incidentRow(app)
    await expect(row).toBeVisible()
    await expect(app.getByRole("button", { name: /^Find cause in chat/ })).toBeVisible()
    await expect(row.getByRole("button", { name: /^Retry/ })).toHaveCount(0)
    await app.getByRole("tab", { name: /^Variables/ }).click()
    await expect(app.getByRole("row", { name: /^amount / })).toBeVisible()
    await expect(app.getByRole("button", { name: /^Edit / })).toHaveCount(0)
    await expect(app.getByRole("button", { name: "Cancel instance" })).toHaveCount(0)
    expect((await hostLog(page)).toolCalls.map(({ name }) => name)).toContain(
      "engine_widget_actions_data",
    )
  })
})

test.describe("a variable's edit of a cluster's instance in the chat's cockpit", () => {
  test("asks first, then the cluster takes the variable in the instance's own scope, every digit kept", async ({
    page,
  }) => {
    const app = await writableInstance(page)
    await expect(app.getByRole("heading", { level: 1, name: /ORD-7001/ })).toBeVisible({
      timeout: 15_000,
    })
    await app.getByRole("tab", { name: /^Variables/ }).click()
    const row = app.getByRole("row", { name: /^amount / })
    await row.getByRole("button", { name: "Edit amount" }).click()
    await app.getByRole("textbox", { name: "Value of amount" }).fill(BEYOND_2_53)
    await app.getByRole("button", { name: "Save amount" }).click()
    const dialog = app.getByRole("alertdialog")
    await expect(dialog.getByText("Change variable amount?")).toBeVisible()
    for (const line of ["Variableamount", `New value${BEYOND_2_53}`, "Enginec8-writable"]) {
      await expect(dialog).toContainText(line)
    }
    await expectAxeClean(page, `a variable's confirmation on ${C8_WRITABLE_ENGINE}`)
    await dialog.getByRole("button", { name: "Change variable" }).click()

    await expect(app.locator('[data-slot="toast-viewport"]')).toContainText(
      "Variable amount saved. The cluster's lists show it a few seconds later.",
    )
    await expect(dialog).toHaveCount(0)
    const put = (await asked()).filter((line) => line.startsWith("PUT "))
    expect(put).toHaveLength(1)
    expect(put[0]).toMatch(
      new RegExp(
        `^PUT /v2/element-instances/${FAILED_ORDER_KEY}/variables ` +
          `\\{"variables":\\{"amount":${BEYOND_2_53}\\},"local":true,"operationReference":[1-9]\\d*\\}$`,
      ),
    )
    const changed = (await hostLog(page)).toolCalls.filter(
      ({ name }) => name === "engine_change_variable",
    )
    expect(changed.map(({ arguments: args }) => args)).toEqual([
      {
        processInstanceId: FAILED_ORDER_KEY,
        variableName: "amount",
        valueJson: BEYOND_2_53,
        engine: C8_WRITABLE_ENGINE,
      },
    ])
    // The cluster still reads 1250 after the write: the row keeps the saved value.
    await expect(row).toContainText(BEYOND_2_53)
    await expect(app.locator(":focus")).toHaveCount(1)
  })
})

test.describe("the cancel of a cluster's instance in the chat's cockpit", () => {
  const CANCELLATION = `POST /v2/process-instances/${FAILED_ORDER_KEY}/cancellation`
  const REASON = "The order was withdrawn."

  test("asks first with a reason, then sends the plan's call and the one with its token, and the cluster takes the cancel", async ({
    page,
  }) => {
    const app = await writableInstance(page, C8_WRITES_ADMIN_HOST_ENV)
    const heading = app.getByRole("heading", { level: 1, name: /ORD-7001/ })
    await expect(heading).toBeVisible({ timeout: 15_000 })
    await app.getByRole("button", { name: "Cancel instance" }).click()
    const dialog = app.getByRole("alertdialog")
    await expect(dialog.getByText("Cancel this process instance?")).toBeVisible()
    for (const line of ["Business keyORD-7001", "Enginec8-writable"]) {
      await expect(dialog).toContainText(line)
    }
    await dialog.getByRole("textbox", { name: "Reason" }).fill(REASON)
    await expectAxeClean(page, `the cancel's confirmation on ${C8_WRITABLE_ENGINE}`)
    const calls = async () =>
      (await hostLog(page)).toolCalls.filter(
        ({ name }) => name === "engine_cancel_process_instance",
      )
    expect(await calls()).toEqual([])
    await dialog.getByRole("button", { name: "Cancel instance" }).click()

    await expect(app.locator('[data-slot="toast-viewport"]')).toContainText(
      "Instance ORD-7001 cancelled. The cluster's lists show it a few seconds later.",
    )
    await expect(dialog).toHaveCount(0)
    const args = { processInstanceId: FAILED_ORDER_KEY, engine: C8_WRITABLE_ENGINE, reason: REASON }
    expect((await calls()).map(({ arguments: sent }) => sent)).toEqual([
      args,
      { ...args, planToken: expect.stringMatching(/^v1\./) as unknown },
    ])
    const sent = await asked()
    const cancelled = sent.filter((line) => line.startsWith(CANCELLATION))
    expect(cancelled).toHaveLength(1)
    expect(cancelled[0]).toMatch(/ \{"operationReference":[1-9]\d*\}$/)
    // The instance is read first: the cluster takes no cancel of an instance it does not hold.
    const before = sent.slice(0, sent.indexOf(cancelled[0] ?? ""))
    expect(before).toContain(`GET /v2/process-instances/${FAILED_ORDER_KEY}`)
    await expect(app.locator(":focus")).toHaveCount(1)
    // The cluster still reads it running: the bar keeps the cancelled state, and no second Cancel.
    await expect(heading).toBeVisible()
    await expect(app.getByText("Cancelled", { exact: true })).toBeVisible()
    await expect(app.getByRole("button", { name: "Cancel instance" })).toHaveCount(0)
  })

  test("offers no cancel under the operations toolset, where the retry runs", async ({ page }) => {
    const app = await writableInstance(page)
    const row = await incidentRow(app)
    await expect(row.getByRole("button", { name: /^Retry \(/ })).toBeVisible()
    await expect(app.getByRole("button", { name: "Cancel instance" })).toHaveCount(0)
  })
})
