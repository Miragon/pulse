// @ts-check
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { SCOPES, scopesFor } from "./ci-scopes.mjs"

/**
 * The camunda8 scope of scripts/ci-scopes.mjs starts the Camunda 8 legs (engines-camunda8.yml) for
 * what the two Camunda 8 suites read: the C8 adapter's conformance suite and the MCP server's
 * Camunda 8 suite. The plants hold a Camunda 8 file in and a file outside it out; the import walk
 * reads the suites' imports and the files they read, so a suite that comes to import a file
 * outside the scope fails here until the scope names it.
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
const inScope = (file) => scopesFor([file], packages).has("camunda8")

const ADAPTER = "packages/connectors/c8/c8-adapter"
const CONNECTOR = "packages/connectors/engine/engine-connector"
const SUITES = [
  `${ADAPTER}/test/c8-conformance.engine.test.ts`,
  `${CONNECTOR}/src/lib/core-adapter/c8-runtime.engine.test.ts`,
]

describe("the camunda8 scope", () => {
  it("is a scope of the changes job", () => {
    assert.ok(SCOPES.includes("camunda8"))
  })

  it("runs the Camunda 8 legs and lint:github for the legs' workflow", () => {
    assert.deepEqual(scopes(".github/workflows/engines-camunda8.yml"), [
      "camunda8",
      "typescript",
      "vscode-camunda8",
    ])
    assert.ok(scopes(".github/workflows/ci.yml").includes("camunda8"))
    assert.ok(!scopes(".github/workflows/mutation-nightly.yml").includes("camunda8"))
  })

  it("turns the legs on for a Camunda 8 file: the suites, their support, the code they run", () => {
    for (const file of [
      ...SUITES,
      `${ADAPTER}/test/support/engine-container.ts`,
      `${ADAPTER}/test/support/job-worker-tasks.ts`,
      `${ADAPTER}/test/support/cluster-settings.json`,
      `${ADAPTER}/test/support/keycloak-realm.json`,
      `${ADAPTER}/src/wire/camunda-wire.ts`,
      `${ADAPTER}/package.json`,
      `${ADAPTER}/vitest.engines.config.ts`,
      "packages/connectors/c8/c8-core/src/c8-runtime.ts",
      "packages/connectors/c8/c8-core/src/testing/board-engine.json",
      "packages/connectors/c8/c8-core/world/waits.bpmn",
      "packages/connectors/c8/c8-core/world/job-worker-task.bpmn",
      "packages/connectors/engine/engine-core/src/testing/conformance/laws/engine-laws.ts",
      "packages/core/http/src/oauth/client-credentials.ts",
      "packages/core/profile/src/index.ts",
      "packages/core/board/src/builder/board-builder.ts",
      "packages/core/screens/src/builder/process-screen.ts",
      "packages/core/widget-shell/src/testing/module-server.ts",
      `${CONNECTOR}/src/lib/core-adapter/c8-cluster.test-support.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-stack.test-support.ts`,
      `${CONNECTOR}/src/lib/engine/c8-connection.ts`,
      `${CONNECTOR}/src/lib/engine/served-engines.ts`,
      `${CONNECTOR}/src/module.ts`,
      `${CONNECTOR}/src/plugin.ts`,
      `${CONNECTOR}/src/engine-profiles.ts`,
      `${CONNECTOR}/src/providers/camunda8.ts`,
      `${CONNECTOR}/src/data/board-data.ts`,
      `${CONNECTOR}/src/data/screen-feeds.ts`,
      `${CONNECTOR}/src/data/screens/find-data.ts`,
      `${CONNECTOR}/src/data/screens/instance-list-form.ts`,
      `${CONNECTOR}/src/lib/engine/dialect-arguments.ts`,
      `${CONNECTOR}/src/widget-tools/cockpit.ts`,
      // The cockpit's offer by the routes' marks and its routes' feeds (#767 C1).
      `${CONNECTOR}/src/widget-tools/cockpit-offer.ts`,
      `${CONNECTOR}/src/data/route-feeds.ts`,
      // The overview's and the incidents' read of a cluster, and what opens them (#767 C2).
      `${CONNECTOR}/src/data/contract/cluster-health.ts`,
      `${CONNECTOR}/src/data/contract/cluster-incidents.ts`,
      `${CONNECTOR}/src/data/routes.ts`,
      `${CONNECTOR}/src/data/cockpit-start.ts`,
      `${CONNECTOR}/src/data/health-processes.ts`,
      `${CONNECTOR}/src/lib/shared/outside-facts.ts`,
      // The process's read of a cluster, and what it reads besides (#767 C4).
      `${CONNECTOR}/src/data/contract/cluster-process.ts`,
      `${CONNECTOR}/src/data/screens/process-screen-data.ts`,
      `${CONNECTOR}/src/data/cluster-incident-scan.ts`,
      // An instance's and its history's read of a cluster, over the web app's instance screen
      // (#767 C5).
      `${CONNECTOR}/src/data/contract/cluster-instance.ts`,
      `${CONNECTOR}/src/data/contract/cluster-instance-read.ts`,
      `${CONNECTOR}/src/data/contract/cluster-history.ts`,
      `${CONNECTOR}/src/data/screens/instance-screen-data.ts`,
      "packages/core/screens/src/builder/instance-screen.ts",
      // A cause's and an activity's incidents on a cluster, and what they share (#767 C7).
      `${CONNECTOR}/src/data/contract/cluster-cause.ts`,
      `${CONNECTOR}/src/data/contract/cluster-activities.ts`,
      `${CONNECTOR}/src/data/contract/cluster-activity-incidents.ts`,
      `${CONNECTOR}/src/data/cluster-detail-data.ts`,
      `${CONNECTOR}/src/data/id-search.ts`,
      `${CONNECTOR}/src/data/start-reroute.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-causes.test-support.ts`,
      // An instance's inspection on a cluster, its tool, the selection's rule and reasons it
      // shares with Camunda 7's and their words (#841 M1).
      "packages/connectors/c7/c7-core/src/select.ts",
      "packages/connectors/c7/c7-core/src/errors.ts",
      `${CONNECTOR}/src/data/cluster-inspect.ts`,
      `${CONNECTOR}/src/data/cluster-inspect-view.ts`,
      `${CONNECTOR}/src/tools/process-instances.ts`,
      `${CONNECTOR}/src/lib/core-adapter/workflow-errors.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-inspect.test-support.ts`,
      // Each element's jobs without retries on a cluster, and those that name no element
      // (#841 J6).
      `${CONNECTOR}/src/data/contract/element-failed-jobs.ts`,
      `${CONNECTOR}/src/lib/engine/jobs-without-element.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-activity-counts.test-support.ts`,
      // Each element's open user tasks on a cluster, the sum it shares with Camunda 7's (#841 U3).
      `${CONNECTOR}/src/data/contract/element-open-tasks.ts`,
      `${CONNECTOR}/src/data/contract/element-scopes.ts`,
      `${CONNECTOR}/src/data/activity-open-tasks.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-open-tasks.test-support.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-open-tasks-reads.test-support.ts`,
      "packages/connectors/c8/c8-core/world/job-worker-task.bpmn",
      // An instance's variables on a cluster, the value it shares with the inspection (#841 M3).
      `${CONNECTOR}/src/data/cluster-variables.ts`,
      `${CONNECTOR}/src/data/cluster-variable-value.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-variables.test-support.ts`,
      "packages/connectors/c8/c8-core/world/waits.bpmn",
      // An incident's ticket draft on a cluster, its input and the draft it shares (#841 M4).
      `${CONNECTOR}/src/tools/incident-issue.ts`,
      `${CONNECTOR}/src/schemas/incidents.ts`,
      `${CONNECTOR}/src/lib/mcp/incident-issue-draft.ts`,
      `${CONNECTOR}/src/data/contract/cluster-incident-issue.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-incident-issue.test-support.ts`,
      // The model's incident list narrowed by its filters, its check (#841 M5).
      `${CONNECTOR}/src/lib/core-adapter/incident-filters.test-support.ts`,
      `${CONNECTOR}/vitest.engines.config.ts`,
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(inScope(file), file)
    }
  })

  it("leaves them off for a file outside it: unit tests, other tools, Camunda 7, the editors", () => {
    for (const file of [
      `${ADAPTER}/test/c8-board-numbers.test.ts`,
      `${ADAPTER}/test/wire/transport-cases.test.ts`,
      `${ADAPTER}/test/support/fake-camunda-rest.ts`,
      `${ADAPTER}/test/architecture/engine-config.test.ts`,
      `${ADAPTER}/scripts/c8.mjs`,
      `${ADAPTER}/README.md`,
      "packages/connectors/c8/c8-core/test/c8-runtime.test.ts",
      "packages/connectors/engine/engine-core/test/conformance-kit.test.ts",
      "packages/core/widget-shell/src/composed-server.ts",
      `${CONNECTOR}/src/lib/core-adapter/engine-port.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c7-runtime.engine.test.ts`,
      `${CONNECTOR}/src/tools/history.ts`,
      `${CONNECTOR}/src/data/screens/find-data.numbers.test.ts`,
      `${CONNECTOR}/src/providers/operaton.ts`,
      `${CONNECTOR}/src/widgets/views.tsx`,
      "packages/connectors/c7/c7-core/src/runtime/c7-runtime.ts",
      "packages/connectors/c7/c7-adapter/src/index.ts",
      "packages/core/runtime-view/src/core/index.ts",
      "apps/mcp-server/src/app.ts",
      "apps/vscode/src/host/extension.ts",
      "docs/vscode/camunda8.md",
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(!inScope(file), file)
    }
  })

  it("adds to every other rule a file matches: the transport runs both engine matrices", () => {
    for (const file of [
      "packages/core/http/src/http.ts",
      "packages/connectors/engine/engine-core/src/model/root-causes.ts",
      `${CONNECTOR}/src/lib/engine/engine-runtime.ts`,
    ]) {
      const read = scopes(file)
      assert.ok(read.includes("camunda8") && read.includes("mcp-engines"), file)
    }
  })

  it("leaves the Camunda 7 legs off for c8-core, which only the Camunda 8 legs run", () => {
    for (const file of [
      "packages/connectors/c8/c8-core/src/c8-runtime.ts",
      "packages/connectors/c8/c8-core/world/order.bpmn",
    ]) {
      assert.ok(inScope(file), file)
      assert.ok(!scopes(file).includes("mcp-engines"), file)
    }
  })
})

/** The specifiers a file imports for their values: `import type` and `export type` stay out. */
function valueImports(source) {
  const specifiers = []
  const statement = /^(?:import|export)\b([\s\S]*?)\bfrom\s+"([^"]+)"|^import\s+"([^"]+)"/gm
  for (const [, clause = "", from, bare] of source.matchAll(statement)) {
    if (bare !== undefined) specifiers.push(bare)
    else if (!/^\s*type\b/.test(clause)) specifiers.push(from)
  }
  return specifiers
}

const URL_READ = /new URL\(\s*["`]([^"`]+)["`],\s*import\.meta\.url\)/g
const PLACEHOLDER = /\$\{[^}]+\}/
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * The files a file reads beside its imports (`new URL("…", import.meta.url)`): a name as written,
 * a name with a `${…}` in it as every file of its folder it can name.
 */
