import { expect, test, type FrameLocator, type Locator, type Page } from "@playwright/test"
import { ENGINE_CONTROL_ENV, HEALTHY_ENGINE } from "./engines.js"
import { ORDER_INSTANCE, ORDER_TASK, type RecordedWrite } from "./order-instance.js"

/**
 * #605 in the BUILT bundle, behind host-sim.html's `sandbox="allow-scripts"`: without allow-forms a
 * form's submission is blocked before its event fires, so a view's write that waits for one never
 * goes. The cockpit's variable editor and task form write a Long beyond 2^53 to the stub engine
 * with every digit, as the bytes it got say (`GET /__control/writes`), and refuse a whole number
 * beyond a Long's range at its entry, sending nothing. Runs on the `engine:operations` deployment
 * (`HOST_SIM_OPERATIONS_URL`) against the stub's order instance (`order-instance.ts`), which this
 * scenario owns.
 */

const RENDER_TOOL = "engine_open_cockpit"
/** Written as a JSON number from a double, it would reach the engine as …992. */
const BEYOND_2_53 = "9007199254740993"
/** One past a Long's largest, 2^63 - 1. */
const ABOVE_LONG = "9223372036854775808"
const LONG_RANGE = "-9223372036854775808 to 9223372036854775807"

interface HostLog {
  toolCalls: { name: string; arguments: Record<string, unknown> }[]
  errors: string[]
}

async function hostLog(page: Page): Promise<HostLog> {
  return await page.evaluate(() => (window as unknown as { __hostLog: HostLog }).__hostLog)
}

const calledTool = async (page: Page, name: string) =>
  (await hostLog(page)).toolCalls.filter((call) => call.name === name)

/** What the stub engine was written at `path`, each body as it got it. */
async function engineWrites(path: string): Promise<string[]> {
  const control = process.env[ENGINE_CONTROL_ENV]
  if (!control)
    throw new Error(`${ENGINE_CONTROL_ENV} is unset. Run via \`playwright test -c test-host\``)
  const writes = (await (await fetch(`${control}/__control/writes`)).json()) as RecordedWrite[]
  return writes.filter((write) => write.path === path).map((write) => write.body)
}

/**
 * The order instance's view, the form submissions it blocks counted from the console (Chrome says
 * "Blocked form submission … the 'allow-forms' permission is not set").
 */
async function openOrder(page: Page): Promise<{ app: FrameLocator; blocked: string[] }> {
  const base = process.env.HOST_SIM_OPERATIONS_URL
  if (!base)
    throw new Error("HOST_SIM_OPERATIONS_URL is unset. Run via `playwright test -c test-host`")
  const blocked: string[] = []
  page.on("console", (message) => {
    if (message.text().includes("Blocked form submission")) blocked.push(message.text())
  })
  const args = {
    engine: HEALTHY_ENGINE,
    view: "instance-detail",
    processInstanceId: ORDER_INSTANCE,
  }
  await page.goto(
    `${base}/?${new URLSearchParams({ tool: RENDER_TOOL, args: JSON.stringify(args) }).toString()}`,
  )
  return { app: page.frameLocator("#app"), blocked }
}

/** The body holds the Long with every digit, as a number's or a string's JSON. */
const holdsTheLong = (body: string) =>
  new RegExp(`"value":"?${BEYOND_2_53}"?[,}]`).test(body) && body.includes('"type":"Long"')

/** The entry is refused at itself: marked, its words naming the range, read with it. */
async function expectRefused(entry: Locator, words: RegExp): Promise<void> {
  await expect(entry).toHaveAttribute("aria-invalid", "true")
  await expect(entry).toHaveAccessibleDescription(words)
}

test("the variable editor writes a Long beyond 2^53 with every digit, and refuses one beyond a Long's range", async ({
  page,
}) => {
  const { app, blocked } = await openOrder(page)
  await app.getByRole("tab", { name: /^Variables/ }).click({ timeout: 15_000 })
  await app.getByRole("button", { name: "Edit orderId" }).click()
  const entry = app.getByRole("textbox", { name: "Value of orderId" })
  const save = app.getByRole("button", { name: "Save orderId" })

  await entry.fill(ABOVE_LONG)
  await save.click()
  await expectRefused(entry, new RegExp(`Outside the range of a Long, ${LONG_RANGE}`))
  expect(await calledTool(page, "engine_set_process_instance_variable")).toEqual([])

  await entry.fill(BEYOND_2_53)
  await save.click()
  const path = `/engine-rest/process-instance/${ORDER_INSTANCE}/variables/orderId`
  await expect.poll(async () => (await engineWrites(path)).some(holdsTheLong)).toBe(true)
  expect(await calledTool(page, "engine_set_process_instance_variable")).toEqual([
    {
      name: "engine_set_process_instance_variable",
      arguments: expect.objectContaining({ value: BEYOND_2_53, type: "Long" }),
    },
  ])
  expect(blocked).toEqual([])
  expect((await hostLog(page)).errors).toEqual([])
})

test("the task form completes with a Long beyond 2^53 with every digit, and refuses one beyond a Long's range", async ({
  page,
}) => {
  const { app, blocked } = await openOrder(page)
  await app.getByRole("tab", { name: /^Tasks/ }).click({ timeout: 15_000 })
  await app.getByRole("button", { name: "Complete (Approve order)" }).click()
  await app.getByRole("button", { name: "Add variable" }).click()
  await app.getByRole("textbox", { name: "Variable name" }).fill("orderId")
  await app.getByRole("combobox", { name: "Variable type" }).selectOption("Long")
  const value = app.getByRole("textbox", { name: "Variable value" })
  const complete = app.getByRole("button", { name: "Complete task" })

  await value.fill(ABOVE_LONG)
  await complete.click()
  await expectRefused(value, new RegExp(`orderId is outside the range of a Long, ${LONG_RANGE}`))
  expect(await calledTool(page, "engine_complete_task")).toEqual([])

  await value.fill(BEYOND_2_53)
  await complete.click()
  const path = `/engine-rest/task/${ORDER_TASK}/complete`
  await expect.poll(async () => (await engineWrites(path)).some(holdsTheLong)).toBe(true)
  expect(blocked).toEqual([])
  expect((await hostLog(page)).errors).toEqual([])
})
