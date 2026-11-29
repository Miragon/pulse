// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { REPO_ROOT } from "./source-scan.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * CLAUDE.md's Verification says what `pnpm test` renders (F113, #697): it once said "no widget
 * rendering" while the happy-dom suites rendered the chat's cockpit and Chromium the webview. The
 * suites are read from the workspace's packages: a test file whose `@vitest-environment` is a DOM
 * (not `node`), a vitest config that runs a browser project in Chromium, a test that launches
 * Playwright's `chromium`. The `pnpm test` bullet names each environment and each package that
 * renders, by its words in RENDERING_PACKAGES, and no clause of it denies that they render
 * (DENIED_RENDERING); and every package that renders in Chromium pins the runtime view's
 * Playwright, through which `pnpm check` (scripts/local-check.mjs) and CI install the one browser
 * they all launch.
 */

/**
 * The words the bullet names each package by that renders under `pnpm test`, keyed by its
 * directory. A package that starts rendering fails until it has an entry here and in the bullet.
 * @type {Readonly<Record<string, string>>}
 */
const RENDERING_PACKAGES = {
  "apps/web": "the web app",
  "packages/connectors/engine/engine-connector": "the chat's cockpit",
  "packages/core/blocks": "the blocks",
  "packages/core/runtime-view": "the runtime view's webview",
  "packages/core/ui": "pulse-ui",
  "packages/core/widget-shell": "widget-shell",
}

/** The runtime view: `pnpm check` and CI install Chromium through its Playwright. */
const BROWSER_INSTALLER = "packages/core/runtime-view"

const SKIPPED_DIRS = new Set(["node_modules", "dist", "coverage", "reports", ".turbo"])

/**
 * Every file under `dir` that `keep` accepts, build output and dependencies aside.
 * @param {string} dir
 * @param {(file: string) => boolean} keep
 * @returns {string[]}
 */
const filesUnder = (dir, keep) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIPPED_DIRS.has(entry.name)) return []
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return filesUnder(file, keep)
    return keep(file) ? [file] : []
  })

