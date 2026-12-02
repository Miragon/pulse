import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import {
  answer,
  driveVscode,
  panelFrame,
  panelOpenedBy,
  runCommand,
  shot,
} from "./support/e2e-driver.mjs"
import { part } from "./support/webview-parts.mjs"

const DEV_WORKSPACE = resolve("dev/host/workspace")
const ENGINE = "http://localhost:18080/engine-rest"
const ENGINES = [
  { brand: "Operaton", profile: "local-operaton", flavor: "operaton" },
  { brand: "CIB seven", profile: "local-cibseven", flavor: "cibseven" },
]

async function engineOfTheRun() {
  const response = await fetch(`${ENGINE}/telemetry/data`).catch(() => undefined)
  if (response?.ok !== true) {
    throw new Error(
      `No engine at ${ENGINE}. Run "pnpm --filter pulse-cockpit run engine:up" first.`,
    )
  }
  const product = String((await response.json()).product?.name)
  const engine = ENGINES.find(({ brand }) => product.startsWith(`${brand} `) || product === brand)
  if (engine === undefined) {
    const known = ENGINES.map(({ brand }) => brand).join(", ")
    throw new Error(`${ENGINE} runs ${product}, which the e2e does not know: ${known}.`)
  }
  return { ...engine, product }
}

function profilesFor(profiles, { profile, flavor }) {
  return Object.fromEntries(
    Object.entries(profiles).map(([name, settings]) =>
      settings.url === ENGINE ? [profile, { ...settings, flavor }] : [name, settings],
    ),
  )
}

async function workspaceFor(engine) {
  const folder = await mkdtemp(join(tmpdir(), "pulse-e2e-workspace-"))
  await cp(DEV_WORKSPACE, folder, { recursive: true })
  const project = JSON.parse(await readFile(join(DEV_WORKSPACE, ".pulse.json"), "utf8"))
  const profiles = profilesFor(project.profiles, engine)
  await writeFile(join(folder, ".pulse.json"), JSON.stringify({ ...project, profiles }, null, 2))
  return folder
}

const RUN = await engineOfTheRun()
const LOCAL = RUN.profile

async function openModel(window, fileName) {
  return panelOpenedBy(window, async () => {
    await runCommand(window, "View: Show Explorer")
    await window.getByRole("treeitem", { name: fileName, exact: true }).click()
    await window.locator(".tab.active", { hasText: fileName }).waitFor({ timeout: 30_000 })
    await runCommand(window, "Pulse: Show Runtime Data for This Model")
  })
}

