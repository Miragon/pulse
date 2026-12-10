import { expect, test, type Page } from "@playwright/test"
import { ENGINE_CONTROL_ENV, HEALTHY_ENGINE } from "./engines.js"
import { ORDER_INSTANCE, type RecordedWrite } from "./order-instance.js"

/**
 * W7 (c) of #842 in the BUILT bundle, behind the host simulation: the cockpit's cancel is a
 * destructive write, so its first call answers a plan and sends nothing; once the person confirmed
 * in the dialog, the view sends the call with the plan's token, and only that one reaches the stub
 * engine. Runs on the `engine:admin` deployment (`HOST_SIM_ADMIN_URL`) against the stub's order
 * instance (`order-instance.ts`), which answers a cancel and stays as it was.
 */

const RENDER_TOOL = "engine_open_cockpit"
const CANCEL = "engine_delete_process_instance"

interface HostLog {
  toolCalls: { name: string; arguments: Record<string, unknown> }[]
  errors: string[]
}

async function hostLog(page: Page): Promise<HostLog> {
  return await page.evaluate(() => (window as unknown as { __hostLog: HostLog }).__hostLog)
}

/** The cancels the stub engine took of the order instance. */
async function engineCancels(): Promise<RecordedWrite[]> {
  const control = process.env[ENGINE_CONTROL_ENV]
  if (!control)
    throw new Error(`${ENGINE_CONTROL_ENV} is unset. Run via \`playwright test -c test-host\``)
  const writes = (await (await fetch(`${control}/__control/writes`)).json()) as RecordedWrite[]
  return writes.filter(
    (write) =>
      write.method === "DELETE" && write.path === `/engine-rest/process-instance/${ORDER_INSTANCE}`,
  )
}

test("the cockpit's cancel sends its plan's call, then, once confirmed, the one with its token", async ({
  page,
}) => {
  const base = process.env.HOST_SIM_ADMIN_URL
  if (!base) throw new Error("HOST_SIM_ADMIN_URL is unset. Run via `playwright test -c test-host`")
  const before = (await engineCancels()).length
  const args = {
    engine: HEALTHY_ENGINE,
    view: "instance-detail",
    processInstanceId: ORDER_INSTANCE,
  }
  await page.goto(
    `${base}/?${new URLSearchParams({ tool: RENDER_TOOL, args: JSON.stringify(args) }).toString()}`,
  )
  const app = page.frameLocator("#app")

  await app.getByRole("button", { name: "Cancel instance" }).click({ timeout: 15_000 })
  const dialog = app.getByRole("alertdialog")
  await expect(dialog).toContainText("ORD-7")
  // Asked, not yet confirmed: the tool was not called at all.
  expect((await hostLog(page)).toolCalls.filter(({ name }) => name === CANCEL)).toEqual([])

  await dialog.getByRole("button", { name: "Cancel instance" }).click()
  await expect(app.getByText("Instance ORD-7 cancelled").first()).toBeVisible()
  const calls = (await hostLog(page)).toolCalls.filter(({ name }) => name === CANCEL)
  expect(calls.map(({ arguments: sent }) => sent)).toEqual([
    { processInstanceId: ORDER_INSTANCE, engine: HEALTHY_ENGINE },
    {
      processInstanceId: ORDER_INSTANCE,
      engine: HEALTHY_ENGINE,
      planToken: expect.stringMatching(/^v1\./),
    },
  ])
  await expect.poll(async () => (await engineCancels()).length).toBe(before + 1)
  expect((await hostLog(page)).errors).toEqual([])
})
