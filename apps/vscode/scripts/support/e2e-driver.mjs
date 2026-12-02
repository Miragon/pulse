import { existsSync } from "node:fs"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { downloadAndUnzipVSCode } from "@vscode/test-electron"
import { _electron as electron } from "playwright"
import { isolatedConfigHome } from "./config-home.mjs"

const EXTENSION = resolve(".")
const SHOTS = resolve(process.env.PULSE_E2E_SHOTS ?? "test-results/e2e")
const MAC_INSTALLATION = "/Applications/Visual Studio Code.app/Contents/MacOS/Code"
const MODIFIER = process.platform === "darwin" ? "Meta" : "Control"
const KEYRING_FREE = process.platform === "linux" ? ["--password-store=basic"] : []
const SHOWN = 30_000
const WEBVIEW = "iframe.webview"
const READY = `${WEBVIEW}.ready`
const CONTENT = "iframe#active-frame"

async function vscodeExecutable() {
  if (process.env.PULSE_VSCODE_EXECUTABLE !== undefined) {
    return process.env.PULSE_VSCODE_EXECUTABLE
  }
  return existsSync(MAC_INSTALLATION) ? MAC_INSTALLATION : downloadAndUnzipVSCode("stable")
}

export async function shot(window, name) {
  await window.screenshot({ path: join(SHOTS, `${name}.png`) })
  console.log(`screenshot ${name}.png`)
}

export async function panelFrame(window) {
  return window.frameLocator(READY).last().frameLocator(CONTENT)
}

export async function panelOpenedBy(window, open) {
  const shown = await window
    .locator(WEBVIEW)
    .evaluateAll((webviews) => webviews.map((webview) => webview.getAttribute("name")))
  await open()
  const opened = window.locator(`${READY}${shown.map((name) => `:not([name="${name}"])`).join("")}`)
  await opened.waitFor({ timeout: SHOWN })
  const name = await opened.getAttribute("name")
  return window.frameLocator(`${READY}[name="${name}"]`).frameLocator(CONTENT)
}

function quickInput(window) {
  return window.locator(".quick-input-widget input")
}

async function titled(window, title) {
  await window.locator(".quick-input-widget .quick-input-title", { hasText: title }).waitFor({
    timeout: SHOWN,
  })
}

export async function runCommand(window, title) {
  await window.keyboard.press("Escape")
  await window.locator(".statusbar").click({ position: { x: 800, y: 8 } })
  await window.keyboard.press(`${MODIFIER}+Shift+P`)
  const input = quickInput(window)
  await input.waitFor({ state: "visible", timeout: 10_000 })
  await input.fill(`>${title}`)
  await window
    .locator(".quick-input-list .monaco-list-row.focused", { hasText: title })
    .waitFor({ timeout: 10_000 })
  await input.press("Enter")
}

export async function answer(window, title, value) {
  await titled(window, title)
  const input = quickInput(window)
  await input.fill(value)
  await input.press("Enter")
}

export async function choose(window, title, label) {
  await titled(window, title)
  await window
    .locator(".quick-input-list .monaco-list-row", { hasText: label })
    .first()
    .click({ timeout: SHOWN })
}

async function step(name, action, window) {
  process.stdout.write(`• ${name} … `)
  try {
    await action()
  } catch (error) {
    await shot(window, "failed-step")
    throw error
  }
  console.log("ok")
}

async function launch(workspace, userData) {
  return electron.launch({
    executablePath: await vscodeExecutable(),
    env: { ...process.env, ...isolatedConfigHome() },
    args: [
      workspace,
      `--extensionDevelopmentPath=${EXTENSION}`,
      `--user-data-dir=${userData}`,
      `--extensions-dir=${join(userData, "extensions")}`,
      "--disable-workspace-trust",
      "--skip-welcome",
      "--skip-release-notes",
      "--disable-telemetry",
      "--new-window",
      "--force-disable-user-env",
      ...KEYRING_FREE,
      ...(process.env.PULSE_VSCODE_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
    ],
  })
}

export async function driveVscode(workspace, steps) {
  await mkdir(SHOTS, { recursive: true })
  const userData = await mkdtemp(join(tmpdir(), "pulse-e2e-"))
  const app = await launch(workspace, userData)
  const window = await app.firstWindow()
  const started = Date.now()
  try {
    for (const [name, action] of steps) {
      await step(name, () => action(window), window)
    }
  } finally {
    await app.close()
    await rm(userData, { recursive: true, force: true })
  }
  console.log(`${steps.length} steps passed in ${Math.round((Date.now() - started) / 1000)} s`)
}
