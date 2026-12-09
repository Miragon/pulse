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
 * (S5) and `engine_change_variable` (S9), whose laws the MCP server's suites run through the
 * module's plugin, on a cluster (c8-runtime.engine.test.ts, the camunda8 scope) and on Camunda 7
 * (c7-runtime.engine.test.ts, the mcp-engines scope). The import walk of
 * ci-scopes.camunda8.test.mjs reads shipped code by its entry alone, so each tool, its input and
 * what it runs on either dialect is named here, and a change to it starts both legs.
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
]

describe("the engine legs for the contract writes", () => {
  it("runs the Camunda 8 legs for each write's tool, input and run", () => {
    for (const file of WRITES) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(scopes(file).has("camunda8"), file)
    }
  })

  it("runs the Camunda 7 legs for them too, and for c7-core's rule of a variable's body", () => {
    for (const file of [...WRITES, "packages/connectors/c7/c7-core/src/variable-change.ts"]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(scopes(file).has("mcp-engines"), file)
    }
  })

  it("leaves the Camunda 8 legs off for c7-core's rule, which no cluster runs", () => {
    assert.ok(!scopes("packages/connectors/c7/c7-core/src/variable-change.ts").has("camunda8"))
  })
})
