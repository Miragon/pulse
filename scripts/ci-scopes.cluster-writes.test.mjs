// @ts-check
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { scopesFor } from "./ci-scopes.mjs"

/**
 * The engine legs of scripts/ci-scopes.mjs for the contract writes (#842): `engine_retry_incident`
 * (S5), `engine_change_variable` (S9) and `engine_cancel_process_instance` (S8), whose laws the
 * MCP server's suites run through the
 * module's plugin, on a cluster (c8-runtime.engine.test.ts, the camunda8 scope) and on Camunda 7
 * (c7-runtime.engine.test.ts, the mcp-engines scope). ci-scopes.imports.test.mjs reads nothing
 * behind tools/index.ts, which registers the tools, so each tool, its input and what it runs on
 * either dialect is named here, and a change to it starts both legs.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packages = expandWorkspaceGlobs(
  repoRoot,
  workspaceGlobs(readFileSync(path.join(repoRoot, "pnpm-workspace.yaml"), "utf8")),
).map((dir) => ({
  dir,
  manifest: JSON.parse(readFileSync(path.join(repoRoot, dir, "package.json"), "utf8")),
}))

/** @param {string} file */
const scopes = (file) => scopesFor([file], packages)

const CONNECTOR = "packages/connectors/engine/engine-connector/src"

/** Each write's tool, its input and its run on either dialect. */
const WRITES = [
  `${CONNECTOR}/tools/retry-incident.ts`,
  `${CONNECTOR}/schemas/incidents.ts`,
  `${CONNECTOR}/lib/core-adapter/incident-retry.ts`,
  `${CONNECTOR}/tools/change-variable.ts`,
  `${CONNECTOR}/schemas/process-instances.ts`,
  `${CONNECTOR}/lib/core-adapter/variable-change.ts`,
  `${CONNECTOR}/tools/cancel-instance.ts`,
  `${CONNECTOR}/lib/core-adapter/instance-cancel.ts`,
]

/** c7-core's rules the Camunda 7 branches run alone: a variable's body, a called instance's root. */
const C7_RULES = [
  "packages/connectors/c7/c7-core/src/variable-change.ts",
  "packages/connectors/c7/c7-core/src/calling-root.ts",
]

describe("the engine legs for the contract writes", () => {
  it("runs the Camunda 8 legs for each write's tool, input and run", () => {
    for (const file of WRITES) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(scopes(file).has("camunda8"), file)
    }
  })

  it("runs the Camunda 7 legs for them too, and for c7-core's rules of their Camunda 7 branches", () => {
    for (const file of [...WRITES, ...C7_RULES]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(scopes(file).has("mcp-engines"), file)
    }
  })

  it("leaves the Camunda 8 legs off for c7-core's rules, which no cluster runs", () => {
    for (const file of C7_RULES) assert.ok(!scopes(file).has("camunda8"), file)
  })

  it("runs the Camunda 8 legs for the C8 adapter's cancel world and the admin-only list", () => {
    for (const file of [
      "packages/connectors/c8/c8-adapter/test/support/instance-cancellations.ts",
      `${CONNECTOR}/lib/shared/admin-only-tools.ts`,
    ]) {
      assert.ok(scopes(file).has("camunda8"), file)
    }
  })
})
