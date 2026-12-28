// @ts-check
import assert from "node:assert/strict"
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { importedFiles } from "./ci-scopes-imports.mjs"
import { scopesFor } from "./ci-scopes.mjs"

/**
 * The scopes of the Camunda 8 legs (camunda8, cli-camunda8) against the shipped code they name:
 * what that code imports belongs to the scope too, or stands on the list below. The walk of
 * ci-scopes.camunda8.test.mjs reads what the suites import and stops at shipped code, so a file one
 * of the scope's files comes to read is found here alone.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packages = expandWorkspaceGlobs(
  repoRoot,
  workspaceGlobs(readFileSync(path.join(repoRoot, "pnpm-workspace.yaml"), "utf8")),
).map((dir) => ({
  dir,
  manifest: JSON.parse(readFileSync(path.join(repoRoot, dir, "package.json"), "utf8")),
}))
const workspace = { root: repoRoot, packages }

/** @param {string} file @param {string} scope */
const inScope = (file, scope) => scopesFor([file], packages).has(scope)

const CONNECTOR = "packages/connectors/engine/engine-connector"
const C7_CORE = "packages/connectors/c7/c7-core"
const WIDGET_SHELL = "packages/core/widget-shell"

/**
 * What the shipped code a scope names imports beside the scope: a change of one of these files
 * starts no leg of it. The list is exact, so a new import beside the scope fails until the rule
 * names its file or a reviewer takes it onto the list, and a file the scope comes to name leaves
 * it. What a package's entry or a listed file imports in turn is not read.
 */
const BESIDE_THE_SCOPE = {
  camunda8: [
    // Open whether they join the scope: a cluster's run reaches them too. They register the tools
    // and views, hold the input and constants every tool shares, run the suite's recording server
    // or stand behind c7-core's selection rule.
    `${CONNECTOR}/src/engine-provider.ts`,
    `${CONNECTOR}/src/lib/mcp/toolsets.ts`,
    `${CONNECTOR}/src/lib/shared/environments.ts`,
    `${CONNECTOR}/src/lib/shared/variable-conditions-most.ts`,
    `${CONNECTOR}/src/schemas/index.ts`,
    `${CONNECTOR}/src/schemas/shared.ts`,
    `${CONNECTOR}/src/schemas/variable-conditions.ts`,
    `${CONNECTOR}/src/tools/index.ts`,
    `${CONNECTOR}/src/view-models.ts`,
    `${CONNECTOR}/src/widget-tools.ts`,
    `${C7_CORE}/src/index.ts`,
    `${C7_CORE}/src/records.ts`,
    `${C7_CORE}/src/requests.ts`,
    `${WIDGET_SHELL}/src/protocol/left-out-text.ts`,
    `${WIDGET_SHELL}/src/protocol/schema-subset.ts`,
    `${WIDGET_SHELL}/src/protocol/tool-result.ts`,
    `${WIDGET_SHELL}/src/request-context.ts`,
    `${WIDGET_SHELL}/src/server.ts`,
    // What no cluster's call runs, imported by code both dialects share: Camunda 7's client, port,
    // providers and reads (the "cluster" of data/cluster-process.ts is a cause of its incidents),
    // the server's instructions, and the texts and data no suite asks a cluster for.
    `${CONNECTOR}/src/data/activity-incidents-data.ts`,
    `${CONNECTOR}/src/data/activity-statistics-data.ts`,
    `${CONNECTOR}/src/data/cluster-process.ts`,
    `${CONNECTOR}/src/data/cockpit-data.ts`,
    `${CONNECTOR}/src/data/element-counts.ts`,
    `${CONNECTOR}/src/data/health-floor.ts`,
    `${CONNECTOR}/src/data/history-recorded.ts`,
    `${CONNECTOR}/src/data/history-timeline-data.ts`,
    `${CONNECTOR}/src/data/incident-detail-data.ts`,
    `${CONNECTOR}/src/data/incident-scan.ts`,
    `${CONNECTOR}/src/data/incidents-dashboard-data.ts`,
    `${CONNECTOR}/src/data/instance-detail-data.ts`,
    `${CONNECTOR}/src/data/job-backlog-data.ts`,
    `${CONNECTOR}/src/data/landing-data.ts`,
    `${CONNECTOR}/src/data/list-tenants.ts`,
    `${CONNECTOR}/src/data/process-incidents-data.ts`,
    `${CONNECTOR}/src/data/scan-verdict.ts`,
    `${CONNECTOR}/src/data/screens/cause-walks.ts`,
    `${CONNECTOR}/src/data/statistics-floor.ts`,
    `${CONNECTOR}/src/instructions.ts`,
    `${CONNECTOR}/src/lib/core-adapter/engine-port.ts`,
    `${CONNECTOR}/src/lib/mcp/pagination.ts`,
    `${CONNECTOR}/src/lib/shared/profile-refusal.ts`,
    `${CONNECTOR}/src/providers/camunda7.ts`,
    `${CONNECTOR}/src/providers/cibseven.ts`,
    `${CONNECTOR}/src/providers/operaton.ts`,
    "packages/connectors/c7/c7-client/src/generated/sdk.gen.ts",
    "packages/connectors/c7/c7-client/src/index.ts",
    `${C7_CORE}/src/routes.ts`,
    `${C7_CORE}/src/runtime/index.ts`,
  ],
  "cli-camunda8": [
    // Open, as above: the selection's rule reads them.
    `${C7_CORE}/src/records.ts`,
    `${C7_CORE}/src/requests.ts`,
    // What the CLI's bundle imports for Camunda 7 alone (ci-scopes.camunda8.test.mjs).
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

describe("the shipped code the scopes of the Camunda 8 legs name", () => {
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
