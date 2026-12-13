import { expect, test, type FrameLocator, type Page } from "@playwright/test"
import { expectAxeClean } from "./c8-host.js"
import { HEALTHY_ENGINE } from "./engines.js"

/**
 * Camunda 7's open user tasks per element in the BUILT bundle's process view (#941, the owner's
 * call 3): "Running"'s values per activity count the invoice's two open tasks at `approveInvoice`,
 * its user task, from the stub's count by key and element (invoice-tasks.ts), the column a
 * cluster's flow shows under the same header (camunda8-process-tasks.spec.ts). English on the
 * light ground, German on the dark one, axe.
 */

/** The words the process view names its flow by, in the scenario's language. */
interface Words {
  readonly locale: string
  readonly modes: string
  readonly running: string
  readonly values: string
  readonly tasks: string
}

const ENGLISH: Words = {
  locale: "en-US",
  modes: "Process flow display",
  running: "Running",
  values: "Values per activity",
  tasks: "Open user tasks",
}
const GERMAN: Words = {
  locale: "de-DE",
  modes: "Anzeige des Prozessablaufs",
  running: "Laufend",
  values: "Werte je Aktivität",
  tasks: "Offene Benutzeraufgaben",
}

/** The invoice's process view on the stub engine, in `words`' language on `theme`'s ground. */
async function processView(page: Page, words: Words, theme: "light" | "dark") {
  const base = process.env.HOST_SIM_URL
  if (!base) throw new Error("HOST_SIM_URL is unset. Run via `playwright test -c test-host`")
  const args = { engine: HEALTHY_ENGINE, view: "process-detail", processDefinitionKey: "invoice" }
  const query = new URLSearchParams({
    tool: "engine_open_cockpit",
    args: JSON.stringify(args),
    structuredContent: "keep",
    resultDelayMs: "0",
    theme,
    locale: words.locale,
  })
  await page.goto(`${base}/?${query.toString()}`)
  return page.frameLocator("#app")
}

/** Its flow on "Running", and the region of the values per activity. */
async function valuesOf(app: FrameLocator, words: Words) {
  const modes = app.getByRole("radiogroup", { name: words.modes })
  await expect(modes).toBeVisible({ timeout: 15_000 })
  await modes.getByRole("radio", { name: words.running }).click()
  await app.getByText(words.values).click()
  return app.getByRole("region", { name: words.values })
}

for (const [words, theme] of [
  [ENGLISH, "light"],
  [GERMAN, "dark"],
] as const) {
  test(`the open user tasks at the invoice's user task, counted from the engine (${words.locale}, ${theme})`, async ({
    page,
  }) => {
    const values = await valuesOf(await processView(page, words, theme), words)
    await expect(values.getByRole("columnheader", { name: words.tasks })).toBeVisible()
    const approve = values.getByRole("row", { name: /Approve Invoice/ })
    await expect(approve.getByRole("cell").last()).toHaveText("2", { timeout: 15_000 })
    await expectAxeClean(page, `process of ${HEALTHY_ENGINE}, its open user tasks (${theme})`)
  })
}