const TEST_FILE = /\.test\.(?:[cm]?[jt]sx?)$/
const ENVIRONMENT = /@vitest-environment\s+([\w-]+)/
const CHROMIUM_LAUNCH = /import\s*\{[^}]*\bchromium\b[^}]*\}\s*from\s*["']playwright["']/
const CHROMIUM_PROJECT = /instances:\s*\[\s*\{\s*browser:\s*["']chromium["']/
const CONFIG_ENVIRONMENT = /environment:\s*["']([\w-]+)["']/g

/**
 * Where a package's own `test` renders: the DOM environments its test files and config name, and
 * whether it renders in Chromium.
 * @param {string} root
 * @param {string} dir
 * @returns {{ environments: Set<string>, chromium: boolean }}
 */
function renderingOf(root, dir) {
  const environments = new Set()
  let chromium = false
  const absolute = path.join(root, dir)
  for (const file of filesUnder(absolute, (file) => TEST_FILE.test(file))) {
    const text = fs.readFileSync(file, "utf8")
    const environment = ENVIRONMENT.exec(text)?.[1]
    if (environment !== undefined && environment !== "node") environments.add(environment)
    if (CHROMIUM_LAUNCH.test(text)) chromium = true
  }
  const config = path.join(absolute, "vitest.config.ts")
  if (fs.existsSync(config)) {
    const text = fs.readFileSync(config, "utf8")
    if (CHROMIUM_PROJECT.test(text)) chromium = true
    for (const [, environment] of text.matchAll(CONFIG_ENVIRONMENT)) {
      if (environment !== "node") environments.add(environment)
    }
  }
  return { environments, chromium }
}

/**
 * The `pnpm test` bullet of CLAUDE.md's Verification section, its lines joined.
 * @param {string} claudeMd
 */
function pnpmTestBullet(claudeMd) {
  const section = claudeMd.split(/^## /m).find((part) => part.startsWith("Verification"))
  if (section === undefined) throw new Error("CLAUDE.md has no Verification section")
  const bullet = section.split(/^- /m).find((part) => part.startsWith("**`pnpm test`**"))
  if (bullet === undefined) throw new Error("CLAUDE.md's Verification has no `pnpm test` bullet")
  return bullet.replace(/\s+/g, " ")
}

/**
 * A clause that denies the rendering the bullet names, as F113's "**no widget rendering**" did:
 * naming every suite does not hold a bullet that says they render nothing. Read without the
 * Markdown's emphasis and code marks, so "renders **no widget**" is caught too.
 */
const DENIED_RENDERING =
  /\b(?:no (?:widget )?rendering|no widgets?|renders? (?:no|nothing)|never renders?|does not render|doesn't render)\b/i

/**
 * What the bullet misses: a clause that denies rendering, an environment or a rendering package it
 * does not name, a package that renders without its words, words of a package that renders nothing.
 * @param {string} bullet
 * @param {ReadonlyMap<string, { environments: Set<string>, chromium: boolean }>} rendering
 * @param {Readonly<Record<string, string>>} words
 */
function bulletFindings(bullet, rendering, words) {
  const findings = []
  const denial = DENIED_RENDERING.exec(bullet.replace(/[*`]/g, ""))
  if (denial !== null) findings.push(`denies rendering: "${denial[0]}"`)
  const environments = new Set([...rendering.values()].flatMap((each) => [...each.environments]))
  if ([...rendering.values()].some((each) => each.chromium)) environments.add("Chromium")
  for (const environment of environments) {
    if (!bullet.includes(environment)) findings.push(`names no ${environment}`)
  }
  for (const [dir, each] of rendering) {
    const renders = each.chromium || each.environments.size > 0
    const word = words[dir]
    if (renders && word === undefined) findings.push(`${dir} renders: add its words`)
    else if (renders && !bullet.includes(word)) findings.push(`names no ${word} (${dir})`)
    else if (!renders && word !== undefined) findings.push(`${dir} renders nothing: drop it`)
  }
  return findings
}

const workspace = readWorkspace(REPO_ROOT)
const rendering = new Map(workspace.map(({ dir }) => [dir, renderingOf(REPO_ROOT, dir)]))
const bullet = pnpmTestBullet(fs.readFileSync(path.join(REPO_ROOT, "CLAUDE.md"), "utf8"))

describe("CLAUDE.md's Verification says what pnpm test renders", () => {
  it("finds the suites that render: happy-dom, the webview's browser project, Playwright pages", () => {
    assert.ok(rendering.get("packages/core/ui")?.environments.has("happy-dom"))
    assert.equal(rendering.get("packages/core/runtime-view")?.chromium, true)
    assert.equal(rendering.get("packages/core/widget-shell")?.chromium, true)
    assert.deepEqual(rendering.get("apps/cli"), { environments: new Set(), chromium: false })
  })

  it("names every environment and every package that renders", () => {
    assert.deepEqual(bulletFindings(bullet, rendering, RENDERING_PACKAGES), [])
  })

  it("installs one browser for every Chromium suite: each pins the runtime view's Playwright", () => {
    const pin = (dir) =>
      workspace.find((each) => each.dir === dir)?.manifest.devDependencies?.playwright
    const installed = pin(BROWSER_INSTALLER)
    assert.ok(installed)
    const differing = [...rendering]
      .filter(([dir, each]) => each.chromium && pin(dir) !== installed)
      .map(([dir]) => `${dir} pins playwright ${pin(dir)}, the runtime view ${installed}`)
    assert.deepEqual(differing, [])
  })
})

describe("the guard's reading, with planted bullets", () => {
  const planted = new Map([
    ["a", { environments: new Set(["happy-dom"]), chromium: false }],
    ["b", { environments: new Set(), chromium: true }],
    ["c", { environments: new Set(), chromium: false }],
  ])
  const words = { a: "the kit", b: "the webview" }

  it("fails a bullet that renders nothing, as CLAUDE.md said before #697", () => {
    const before =
      "**`pnpm test`**: Vitest, the wire contracts and goldens, the editors' architecture tests, " +
      "the coverage floors, then the repo guards in `scripts/*.test.mjs`; **no widget rendering**."
    assert.deepEqual(bulletFindings(before, planted, words), [
      'denies rendering: "no widget rendering"',
      "names no happy-dom",
      "names no Chromium",
      "names no the kit (a)",
      "names no the webview (b)",
    ])
  })

  it("fails a bullet that names every suite and still denies that they render", () => {
    const suites = "in happy-dom (the kit) and in Chromium (the webview)"
    assert.deepEqual(bulletFindings(`It renders **no widget**: not ${suites}.`, planted, words), [
      'denies rendering: "renders no"',
    ])
    for (const denial of ["never renders", "renders nothing", "does not render", "no rendering"]) {
      assert.deepEqual(bulletFindings(`It ${denial} ${suites}.`, planted, words), [
        `denies rendering: "${denial}"`,
      ])
    }
  })

  it("passes a bullet that names both, and fails a package without words or one that stopped", () => {
    const named = "renders in happy-dom (the kit) and in Chromium (the webview)"
    assert.deepEqual(bulletFindings(named, planted, words), [])
    assert.deepEqual(bulletFindings(named, planted, { a: "the kit" }), ["b renders: add its words"])
    assert.deepEqual(bulletFindings(named, planted, { ...words, c: "x" }), [
      "c renders nothing: drop it",
    ])
  })

  it("reads the bullet of the Verification section alone", () => {
    const text = [
      "## Commands",
      "- **`pnpm test`**: elsewhere",
      "## Verification: what each check covers",
      "- **`pnpm build`**: tsc",
      "- **`pnpm test`**: Vitest, it renders",
      "  in happy-dom.",
      "- **`pnpm lint`**: ESLint",
    ].join("\n")
    assert.equal(pnpmTestBullet(text), "**`pnpm test`**: Vitest, it renders in happy-dom. ")
  })
})