function readFiles(file, source) {
  const reads = []
  for (const [, quoted] of source.matchAll(URL_READ)) {
    if (quoted.endsWith("/")) continue
    const target = path.join(path.dirname(file), quoted)
    if (!PLACEHOLDER.test(quoted)) {
      reads.push(target)
      continue
    }
    const parts = path.basename(target).split(PLACEHOLDER).map(escapeRegExp)
    const names = new RegExp(`^${parts.join("[\\w-]+")}$`)
    const dir = path.dirname(target)
    const named = readdirSync(path.join(repoRoot, dir)).filter((name) => names.test(name))
    reads.push(...(named.length > 0 ? named.map((name) => path.join(dir, name)) : [target]))
  }
  return reads
}

/** A workspace import's source file: its export's dist path mapped onto src. */
function workspaceSource(specifier) {
  const match = /^(@miragon\/pulse-[\w-]+)(\/.*)?$/.exec(specifier)
  const owner = match && packages.find(({ manifest }) => manifest.name === match[1])
  if (!owner || !match) return undefined
  const exported = owner.manifest.exports?.[`.${match[2] ?? ""}`]
  const target = typeof exported === "string" ? exported : exported?.import
  return path.join(owner.dir, target.replace(/^\.\/dist\//, "./src/").replace(/\.js$/, ".ts"))
}

/** Every repository file the suites import or read: test files whole, the rest by their entry. */
function suiteReads() {
  const seen = new Set()
  const queue = [...SUITES]
  while (queue.length > 0) {
    const file = /** @type {string} */ (queue.pop())
    if (seen.has(file)) continue
    seen.add(file)
    const walked = /\/test\/|\.test-support\.ts$|\.engine\.test\.ts$/.test(file)
    if (!walked || !file.endsWith(".ts")) continue
    const source = readFileSync(path.join(repoRoot, file), "utf8")
    for (const specifier of valueImports(source)) {
      const resolved = specifier.startsWith(".")
        ? path.join(path.dirname(file), specifier).replace(/\.js$/, ".ts")
        : workspaceSource(specifier)
      if (resolved !== undefined) queue.push(resolved)
    }
    queue.push(...readFiles(file, source))
  }
  return [...seen].sort()
}

describe("the camunda8 scope, read from the suites' imports", () => {
  /** @type {string[]} */
  let reads = []
  // Read in a hook, never while the suite is built: Node 22, a local run on .nvmrc, prints a
  // throw there as not ok and still exits 0, so it would pass with a file gone (CI runs Node 24).
  before(() => {
    reads = suiteReads()
  })

  it("walks the suites, their support and the files they read", () => {
    for (const file of [
      `${ADAPTER}/test/support/seed-world.ts`,
      `${ADAPTER}/test/support/cluster-settings.json`,
      `${ADAPTER}/src/index.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-stack.test-support.ts`,
      `${CONNECTOR}/src/plugin.ts`,
      "packages/connectors/c8/c8-core/world/order.bpmn",
      "packages/core/widget-shell/src/testing/index.ts",
    ]) {
      assert.ok(reads.includes(file), file)
    }
  })

  it("holds every file a suite imports or reads, each existing, to the scope", () => {
    for (const file of reads) {
      assert.ok(existsSync(path.join(repoRoot, file)), `${file} does not exist`)
    }
    assert.deepEqual(
      reads.filter((file) => !inScope(file)),
      [],
      "a Camunda 8 suite reads these files, which leave the camunda8 scope off",
    )
  })
})
