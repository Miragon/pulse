// @ts-check
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { scopesFor } from "./ci-scopes.mjs"

/**
 * The Camunda 7 engine legs of scripts/ci-scopes.mjs for an activity's page of incidents (#767,
 * slice C6): the MCP server's Camunda 7 suite pages it on the kit's world
 * (activity-page.test-support.ts, cockpit-tenants.test-support.ts, the mcp-engines scope) through
 * the contract's search by element, so the leg runs for its build and the process it reads, beside
 * c7-core's search and engine-core's laws, which the leg's rule names by their src.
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

describe("the Camunda 7 engine legs for an activity's page of incidents", () => {
  it("run for its build, the process it reads, c7-core's search and engine-core's laws", () => {
    for (const file of [
      "packages/connectors/engine/engine-connector/src/data/activity-incidents-data.ts",
      "packages/connectors/engine/engine-connector/src/data/cockpit-process.ts",
      "packages/connectors/c7/c7-core/src/runtime/element-lists.ts",
      "packages/connectors/c7/c7-core/src/runtime/incident-search.ts",
      "packages/connectors/engine/engine-core/src/testing/conformance/laws/incident-filter-laws.ts",
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(scopes(file).has("mcp-engines"), file)
    }
  })

  it("leave the Camunda 8 legs off for the page's build, which no cluster reads", () => {
    const file = "packages/connectors/engine/engine-connector/src/data/activity-incidents-data.ts"
    assert.equal(scopes(file).has("camunda8"), false)
  })
})
