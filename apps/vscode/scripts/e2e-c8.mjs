import { execFileSync } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import {
  answer,
  choose,
  driveVscode,
  panelFrame,
  panelOpenedBy,
  runCommand,
  shot,
} from "./support/e2e-driver.mjs"
import { part } from "./support/webview-parts.mjs"

const CLUSTER_SCRIPT = resolve("../../packages/connectors/c8/c8-adapter/scripts/c8.mjs")
const CLUSTER = "http://localhost:18088/v2"
const REALM = "http://localhost:18089/realms/pulse"
const PROFILE = "c8-local"
const LOADED = 60_000
const LOGINS = {
  none: [],
  basic: [
    ["Username", "reader"],
    ["Password", "reader-password"],
  ],
  oidc: [["Client secret", "reader-secret"]],
}

async function securityOfTheCluster() {
  const answered = await fetch(`${CLUSTER}/topology`).catch(() => undefined)
  if (answered === undefined) {
    throw new Error(
      `No cluster at ${CLUSTER}. Run "pnpm --filter @miragon/pulse-c8-adapter run c8:up -- --security none|basic|oidc" first.`,
    )
  }
  if (answered.ok) {
    return "none"
  }
  const realm = await fetch(`${REALM}/.well-known/openid-configuration`).catch(() => undefined)
  return realm?.ok === true ? "oidc" : "basic"
}

async function workspaceFor(security) {
  const folder = await mkdtemp(join(tmpdir(), "pulse-e2e-c8-"))
  const profile = execFileSync(
    process.execPath,
    [CLUSTER_SCRIPT, "profile", "--security", security],
    {
      encoding: "utf8",
    },
  )
  await writeFile(join(folder, ".pulse.json"), profile)
  return folder
}

function engineItem(window, name) {
  return window.getByRole("treeitem", { name: new RegExp(`^${name}, `) })
}

function definitionItem(window, name) {
  return window.getByRole("treeitem", { name: new RegExp(`^${name}, `) }).first()
}

const LISTED = [
  "the Engines view lists the cluster's profile",
  async (window) => {
    await window.locator('.activitybar [aria-label^="Pulse"]').first().click()
    await engineItem(window, PROFILE).waitFor({ timeout: 30_000 })
    await shot(window, "c8-01-engines-tree")
  },
]

const ASKS_FOR_CREDENTIALS = [
  "a secured cluster without credentials says it rejected them",
  async (window) => {
    await window
      .getByRole("treeitem", { name: new RegExp(`^${PROFILE} rejected the credentials`) })
      .waitFor({ timeout: LOADED })
    await shot(window, "c8-02-asks-for-credentials")
  },
]

function setsCredentials(login) {
  return [
    "Set Credentials takes the login and the cluster answers",
    async (window) => {
      await runCommand(window, "Pulse: Set Credentials")
      await choose(window, "Set Credentials", PROFILE)
      for (const [field, value] of login) {
        await answer(window, `${field} for ${PROFILE}`, value)
      }
      await definitionItem(window, "Order fulfillment").waitFor({ timeout: LOADED })
      await shot(window, "c8-03-after-credentials")
    },
  ]
}