const STEPS = [
  [
    "the Pulse view lists the engines",
    async (window) => {
      await window.locator('.activitybar [aria-label^="Pulse"]').first().click()
      await window.getByRole("treeitem", { name: new RegExp(LOCAL) }).waitFor({ timeout: 30_000 })
      await window
        .getByRole("treeitem", { name: /^Order fulfillment, / })
        .waitFor({ timeout: 30_000 })
      await window.getByRole("treeitem", { name: /prod-eu/ }).waitFor()
      await shot(window, "01-engines-tree")
    },
  ],
  [
    "an engine keeps its product name and says whether it is writable after a refresh",
    async (window) => {
      const named = window.getByRole("treeitem", {
        name: new RegExp(`^${LOCAL}, LOCAL · ${RUN.product} .+, writable engine$`),
      })
      await named.waitFor({ timeout: 30_000 })
      await window.getByRole("treeitem", { name: /^prod-eu, .+, read-only engine$/ }).waitFor()
      await runCommand(window, "Pulse: Refresh")
      await window.waitForTimeout(2000)
      await named.waitFor({ timeout: 5_000 })
    },
  ],
  [
    "a process definition opens with badges and instances",
    async (window) => {
      const frame = await panelOpenedBy(window, () =>
        window.getByRole("treeitem", { name: /^Order fulfillment, / }).click(),
      )
      await frame.locator(part("context-bar"), { hasText: "As of" }).waitFor({ timeout: 30_000 })
      await frame
        .locator('.djs-overlay-pulse-badges [data-part="count-badge"]')
        .first()
        .waitFor({ timeout: 30_000 })
      await shot(window, "02-definition-panel")
    },
  ],
  [
    "an instance with an incident shows its root cause",
    async (window) => {
      const definition = await panelFrame(window)
      const instance = await panelOpenedBy(window, () => definition.getByText("ORD-2009").click())
      await instance.getByText("PropertyNotFoundException").first().waitFor({ timeout: 30_000 })
      await shot(window, "03-instance-incident")
    },
  ],
  [
    "the stack trace opens as a read-only document",
    async (window) => {
      await (
        await panelFrame(window)
      )
        .getByRole("button", { name: /stacktrace/i })
        .first()
        .click()
      await window
        .locator(".tab", { hasText: /^Incident .*\.log/ })
        .first()
        .waitFor({ timeout: 30_000 })
      await window
        .locator(".monaco-editor .view-lines", { hasText: "Caused by:" })
        .first()
        .waitFor({ timeout: 30_000 })
      await shot(window, "04-stacktrace-document")
    },
  ],
  [
    "Go to Process Instance finds a business key",
    async (window) => {
      const instance = await panelOpenedBy(window, async () => {
        await runCommand(window, "Pulse: Go to Process Instance")
        await answer(window, "Go to Process Instance", "DSP-3002")
      })
      await instance
        .locator('[data-part="incident-card"]')
        .getByRole("term")
        .filter({ hasText: "Located in" })
        .first()
        .waitFor({ timeout: 30_000 })
      await shot(window, "05-called-instance-incident")
    },
  ],
  [
    "a production engine that cannot be reached says so",
    async (window) => {
      await window
        .getByRole("treeitem", { name: /prod-eu/ })
        .locator(".monaco-tl-twistie")
        .click()
      await window
        .getByRole("treeitem", { name: /Can't reach prod-eu/ })
        .waitFor({ timeout: 60_000 })
      await shot(window, "06-unreachable-production")
    },
  ],
  [
    "the overview of an engine that cannot be reached says so instead of staying blank",
    async (window) => {
      const overview = await panelOpenedBy(window, () =>
        window.getByRole("treeitem", { name: /^prod-eu, / }).click(),
      )
      await window
        .locator(".tab.active", { hasText: "prod-eu · Processes" })
        .waitFor({ timeout: 30_000 })
      await overview.getByText("Can't reach prod-eu.").waitFor({ timeout: 60_000 })
      await shot(window, "07-unreachable-overview")
      await window.locator(".statusbar").click({ position: { x: 800, y: 8 } })
    },
  ],
  [
    "a changed model is flagged as differing from the engine",
    async (window) => {
      const model = await openModel(window, "order-draft.bpmn")
      await model.getByText("differs from every deployed version").waitFor({ timeout: 30_000 })
      await shot(window, "08-drift-differs")
    },
  ],
  [
    "an unchanged model matches its deployed version",
    async (window) => {
      const model = await openModel(window, "order.bpmn")
      await model.getByText("matches the deployed v2").waitFor({ timeout: 30_000 })
      await shot(window, "09-drift-matches")
    },
  ],
  [
    "a click on an engine opens its overview, a row the process, selected in the tree",
    async (window) => {
      await window.locator(".statusbar").click({ position: { x: 800, y: 8 } })
      await runCommand(window, "View: Close All Editors")
      await window.locator('.activitybar [aria-label^="Pulse"]').first().click({ force: true })
      await window
        .getByRole("treeitem", { name: /^Order fulfillment, / })
        .waitFor({ timeout: 30_000 })
      const overview = await panelOpenedBy(window, () =>
        window.getByRole("treeitem", { name: new RegExp(`^${LOCAL}, `) }).click(),
      )
      await window
        .locator(".tab.active", { hasText: `${LOCAL} · Processes` })
        .waitFor({ timeout: 30_000 })
      const order = overview.getByRole("row", { name: /Order fulfillment/ })
      await order.waitFor({ timeout: 30_000 })
      await overview.getByRole("row", { name: /Dispatch order/ }).waitFor()
      await shot(window, "10-engine-overview")
      await order.click()
      await window
        .locator(".tab.active", { hasText: `Order fulfillment · ${LOCAL}` })
        .waitFor({ timeout: 30_000 })
      await window
        .getByRole("treeitem", { name: /^Order fulfillment, /, selected: true })
        .waitFor({ timeout: 30_000 })
    },
  ],
  [
    "selected instances of an older version open a migration with the generated plan",
    async (window) => {
      await window.locator(".statusbar").click({ position: { x: 800, y: 8 } })
      await runCommand(window, "View: Close All Editors")
      const definition = await panelOpenedBy(window, () =>
        window.getByRole("treeitem", { name: /^Order fulfillment, / }).click(),
      )
      await window
        .locator(".tab.active", { hasText: `Order fulfillment · ${LOCAL}` })
        .waitFor({ timeout: 30_000 })
      const picker = definition.getByRole("combobox", { name: "Version" })
      const v1 = await picker.locator("option", { hasText: /^v1 / }).getAttribute("value")
      await picker.selectOption(v1)
      await definition.getByRole("row", { name: /ORD-1001/ }).waitFor({ timeout: 30_000 })
      await definition.getByRole("checkbox", { name: "Select all shown instances" }).check()
      const migration = await panelOpenedBy(window, () =>
        definition.getByRole("button", { name: "Migrate to version…" }).click(),
      )
      await window
        .locator(".tab.active", { hasText: `Order fulfillment v1 → v2 · ${LOCAL}` })
        .waitFor({ timeout: 30_000 })
      await migration.getByText(/map by id · no problems/).waitFor({ timeout: 30_000 })
      await shot(window, "11-migration-plan")
    },
  ],
]

const workspace = await workspaceFor(RUN)
try {
  await driveVscode(workspace, STEPS)
} finally {
  await rm(workspace, { recursive: true, force: true })
}
