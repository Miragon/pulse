// @ts-check
import assert from "node:assert/strict"
import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import { before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { scopesFor } from "./ci-scopes.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * The engine legs of scripts/ci-scopes.mjs for engine-connector, whose two engine suites run the
 * module through its plugin: Camunda 7's in the mcp-engines scope, Camunda 8's in the camunda8
 * scope. The rules take the module's server source whole, so a new or split file starts both legs
 * without an edit here or there. Its widgets, their words (src/messages) and its unit tests are
 * run by no engine suite.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const CONNECTOR = "packages/connectors/engine/engine-connector"
const LEGS = ["camunda8", "mcp-engines"]

const isWidget = (/** @type {string} */ file) =>
  ["widgets", "messages"].some((dir) => file.startsWith(`${CONNECTOR}/src/${dir}/`))
const isUnitTest = (/** @type {string} */ file) => /(?<!\.engine)\.test\.tsx?$/.test(file)

describe("the engine legs for engine-connector", () => {
  /** @type {ReturnType<typeof readWorkspace>} */
  let packages = []
  /** @type {string[]} */
  let sources = []
  // Read in a hook, never while the suite is built: Node 22, a local run on .nvmrc, prints a
  // throw there as not ok and still exits 0 (CI runs Node 24).
  before(() => {
    packages = readWorkspace(repoRoot)
    sources = readdirSync(path.join(repoRoot, CONNECTOR, "src"), {
      encoding: "utf8",
      recursive: true,
    })
      .map((name) => `${CONNECTOR}/src/${name.split(path.sep).join("/")}`)
      .filter((file) => /\.tsx?$/.test(file))
  })

  const legsOf = (/** @type {string} */ file) => {
    const scopes = scopesFor([file], packages)
    return LEGS.filter((leg) => scopes.has(leg))
  }

  it("run for every file of its server source, its engine suites and their support", () => {
    const server = sources.filter((file) => !isWidget(file) && !isUnitTest(file))
    for (const file of [
      `${CONNECTOR}/src/module.ts`,
      `${CONNECTOR}/src/data/cluster-status-processes.ts`,
      `${CONNECTOR}/src/data/incident-scan.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c7-runtime.engine.test.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-stack.test-support.ts`,
    ]) {
      assert.ok(server.includes(file), `${file} is not among the files read`)
    }
    assert.deepEqual(
      server.filter((file) => legsOf(file).length < LEGS.length),
      [],
      "a change of these files leaves an engine leg off",
    )
  })

  it("run for its manifest and its vitest configs, which decide what the suites load", () => {
    for (const name of ["package.json", "vitest.config.ts", "vitest.engines.config.ts"]) {
      const file = `${CONNECTOR}/${name}`
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.deepEqual(legsOf(file), LEGS, file)
    }
  })

  it("stay off for its widgets, their words and its unit tests, which no engine suite runs", () => {
    const beside = sources.filter((file) => isWidget(file) || isUnitTest(file))
    assert.ok(beside.length > 0)
    assert.deepEqual(
      beside.filter((file) => legsOf(file).length > 0),
      [],
      "a change of these files starts an engine leg that does not run them",
    )
    assert.deepEqual(legsOf(`${CONNECTOR}/src/messages/GLOSSARY.md`), [])
  })
})
