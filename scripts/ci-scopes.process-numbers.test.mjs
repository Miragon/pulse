// @ts-check
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { scopesFor } from "./ci-scopes.mjs"

/**
 * The engine legs of scripts/ci-scopes.mjs for a process's numbers (#767, slices B2 and B4):
 * `engine_process_stats` and `engine_activity_counts`, which the MCP server's Camunda 7 suite
 * (process-numbers.test-support.ts, the mcp-engines scope) and its Camunda 8 suite
 * (c8-activity-counts.test-support.ts, c8-process-stats.test-support.ts, the camunda8 scope) hold
 * to a real engine. Each leg runs for the files whose functions the checked builds call, those
 * ci-scopes.imports.test.mjs does not reach: Camunda 7's reads of the running instances, the jobs
 * without retries and the end events, since it reads for the Camunda 8 legs alone, and the date
 * reading and bounded map of c7-core a cluster's build calls, since it reads a package by its
 * entry. The rest of c7-core leaves the Camunda 8 legs off.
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
const C7_CORE = "packages/connectors/c7/c7-core/src"

describe("the engine legs for a process's numbers", () => {
  it("runs the Camunda 7 legs for the files the Camunda 7 build of both tools calls", () => {
    for (const file of [
      `${CONNECTOR}/tools/process-numbers.ts`,
      `${CONNECTOR}/schemas/process-numbers.ts`,
      `${CONNECTOR}/data/activity-counts-data.ts`,
      `${CONNECTOR}/data/element-counts.ts`,
      `${CONNECTOR}/data/counted-process.ts`,
      `${CONNECTOR}/data/process-stats-data.ts`,
      `${CONNECTOR}/data/process-stats-floor.ts`,
      `${CONNECTOR}/data/stats-buckets.ts`,
      `${CONNECTOR}/data/process-incidents-data.ts`,
      `${CONNECTOR}/lib/bpmn/bpmn-parse.ts`,
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(scopes(file).has("mcp-engines"), file)
    }
  })

  it("runs the Camunda 8 legs for the files a cluster's build of both tools calls", () => {
    for (const file of [
      `${CONNECTOR}/tools/process-numbers.ts`,
      `${CONNECTOR}/data/contract/process-stats.ts`,
      `${CONNECTOR}/data/contract/counted-versions.ts`,
      `${CONNECTOR}/data/contract/enrichment.ts`,
      `${CONNECTOR}/data/process-stats-floor.ts`,
      `${CONNECTOR}/data/stats-buckets.ts`,
      `${CONNECTOR}/data/answer-parts.ts`,
      `${CONNECTOR}/data/screens/engine-screen-data.ts`,
      `${CONNECTOR}/lib/bpmn/bpmn-parse.ts`,
      `${C7_CORE}/dates.ts`,
      `${C7_CORE}/util.ts`,
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(scopes(file).has("camunda8"), file)
    }
  })

  it("leaves the Camunda 8 legs off for what only Camunda 7 reads", () => {
    for (const file of [
      `${CONNECTOR}/data/process-incidents-data.ts`,
      `${C7_CORE}/runtime/c7-runtime.ts`,
      `${C7_CORE}/cause.ts`,
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(!scopes(file).has("camunda8"), file)
    }
  })
})
