// @ts-check
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { importedFiles } from "./ci-scopes-imports.mjs"
import { scopesFor } from "./ci-scopes.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * The scopes of scripts/ci-scopes.mjs that start an engine suite, held to what the suite reads:
 * the MCP server's suites on Camunda 7 (mcp-engines), its suite and the C8 adapter's on a cluster
 * (camunda8) and the CLI's on a cluster, which runs the CLI's bundle (cli-camunda8, #941). The walk
 * reads each suite's imports and the files it reads, the bundle as the sources it is built from, so
 * a suite that comes to import a file outside its scope fails here until the scope names it. It
 * stops at shipped code; ci-scopes.imports.test.mjs reads on from there.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packages = readWorkspace(repoRoot)
const workspace = { root: repoRoot, packages }

/** @param {string} file @param {string} scope */
const inScope = (file, scope) => scopesFor([file], packages).has(scope)

const ADAPTER = "packages/connectors/c8/c8-adapter"
const CONNECTOR = "packages/connectors/engine/engine-connector"
const CLI = "apps/cli"
/** Each engine suite with the scope that runs it. */
const SUITES = [
  { suite: `${CONNECTOR}/src/lib/core-adapter/c7-runtime.engine.test.ts`, scope: "mcp-engines" },
  { suite: `${CONNECTOR}/src/lib/core-adapter/status-world.engine.test.ts`, scope: "mcp-engines" },
  { suite: `${ADAPTER}/test/c8-conformance.engine.test.ts`, scope: "camunda8" },
  { suite: `${CONNECTOR}/src/lib/core-adapter/c8-runtime.engine.test.ts`, scope: "camunda8" },
  { suite: `${CLI}/test/integration/camunda8.it.test.ts`, scope: "cli-camunda8" },
]

const URL_READ = /new URL\(\s*["`]([^"`]+)["`],\s*import\.meta\.url,?\s*\)/g
const PLACEHOLDER = /\$\{[^}]+\}/
/**
 * The builds a suite runs, each by the entry tsdown bundles it from (its tsdown.config.ts): the
 * walk reads a build as the sources it is built from. A build it cannot follow stays a read, which
 * fails the scope.
 */
const BUNDLES = new Map([[`${CLI}/dist/pulse-cli.js`, `${CLI}/src/bin/pulse-cli.ts`]])
/** What a bundle imports for Camunda 7 alone, out of the scope as the Camunda 7 family is. */
const CAMUNDA7_ALONE = /^packages\/(?:connectors\/c7\/|core\/migration-plan\/)/
const escapeRegExp = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * The files a file reads beside its imports (`new URL("…", import.meta.url)`, also with a trailing
 * comma): a name as written, a build as its entry, a name with a `${…}` in it as every file of its
 * folder it can name.
 */
