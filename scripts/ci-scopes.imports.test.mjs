// @ts-check
import assert from "node:assert/strict"
import { existsSync, readdirSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { importedFiles } from "./ci-scopes-imports.mjs"
import { scopesFor } from "./ci-scopes.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * The scopes of the engine suites (mcp-engines, camunda8, cli-camunda8) against the shipped code
 * they name: what that code imports belongs to the scope too, or stands on the list below. The walk
 * of ci-scopes.suites.test.mjs reads what the suites import and stops at shipped code, so a file one
 * of the scope's files comes to read is found here alone.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packages = readWorkspace(repoRoot)
const workspace = { root: repoRoot, packages }

/** @param {string} file @param {string} scope */
const inScope = (file, scope) => scopesFor([file], packages).has(scope)

const C7_CORE = "packages/connectors/c7/c7-core"
const WIDGET_SHELL = "packages/core/widget-shell"
/** What widget-shell's recording server (src/testing) imports of the shell. */
const RECORDING_SERVER = [
  `${WIDGET_SHELL}/src/protocol/left-out-text.ts`,
  `${WIDGET_SHELL}/src/protocol/schema-subset.ts`,
  `${WIDGET_SHELL}/src/protocol/tool-result.ts`,
  `${WIDGET_SHELL}/src/request-context.ts`,
]

/**
 * What the shipped code a scope names imports beside the scope: a change of one of these files
 * starts no leg of it. The list is exact, so a new import beside the scope fails until the rule
 * names its file or a reviewer takes it onto the list, and a file the scope comes to name leaves
 * it. What a package's entry or a listed file imports in turn is not read.
 */
const BESIDE_THE_SCOPE = {
  "mcp-engines": [
    // Open whether they join the scope: the module registers its tools through them, and the
    // suite's recording server reads an answer by them.
    ...RECORDING_SERVER,
    `${WIDGET_SHELL}/src/server.ts`,
    // What no Camunda 7 call runs, imported by code both dialects share.
    "packages/connectors/c8/c8-core/src/index.ts",
    "packages/connectors/c8/c8-core/src/testing/index.ts",
  ],
  camunda8: [
    // Open, as above; the last two stand behind c7-core's selection rule.
    ...RECORDING_SERVER,
    `${WIDGET_SHELL}/src/server.ts`,
    `${C7_CORE}/src/records.ts`,
    `${C7_CORE}/src/requests.ts`,
    // What no cluster's call runs, imported by code both dialects share.
    "packages/connectors/c7/c7-client/src/generated/sdk.gen.ts",
    "packages/connectors/c7/c7-client/src/index.ts",
    `${C7_CORE}/src/index.ts`,
    `${C7_CORE}/src/routes.ts`,
    `${C7_CORE}/src/runtime/index.ts`,
    `${C7_CORE}/src/testing/index.ts`,
  ],
  "cli-camunda8": [
    // Open, as above: the selection's rule reads them.
    `${C7_CORE}/src/records.ts`,
    `${C7_CORE}/src/requests.ts`,
    // What the CLI's bundle imports for Camunda 7 alone (ci-scopes.suites.test.mjs).
    `${C7_CORE}/src/index.ts`,
    "packages/core/migration-plan/src/index.ts",
  ],
}

/** The shipped sources of every workspace package, which a scope may name. */
const shippedSources = () =>
  packages
    .map(({ dir }) => `${dir}/src`)
    .filter((src) => existsSync(path.join(repoRoot, src)))
    .flatMap((src) =>
      readdirSync(path.join(repoRoot, src), { encoding: "utf8", recursive: true }).map((name) =>
        path.join(src, name),
      ),
    )
    .filter((file) => /\.ts$/.test(file) && !/\.test(?:-support)?\.ts$/.test(file))

/** What the shipped code `scope` names imports beside it; the guide's pages are text, no code. */
function besideTheScope(/** @type {string} */ scope) {
  const imported = shippedSources()
    .filter((file) => inScope(file, scope))
    .flatMap((file) => importedFiles(workspace, file))
  return [...new Set(imported)]
    .filter((file) => !file.endsWith(".md") && !inScope(file, scope))
    .sort()
}

describe("the shipped code the scopes of the engine suites name", () => {
  for (const [scope, listed] of Object.entries(BESIDE_THE_SCOPE)) {
    it(`imports nothing beside the ${scope} scope but the files listed`, () => {
      assert.deepEqual(
        besideTheScope(scope),
        [...listed].sort(),
        `the ${scope} scope names code that imports these files, which leave it off`,
      )
    })
  }
})
