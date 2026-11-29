// @ts-check
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { SCOPES, scopesFor, withDependents } from "./ci-scopes.mjs"

/**
 * The vscode-camunda8 scope of scripts/ci-scopes.mjs starts Pulse for VS Code's e2e on Camunda 8
 * (the job vscode-e2e of engines-camunda8.yml) for what it reads. The walk starts at the commands of
 * that job and follows the package scripts they run, what those scripts import and read, and the
 * packages the extension bundles (apps/vscode's workspace dependencies, transitively), so a step
 * that comes to read a file outside the scope fails here until the scope names it. The Camunda 7
 * family stays out by decision: the extension bundles it, which the VS Code smoke checks, and the
 * e2e reads no engine through it.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packages = expandWorkspaceGlobs(
  repoRoot,
  workspaceGlobs(readFileSync(path.join(repoRoot, "pnpm-workspace.yaml"), "utf8")),
).map((dir) => ({
  dir,
  manifest: JSON.parse(readFileSync(path.join(repoRoot, dir, "package.json"), "utf8")),
}))

/** @param {string[]} files */
const scopes = (...files) => [...scopesFor(files, packages)].sort()
/** @param {string} file */
const inScope = (file) => scopesFor([file], packages).has("vscode-camunda8")

const APP = "apps/vscode"
const ADAPTER = "packages/connectors/c8/c8-adapter"
const CAMUNDA7_FAMILY = /^packages\/connectors\/c7\//
const WORKFLOW = ".github/workflows/engines-camunda8.yml"

const packageNamed = (name) => packages.find(({ manifest }) => manifest.name === name)

/** The package scripts the e2e's job runs: `pnpm … --filter <package> run <script>`. */
function jobScripts() {
  const job = parse(readFileSync(path.join(repoRoot, WORKFLOW), "utf8")).jobs["vscode-e2e"]
  const runs = job.steps.map((step) => String(step.run ?? "")).join("\n")
  return [...runs.matchAll(/--filter (\S+) run ([\w:]+)/g)].map(([, name, script]) => {
    const owner = packageNamed(name)
    assert.ok(owner, `${WORKFLOW} runs a script of ${name}, which is no workspace package`)
    return { dir: owner.dir, command: owner.manifest.scripts[script] }
  })
}

/** The files a package script runs with node, as repository paths. */
const nodeFiles = ({ dir, command }) =>
  [...command.matchAll(/\bnode (\S+\.mjs)\b/g)].map(([, file]) => path.join(dir, file))

const URL_BASE = /const (\w+) = new URL\("([^"]+\/)", import\.meta\.url\)/g
const URL_READ = /new URL\(\s*["`]([^"`]+)["`],\s*(import\.meta\.url|\w+)\)/g
const CWD_READ = /\bresolve\("([^"]+)"\)/g
const PLACEHOLDER = /\$\{[^}]+\}/
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/** A file name with a `${…}` in it, as every file of its folder it can name. */
function filesNamedBy(target) {
  const parts = path.basename(target).split(PLACEHOLDER).map(escapeRegExp)
  const names = new RegExp(`^${parts.join("[\\w-]+")}$`)
  const dir = path.dirname(target)
  return readdirSync(path.join(repoRoot, dir))
    .filter((name) => names.test(name))
    .map((name) => path.join(dir, name))
}

/**
 * What a script reads beside its imports: `new URL("…", import.meta.url)` or a base such a URL
 * names, and `resolve("…")` from the package's folder, where pnpm runs its scripts.
 */