const READS = [
  [
    "the engine names its product and says it is read-only",
    async (window) => {
      await window
        .getByRole("treeitem", {
          name: new RegExp(`^${PROFILE}, LOCAL · Camunda 8 8\\.\\d+\\.\\d+, read-only engine$`),
        })
        .waitFor({ timeout: LOADED })
    },
  ],
  [
    "a process opens with badges and instances, and offers no writes",
    async (window) => {
      const frame = await panelOpenedBy(window, () =>
        definitionItem(window, "Order fulfillment").click(),
      )
      await frame.locator(part("context-bar"), { hasText: "As of" }).waitFor({ timeout: 30_000 })
      await frame
        .locator('.djs-overlay-pulse-badges [data-part="count-badge"]')
        .first()
        .waitFor({ timeout: 30_000 })
      await frame.getByRole("row", { name: /ORD-2009/ }).waitFor({ timeout: 30_000 })
      if ((await frame.getByRole("checkbox", { name: "Select all shown instances" }).count()) > 0) {
        throw new Error("a read-only engine offers to select instances")
      }
      await shot(window, "c8-04-definition-panel")
    },
  ],
  [
    "an instance with an incident shows the worker's error",
    async (window) => {
      const definition = await panelFrame(window)
      const instance = await panelOpenedBy(window, () => definition.getByText("ORD-2009").click())
      await instance.getByText("ConnectException").first().waitFor({ timeout: 30_000 })
      await instance.getByText("Worker error").first().waitFor()
      await shot(window, "c8-05-instance-incident")
    },
  ],
  [
    "the error message opens as a read-only document",
    async (window) => {
      await (
        await panelFrame(window)
      )
        .getByRole("button", { name: /error message/i })
        .first()
        .click()
      await window
        .locator(".monaco-editor .view-lines", { hasText: "Caused by:" })
        .first()
        .waitFor({ timeout: 30_000 })
      await shot(window, "c8-06-error-document")
    },
  ],
  [
    "Go to Process Instance asks between a parent and its called instance, which share a business key",
    async (window) => {
      await runCommand(window, "View: Close All Editors")
      const instance = await panelOpenedBy(window, async () => {
        await runCommand(window, "Pulse: Go to Process Instance")
        await answer(window, "Go to Process Instance", "DSP-3002")
        await choose(window, "2 instances", "Dispatch order")
      })
      await instance
        .locator('[data-part="incident-card"]')
        .getByRole("term")
        .filter({ hasText: "Located in" })
        .first()
        .waitFor({ timeout: 30_000 })
      await shot(window, "c8-07-called-instance-incident")
    },
  ],
  [
    "an instance waits at a job-worker user task as at a user task, assigned to demo",
    async (window) => {
      await runCommand(window, "View: Close All Editors")
      const instance = await panelOpenedBy(window, async () => {
        await runCommand(window, "Pulse: Go to Process Instance")
        await answer(window, "Go to Process Instance", "REF-5001")
      })
      await instance.getByRole("tab", { name: /^Waiting/ }).click()
      const approval = instance.getByRole("row", { name: /Approve refund/ })
      await approval.getByText("User task").waitFor({ timeout: 30_000 })
      await approval.getByText("Assigned to demo").waitFor()
      await instance
        .getByRole("row", { name: /Record refund/ })
        .getByText("Unassigned")
        .waitFor()
      if ((await instance.getByText("Worker task").count()) > 0) {
        throw new Error("a job-worker user task waits as a worker's task")
      }
      await shot(window, "c8-10-job-worker-task")
    },
  ],
  [
    "a click on the engine opens its overview",
    async (window) => {
      await runCommand(window, "View: Close All Editors")
      const overview = await panelOpenedBy(window, () => engineItem(window, PROFILE).click())
      await window
        .locator(".tab.active", { hasText: `${PROFILE} · Processes` })
        .waitFor({ timeout: 30_000 })
      await overview.getByRole("row", { name: /Order fulfillment/ }).waitFor({ timeout: 30_000 })
      await overview.getByRole("row", { name: /Dispatch order/ }).waitFor()
      await shot(window, "c8-08-engine-overview")
    },
  ],
]

const ADDS_AN_ENGINE = [
  "Add Engine sets up a Self-Managed cluster with OIDC step by step",
  async (window) => {
    const steps = "Camunda 8 Self-Managed:"
    await runCommand(window, "Pulse: Add Engine")
    await choose(window, "Add Engine", "Camunda 8 Self-Managed")
    await answer(window, `${steps} REST address (`, CLUSTER)
    await answer(window, `${steps} Operate address (`, "")
    await choose(window, `${steps} Login (`, "OIDC client credentials")
    await answer(window, `${steps} Token endpoint (`, `${REALM}/protocol/openid-connect/token`)
    await answer(window, `${steps} Audience (`, "camunda")
    await answer(window, `${steps} Scopes (`, "")
    await answer(window, `${steps} Client ID (`, "pulse-reader")
    await answer(window, `${steps} Client secret (`, "reader-secret")
    await answer(window, `${steps} Name (`, "c8-wizard")
    await choose(window, `${steps} Environment (`, "Test")
    await choose(window, `${steps} check the details`, "Save and connect")
    await window
      .getByRole("treeitem", {
        name: /^c8-wizard, TEST · Camunda 8 8\.\d+\.\d+, read-only engine$/,
      })
      .waitFor({ timeout: LOADED })
    await window
      .locator(".tab.active", { hasText: "c8-wizard · Processes" })
      .waitFor({ timeout: 30_000 })
    await shot(window, "c8-09-add-engine")
  },
]

function stepsFor(security) {
  const login = LOGINS[security]
  return [
    LISTED,
    ...(login.length === 0 ? [] : [ASKS_FOR_CREDENTIALS, setsCredentials(login)]),
    ...READS,
    ...(security === "oidc" ? [ADDS_AN_ENGINE] : []),
  ]
}

const security = await securityOfTheCluster()
console.log(`Camunda 8 at ${CLUSTER}, security ${security}`)
const workspace = await workspaceFor(security)
try {
  await driveVscode(workspace, stepsFor(security))
} finally {
  await rm(workspace, { recursive: true, force: true })
}
