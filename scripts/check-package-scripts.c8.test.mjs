// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { MUTATED_PACKAGES, checkStrykerConfig } from "./check-package-scripts.mjs"

/**
 * c8-core under mutation testing (owner decision 2026-11-17; the files added since by the agents
 * under the owner's delegation for Camunda 8 work): its rules alone, as the reason in
 * MUTATED_PACKAGES says, a cluster's status among them since it moved there from the engine
 * module (#841, J1), each process's jobs without retries in it since they came (#841, J5), and
 * the search of the open user tasks since it came (#841, U0), the rule of a write since it came
 * (#842, S1), and an instance's selection and inspection since they moved there (#963).
 * check-package-scripts.test.mjs holds the map's order and the other packages' configs.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const C8_CORE = "packages/connectors/c8/c8-core"
const config = JSON.parse(readFileSync(path.join(repoRoot, C8_CORE, "stryker.config.json"), "utf8"))

describe("c8-core's mutation testing", () => {
  it("names the owner's decision and every file added since, the status and the task search among them", () => {
    assert.equal(
      MUTATED_PACKAGES[C8_CORE],
      "owner decision 2026-11-17: c8-core's rules decide the kind of every Camunda 8 failure, " +
        "the version floor, the instance filters and how the cluster's answers map onto the " +
        "contract's read models, which the editor hosts and the MCP server read Camunda 8 " +
        "through, so a surviving mutant is a wrong answer on every surface; only src/mapping, " +
        "the instance filters, the version floor with the shared reads that keep its read " +
        "(src/reading/shared-reads.ts, added 2026-12-03 when the version floor's rule moved " +
        "there), the rule of the counts one call shares (src/reading/one-call-client.ts, added " +
        "2026-12-03 by the agents under the owner's delegation for Camunda 8 work), a cluster's " +
        "status (src/status: its judgement, counts, incident groups cut by the surface's " +
        "cutMessage, findings, process rows, unread and the 1,000-incident scan walk, added 2026-12-06 " +
        "when the status moved there from the engine module, #841 J1, under the same " +
        "delegation, since the server's status, verdict and cockpit count by it, and each " +
        "process's jobs without retries, added 2026-12-07 with #841 J5), the search " +
        "of the open user tasks (src/reading/task-search.ts: its pages by cursor and its count, " +
        "a lower bound past the cluster's cap, added 2026-12-06 with the tasks ahead of the " +
        "contract, #841 U0, under the same delegation, since every surface's task counts will " +
        "read through it), the rule of a write (src/writing: one write sent once, its " +
        "failure's kind and whether it may have applied, added 2026-12-08 with #842 S1 under " +
        "the same delegation, since every cluster write of a surface sends through it), an " +
        "instance's selection and inspection (src/selection, src/inspection, added 2026-12-30 " +
        "when they moved there from the engine module, #963, since a wrong selection inspects " +
        "another instance on every surface), its watch (src/waiting, added 2027-01-01 with the " +
        "CLI's wait on a cluster, #963, since what it settles is the exit code a script acts on) " +
        "and the failure kinds are mutated, not the REST client, the other readers or src/testing",
    )
  })

  it("mutates its mappings, the instance filters, the one-call client, the version floor with its shared reads, the task search, the selection, inspection and watch of an instance, the status, the write rule and the failure kinds, never src/testing, as its reason says", () => {
    assert.deepEqual(config.mutate, [
      "src/inspection/**/*.ts",
      "src/mapping/**/*.ts",
      "src/reading/instance-filters.ts",
      "src/reading/one-call-client.ts",
      "src/reading/shared-reads.ts",
      "src/reading/task-search.ts",
      "src/reading/version-floor.ts",
      "src/selection/**/*.ts",
      "src/status/**/*.ts",
      "src/waiting/**/*.ts",
      "src/writing/**/*.ts",
      "src/c8-failures.ts",
    ])
    assert.deepEqual(checkStrykerConfig(C8_CORE, config), [])
  })
})