function readFiles(file, source, packageDir) {
  const bases = new Map([["import.meta.url", path.dirname(file)]])
  for (const [, name, folder] of source.matchAll(URL_BASE)) {
    bases.set(name, path.join(path.dirname(file), folder))
  }
  const reads = []
  for (const [, quoted, base] of source.matchAll(URL_READ)) {
    const from = bases.get(base)
    if (from === undefined || quoted.endsWith("/")) continue
    const target = path.join(from, quoted)
    reads.push(...(PLACEHOLDER.test(quoted) ? filesNamedBy(target) : [target]))
  }
  for (const [, quoted] of source.matchAll(CWD_READ)) {
    const target = path.join(packageDir, quoted)
    if (existsSync(path.join(repoRoot, target)) && statSync(path.join(repoRoot, target)).isFile()) {
      reads.push(target)
    }
  }
  return reads
}

/** A workspace import's file: its export's target, a build mapped onto its source. */
function workspaceSource(specifier) {
  const match = /^(@miragon\/pulse-[\w-]+)(\/.*)?$/.exec(specifier)
  const owner = match && packageNamed(match[1])
  if (!owner || !match) return undefined
  const exported = owner.manifest.exports?.[`.${match[2] ?? ""}`]
  const target = typeof exported === "string" ? exported : exported?.import
  return path.join(owner.dir, target.replace(/^\.\/dist\//, "./src/").replace(/\.js$/, ".ts"))
}

const ownerDir = (file) =>
  packages.find(({ dir }) => file.startsWith(`${dir}/`))?.dir ?? path.dirname(file)

/** The scripts the job runs, walked through their imports and reads. */
function scriptReads() {
  const seen = new Set()
  const queue = jobScripts().flatMap(nodeFiles)
  while (queue.length > 0) {
    const file = /** @type {string} */ (queue.pop())
    if (seen.has(file)) continue
    seen.add(file)
    if (!file.endsWith(".mjs")) continue
    const source = readFileSync(path.join(repoRoot, file), "utf8")
    for (const [, specifier] of source.matchAll(/^import\b[\s\S]*?\bfrom\s+"([^"]+)"/gm)) {
      const resolved = specifier.startsWith(".")
        ? path.join(path.dirname(file), specifier)
        : workspaceSource(specifier)
      if (resolved !== undefined) queue.push(resolved)
    }
    queue.push(...readFiles(file, source, ownerDir(file)))
  }
  return [...seen].sort()
}

/** The manifests of the packages the extension bundles: its workspace dependencies, transitively. */
function bundledPackages() {
  const app = packages.find(({ dir }) => dir === APP)
  const dependents = (dir) => withDependents([dir], packages)
  return packages
    .filter(({ dir }) => dir !== APP && app !== undefined && dependents(dir).has(APP))
    .map(({ dir }) => `${dir}/package.json`)
    .sort()
}

describe("the vscode-camunda8 scope", () => {
  it("is a scope of the changes job, and the legs' workflow runs it", () => {
    assert.ok(SCOPES.includes("vscode-camunda8"))
    assert.ok(scopes(WORKFLOW).includes("vscode-camunda8"))
    assert.ok(scopes(".github/workflows/ci.yml").includes("vscode-camunda8"))
    assert.ok(!scopes(".github/workflows/mutation-nightly.yml").includes("vscode-camunda8"))
  })

  it("turns the e2e on for the extension, the Camunda 8 family and what they share", () => {
    for (const file of [
      `${APP}/src/host/extension.ts`,
      `${APP}/scripts/e2e-c8.mjs`,
      `${APP}/scripts/support/e2e-driver.mjs`,
      `${APP}/test/smoke/workspace/.keep.json`,
      `${ADAPTER}/scripts/c8.mjs`,
      `${ADAPTER}/scripts/local-cluster.mjs`,
      `${ADAPTER}/src/index.ts`,
      `${ADAPTER}/test/support/keycloak-realm.json`,
      "packages/connectors/c8/c8-core/src/c8-runtime.ts",
      "packages/connectors/c8/c8-core/world/order.bpmn",
      "packages/connectors/engine/engine-core/src/index.ts",
      "packages/core/runtime-view/src/core/index.ts",
      "packages/core/profile/src/index.ts",
      "packages/core/http/src/oauth/client-credentials.ts",
      "packages/core/ui/src/theme.css",
      "packages/core/blocks/src/index.ts",
      "packages/core/board/src/index.ts",
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(inScope(file), file)
    }
  })

  it("leaves it off for the Camunda 7 family, prose and what the extension does not bundle", () => {
    for (const file of [
      "packages/connectors/c7/c7-adapter/src/index.ts",
      "packages/connectors/c7/c7-core/src/runtime/c7-runtime.ts",
      "packages/connectors/c7/c7-client/package.json",
      `${APP}/README.md`,
      `${ADAPTER}/README.md`,
      "docs/vscode/camunda8.md",
      "packages/core/widget-shell/src/caller.ts",
      "packages/connectors/engine/engine-connector/src/module.ts",
      "apps/mcp-server/src/app.ts",
      "apps/cli/src/cli/argv.ts",
      "apps/orca/src/worker/main.ts",
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(!inScope(file), file)
    }
  })

  it("leaves the Camunda 7 family to the extension's other checks, the smoke among them", () => {
    const read = scopes("packages/connectors/c7/c7-adapter/src/index.ts")
    assert.ok(read.includes("vscode") && !read.includes("vscode-camunda8"))
  })

  it("adds to what a file runs besides: the Camunda 8 adapter's src runs its conformance too", () => {
    const read = scopes(`${ADAPTER}/src/index.ts`)
    assert.ok(read.includes("camunda8") && read.includes("vscode-camunda8"))
  })
})

describe("the vscode-camunda8 scope, read from what the e2e's job runs", () => {
  const reads = scriptReads()
  const bundled = bundledPackages()

  it("walks the job's scripts, their imports and the files they read", () => {
    assert.deepEqual(
      jobScripts().map(({ command }) => command),
      [
        "node scripts/c8.mjs up",
        "node scripts/build.mjs && node scripts/e2e-c8.mjs",
        "node scripts/c8.mjs down",
      ],
    )
    for (const file of [
      `${APP}/scripts/build.mjs`,
      `${APP}/scripts/e2e-c8.mjs`,
      `${APP}/scripts/support/e2e-driver.mjs`,
      `${APP}/scripts/support/config-home.mjs`,
      `${APP}/scripts/support/webview-parts.mjs`,
      "packages/core/runtime-view/scripts/webview-build-options.mjs",
      `${ADAPTER}/scripts/c8.mjs`,
      `${ADAPTER}/scripts/local-cluster.mjs`,
      `${ADAPTER}/test/support/cluster-settings.json`,
      `${ADAPTER}/test/support/keycloak-realm.json`,
      "packages/connectors/c8/c8-core/world/order.bpmn",
      "packages/connectors/c8/c8-core/world/dispatch.bpmn",
    ]) {
      assert.ok(reads.includes(file), file)
    }
  })

  it("holds every file the job's scripts import or read, each existing, to the scope", () => {
    for (const file of reads) {
      assert.ok(existsSync(path.join(repoRoot, file)), `${file} does not exist`)
    }
    assert.deepEqual(
      reads.filter((file) => !inScope(file)),
      [],
      "the e2e's job reads these files, which leave the vscode-camunda8 scope off",
    )
  })

  it("holds every package the extension bundles to the scope, the Camunda 7 family aside", () => {
    assert.ok(bundled.includes(`${ADAPTER}/package.json`))
    assert.ok(bundled.includes("packages/connectors/c7/c7-adapter/package.json"))
    assert.deepEqual(
      bundled.filter((file) => !CAMUNDA7_FAMILY.test(file) && !inScope(file)),
      [],
      "the extension bundles these packages, which leave the vscode-camunda8 scope off",
    )
    assert.deepEqual(
      bundled.filter((file) => CAMUNDA7_FAMILY.test(file) && inScope(file)),
      [],
    )
  })
})
