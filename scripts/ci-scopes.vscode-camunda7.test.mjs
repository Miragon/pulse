// @ts-check
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { SCOPES, scopesFor } from "./ci-scopes.mjs"
import { bundledPackages, jobScripts, scriptReads } from "./e2e-script-reads.mjs"

/**
 * The vscode-camunda7 scope of scripts/ci-scopes.mjs starts Pulse for VS Code's e2e on Camunda 7
 * (the job vscode-e2e of ci.yml) for what it reads. The walk (e2e-script-reads.mjs) starts at the
 * commands of that job and follows the package scripts they run (engine:up, test:e2e, engine:down),
 * what those import and read (c7-core's world, the workspace the suite copies), and the packages
 * the extension bundles, so a step that comes to read a file outside the scope fails here until the
 * scope names it. The Camunda 8 family stays out by decision, as the Camunda 7 family stays out of
 * the vscode-camunda8 scope: the extension bundles it, which the VS Code smoke checks, and the e2e
 * reads no engine through it.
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
const inScope = (file) => scopesFor([file], packages).has("vscode-camunda7")

const APP = "apps/vscode"
const C7_CORE = "packages/connectors/c7/c7-core"
const CAMUNDA8_FAMILY = /^packages\/connectors\/c8\//
const WORKFLOW = ".github/workflows/ci.yml"

const workspace = { root: repoRoot, packages }
/** The commands of the e2e's job, one per line. */
const jobRuns = () =>
  parse(readFileSync(path.join(repoRoot, WORKFLOW), "utf8"))
    .jobs["vscode-e2e"].steps.map((/** @type {any} */ step) => String(step.run ?? ""))
    .join("\n")

describe("the vscode-camunda7 scope", () => {
  it("is a scope of the changes job, which ci.yml runs and the Camunda 8 legs' workflow does not", () => {
    assert.ok(SCOPES.includes("vscode-camunda7"))
    assert.ok(scopes(WORKFLOW).includes("vscode-camunda7"))
    assert.ok(!scopes(".github/workflows/engines-camunda8.yml").includes("vscode-camunda7"))
    assert.ok(!scopes(".github/workflows/mutation-nightly.yml").includes("vscode-camunda7"))
  })

  it("turns the e2e on for the extension, the Camunda 7 family and what they share", () => {
    for (const file of [
      `${APP}/src/host/extension.ts`,
      `${APP}/scripts/e2e.mjs`,
      `${APP}/scripts/engine.mjs`,
      `${APP}/scripts/support/containers.mjs`,
      `${APP}/scripts/support/e2e-driver.mjs`,
      `${APP}/dev/host/workspace/.pulse.json`,
      "packages/connectors/c7/c7-adapter/src/index.ts",
      `${C7_CORE}/src/runtime/c7-runtime.ts`,
      `${C7_CORE}/world/order.bpmn`,
      "packages/connectors/engine/engine-core/src/index.ts",
      "packages/core/runtime-view/src/core/index.ts",
      "packages/core/profile/src/index.ts",
      "packages/core/http/src/http.ts",
      "packages/core/ui/src/theme.css",
      "packages/core/blocks/src/index.ts",
      "packages/core/board/src/index.ts",
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(inScope(file), file)
    }
  })

  it("leaves it off for the Camunda 8 family, prose and what the extension does not bundle", () => {
    for (const file of [
      "packages/connectors/c8/c8-adapter/src/index.ts",
      "packages/connectors/c8/c8-adapter/scripts/c8.mjs",
      "packages/connectors/c8/c8-core/src/c8-runtime.ts",
      "packages/connectors/c7/c7-client/package.json",
      `${APP}/README.md`,
      "docs/vscode/installation.md",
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

  it("splits the families between the two e2e suites, and runs both for what they share", () => {
    assert.ok(
      !scopes("packages/connectors/c8/c8-core/src/c8-runtime.ts").includes("vscode-camunda7"),
    )
    assert.ok(
      scopes("packages/connectors/c8/c8-core/src/c8-runtime.ts").includes("vscode-camunda8"),
    )
    assert.ok(!scopes(`${C7_CORE}/src/runtime/c7-runtime.ts`).includes("vscode-camunda8"))
    const shared = scopes("packages/core/runtime-view/src/core/index.ts")
    assert.ok(shared.includes("vscode-camunda7") && shared.includes("vscode-camunda8"))
  })

  it("adds to what a file runs besides: the C7 adapter's src runs its conformance and the smoke", () => {
    const read = scopes("packages/connectors/c7/c7-adapter/src/index.ts")
    assert.ok(read.includes("vscode") && read.includes("vscode-camunda7"))
  })
})

describe("the vscode-camunda7 scope, read from what the e2e's job runs", () => {
  /** @type {string[]} */
  let reads = []
  /** @type {string[]} */
  let bundled = []
  // Read in a hook, never while the suite is built: Node 22, a local run on .nvmrc, prints a
  // throw there as not ok and still exits 0, so it would pass with a file gone (CI runs Node 24).
  before(() => {
    reads = scriptReads(workspace, jobRuns())
    bundled = bundledPackages(workspace, APP)
  })

  it("walks the job's scripts, their imports and the files they read", () => {
    assert.deepEqual(
      jobScripts(workspace, jobRuns()).map(({ command }) => command),
      [
        "node scripts/engine.mjs up",
        "node scripts/build.mjs && node scripts/e2e.mjs",
        "node scripts/engine.mjs down",
      ],
    )
    for (const file of [
      `${APP}/scripts/build.mjs`,
      `${APP}/scripts/engine.mjs`,
      `${APP}/scripts/e2e.mjs`,
      `${APP}/scripts/support/containers.mjs`,
      `${APP}/scripts/support/engine-client.mjs`,
      `${APP}/scripts/support/e2e-driver.mjs`,
      `${APP}/scripts/support/config-home.mjs`,
      `${APP}/scripts/support/webview-parts.mjs`,
      `${APP}/dev/host/workspace/.pulse.json`,
      `${APP}/dev/host/workspace/order.bpmn`,
      `${APP}/dev/host/workspace/order-draft.bpmn`,
      `${APP}/dev/host/workspace/.vscode/settings.json`,
      "packages/core/runtime-view/scripts/webview-build-options.mjs",
      `${C7_CORE}/world/label.bpmn`,
      `${C7_CORE}/world/order.bpmn`,
      `${C7_CORE}/world/dispatch.bpmn`,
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
      "the e2e's job reads these files, which leave the vscode-camunda7 scope off",
    )
  })

  it("holds every package the extension bundles to the scope, the Camunda 8 family aside", () => {
    assert.ok(bundled.includes("packages/connectors/c7/c7-adapter/package.json"))
    assert.ok(bundled.includes("packages/connectors/c8/c8-adapter/package.json"))
    assert.deepEqual(
      bundled.filter((file) => !CAMUNDA8_FAMILY.test(file) && !inScope(file)),
      [],
      "the extension bundles these packages, which leave the vscode-camunda7 scope off",
    )
    assert.deepEqual(
      bundled.filter((file) => CAMUNDA8_FAMILY.test(file) && inScope(file)),
      [],
    )
  })
})