function readFiles(file, source) {
  const reads = []
  for (const [, quoted] of source.matchAll(URL_READ)) {
    if (quoted.endsWith("/")) continue
    const target = path.join(path.dirname(file), quoted)
    if (!PLACEHOLDER.test(quoted)) {
      reads.push(BUNDLES.get(target) ?? target)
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

/**
 * Every source a bundle is built from: its package's files whole from the entry, another package by
 * its entry. The pages `pulse guide` prints, text the bundle holds (tsdown's .md loader), are no code.
 */
function bundleSources(entry) {
  const own = `${entry.slice(0, entry.indexOf("/src/"))}/`
  const seen = new Set()
  const queue = [entry]
  while (queue.length > 0) {
    const file = /** @type {string} */ (queue.pop())
    if (seen.has(file) || file.endsWith(".md")) continue
    seen.add(file)
    if (!file.startsWith(own) || !file.endsWith(".ts")) continue
    queue.push(...importedFiles(workspace, file))
  }
  return [...seen]
}

/**
 * Every repository file the suites import or read: test files whole, a build as its sources but
 * what it imports for Camunda 7 alone, the rest by their entry.
 */
function suiteReads(/** @type {string} */ suite) {
  const seen = new Set()
  const queue = [suite]
  while (queue.length > 0) {
    const file = /** @type {string} */ (queue.pop())
    if (seen.has(file)) continue
    seen.add(file)
    if ([...BUNDLES.values()].includes(file)) {
      queue.push(...bundleSources(file).filter((source) => !CAMUNDA7_ALONE.test(source)))
    }
    const walked = /\/test\/|\.test-support\.ts$|\.engine\.test\.ts$/.test(file)
    if (!walked || !file.endsWith(".ts")) continue
    queue.push(...importedFiles(workspace, file))
    queue.push(...readFiles(file, readFileSync(path.join(repoRoot, file), "utf8")))
  }
  return [...seen].sort()
}

describe("the scopes of the engine suites, read from the suites' imports", () => {
  /** @type {Map<string, string[]>} */
  const reads = new Map()
  /** @param {string} scope */
  const readIn = (scope) =>
    SUITES.filter((suite) => suite.scope === scope).flatMap(({ suite }) => reads.get(suite) ?? [])
  // Read in a hook, never while the suite is built: Node 22, a local run on .nvmrc, prints a
  // throw there as not ok and still exits 0, so it would pass with a file gone (CI runs Node 24).
  before(() => {
    for (const { suite } of SUITES) reads.set(suite, suiteReads(suite))
  })

  it("walks the suites, their support and the files they read", () => {
    for (const [scope, files] of Object.entries({
      "mcp-engines": [
        `${CONNECTOR}/src/data/board-data.ts`,
        `${CONNECTOR}/src/lib/core-adapter/process-numbers.test-support.ts`,
        "packages/connectors/c7/c7-core/world/order.bpmn",
        "packages/core/widget-shell/src/testing/index.ts",
      ],
      camunda8: [
        `${ADAPTER}/test/support/seed-world.ts`,
        `${ADAPTER}/test/support/cluster-settings.json`,
        `${ADAPTER}/src/index.ts`,
        `${CONNECTOR}/src/lib/core-adapter/c8-stack.test-support.ts`,
        `${CONNECTOR}/src/plugin.ts`,
        "packages/connectors/c8/c8-core/world/order.bpmn",
        "packages/core/widget-shell/src/testing/index.ts",
      ],
      "cli-camunda8": [
        `${CLI}/test/integration/camunda8/cluster.ts`,
        `${ADAPTER}/test/support/cluster-settings.json`,
        `${ADAPTER}/test/support/keycloak-realm.json`,
        "packages/connectors/c8/c8-core/world/order.bpmn",
        `${CLI}/test/integration/support/process.ts`,
        `${CLI}/src/config/types.ts`,
        // The CLI's bundle as its sources, from its entry.
        `${CLI}/src/bin/pulse-cli.ts`,
        `${CLI}/src/cli/program.ts`,
        `${CLI}/src/engines/index.ts`,
        `${CLI}/src/config/resolve-none.ts`,
        `${CLI}/src/generated/catalog.json`,
      ],
    })) {
      for (const file of files) assert.ok(readIn(scope).includes(file), `${scope}: ${file}`)
    }
    assert.ok(!readIn("cli-camunda8").includes(`${CLI}/dist/pulse-cli.js`))
    assert.ok(!readIn("camunda8").some((file) => file.startsWith(`${CLI}/`)))
  })

  it("reads the CLI's bundle from tsdown's entry, but what it imports for Camunda 7 alone", () => {
    const tsdown = readFileSync(path.join(repoRoot, CLI, "tsdown.config.ts"), "utf8")
    assert.ok(tsdown.includes(`entry: { "pulse-cli": "src/bin/pulse-cli.ts" }`))
    assert.deepEqual(
      bundleSources(`${CLI}/src/bin/pulse-cli.ts`)
        .filter((file) => CAMUNDA7_ALONE.test(file))
        .sort(),
      ["packages/connectors/c7/c7-core/src/index.ts", "packages/core/migration-plan/src/index.ts"],
    )
  })

  it("names every engine suite of the connector and of the C8 adapter", () => {
    const named = SUITES.map(({ suite }) => suite).filter((suite) => !suite.startsWith(`${CLI}/`))
    const suites = [`${CONNECTOR}/src/lib/core-adapter`, `${ADAPTER}/test`].flatMap((dir) =>
      readdirSync(path.join(repoRoot, dir))
        .filter((name) => name.endsWith(".engine.test.ts"))
        .map((name) => `${dir}/${name}`),
    )
    assert.deepEqual(suites.sort(), named.sort())
  })

  it("holds every file a suite imports or reads, each existing, to the suite's scope", () => {
    for (const { suite, scope } of SUITES) {
      const read = reads.get(suite) ?? []
      for (const file of read) {
        assert.ok(existsSync(path.join(repoRoot, file)), `${file} does not exist`)
      }
      assert.deepEqual(
        read.filter((file) => !inScope(file, scope)),
        [],
        `${suite} reads these files, which leave the ${scope} scope off`,
      )
    }
  })
})
