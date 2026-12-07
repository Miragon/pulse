import { expect, test, type Page } from "@playwright/test"
import { expectAxeClean, processOf, type Scenario } from "./c8-host.js"
import { C8_ENGINE, C8_UNBOARDED_ENGINE } from "./engines.js"

/**
 * A cluster's open user tasks per element in the BUILT bundle's process view (#841 U3), over the
 * loopback cluster of the Camunda 8 deployment (c8-engine.ts): "Running"'s values per activity
 * count each running order's "Review order", a Camunda user task, at its element from the
 * cluster's task search (3, beside the charge's 0, a service task read for none); under the
 * profile whose client the cluster grants no READ_USER_TASK (c8-billing), whose task search lists
 * none while tokens run at the review, the count is unknown ("—"), never 0 (decision 13). English
 * and German, axe.
 */

test.describe.configure({ mode: "default" })

/** The words the process view names its flow by, in the scenario's language. */
interface Words {
  readonly modes: string
  readonly running: string
  readonly values: string
  readonly tasks: string
}

const ENGLISH: Words = {
  modes: "Process flow display",
  running: "Running",
  values: "Values per activity",
  tasks: "Open user tasks",
}
const GERMAN: Words = {
  modes: "Anzeige des Prozessablaufs",
  running: "Laufend",
  values: "Werte je Aktivität",
  tasks: "Offene Benutzeraufgaben",
}

/** The values per activity of `engine`'s process, its flow in "Running", named in `words`. */
async function valuesOf(page: Page, engine: string, scenario: Scenario, words: Words) {
  const app = await processOf(page, engine, scenario)
  const modes = app.getByRole("radiogroup", { name: words.modes })
  await modes.getByRole("radio", { name: words.running }).click()
  await app.getByText(words.values).click()
  return app.getByRole("region", { name: words.values })
}

test("a Camunda user task's open tasks, counted at its element from the cluster's search", async ({
  page,
}) => {
  const values = await valuesOf(page, C8_ENGINE, {}, ENGLISH)
  await expect(values.getByRole("columnheader", { name: ENGLISH.tasks })).toBeVisible()
  const review = values.getByRole("row", { name: /Review order/ })
  await expect(review.getByRole("cell").last()).toHaveText("3", { timeout: 15_000 })
  const charge = values.getByRole("row", { name: /Charge payment/ })
  await expect(charge.getByRole("cell").last()).toHaveText("0")
  await expectAxeClean(page, `process of ${C8_ENGINE}, its open user tasks`)
})

test("a client the cluster grants no READ_USER_TASK: unknown where tokens run, never 0", async ({
  page,
}) => {
  const values = await valuesOf(page, C8_UNBOARDED_ENGINE, { locale: "de-DE" }, GERMAN)
  await expect(values.getByRole("columnheader", { name: GERMAN.tasks })).toBeVisible()
  const review = values.getByRole("row", { name: /Review order/ })
  await expect(review.getByRole("cell").last()).toHaveText("—", { timeout: 15_000 })
  const charge = values.getByRole("row", { name: /Charge payment/ })
  await expect(charge.getByRole("cell").last()).toHaveText("0")
  await expectAxeClean(page, `process of ${C8_UNBOARDED_ENGINE}, its open user tasks unknown`)
})
