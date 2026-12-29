// @ts-check
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import { scopesFor } from "./ci-scopes.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * The repo guards (scripts/*.test.mjs) in scripts/ci-scopes.mjs: a change of one alone starts the
 * TypeScript job, which runs them all, and no engine leg, build or e2e. That holds as long as no
 * other job runs one and nothing outside them reads one, which the last two tests hold. A script
 * that is no test stays an input of every scope: a job may run it, or a guard that is.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const CI = ".github/workflows/ci.yml"
const GUARD = /scripts\/[\w.*-]+\.test\.mjs/

const read = (/** @type {string} */ file) => readFileSync(path.join(repoRoot, file), "utf8")
const scopes = (/** @type {string[]} */ ...files) =>
  [...scopesFor(files, readWorkspace(repoRoot))].sort()

/** The root scripts of package.json that run a guard, by name: test:scripts, and test through it. */
function guardScripts() {
  const scripts = Object.entries(JSON.parse(read("package.json")).scripts)
  const names = new Set()
  for (let size = -1; size !== names.size;) {
    size = names.size
    for (const [name, command] of scripts) {
      const called = [...names].some((other) =>
        new RegExp(`pnpm (?:run )?${other}(?![\\w:-])`).test(command),
      )
      if (GUARD.test(command) || called) names.add(name)
    }
  }
  return names
}

describe("the scopes of a repo guard", () => {
  it("are the TypeScript job's alone", () => {
    for (const file of ["scripts/docs-refs.test.mjs", "scripts/ci-scopes.script-tests.test.mjs"]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.deepEqual(scopes(file), ["typescript"], file)
    }
  })

  it("stay every scope for a script that is no guard, also beside one", () => {
    for (const file of ["scripts/docs-words.mjs", "scripts/test-template.sh"]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(scopes("scripts/docs-refs.test.mjs", file).includes("camunda8"), file)
    }
  })

  it("miss no job: ci.yml runs the guards in the TypeScript job and in the always-on one", () => {
    const run = guardScripts()
    assert.ok(run.has("test:scripts") && run.has("test"))
    const runsOne = (/** @type {string} */ command) =>
      GUARD.test(command) ||
      [...run].some((name) => new RegExp(`pnpm (?:run )?${name}(?![\\w:-])`).test(command))
    const { jobs } = parse(read(CI))
    // What a pull request runs: ci.yml and the workflows its jobs call.
    const workflows = Object.values(jobs)
      .map((job) => String(job.uses ?? ""))
      .filter((uses) => uses.startsWith("./"))
      .map((uses) => uses.slice(2))
    assert.ok(workflows.includes(".github/workflows/engines-camunda8.yml"))
    const called = [CI, ...workflows].flatMap((workflow) =>
      Object.entries(parse(read(workflow)).jobs)
        .filter(([, job]) => (job.steps ?? []).some((step) => runsOne(String(step.run ?? ""))))
        .map(([id, job]) => `${path.basename(workflow)}: ${id} if ${job.if}`),
    )
    assert.deepEqual(called, [
      "ci.yml: typescript if needs.changes.outputs.typescript == 'true'",
      "ci.yml: quality if ${{ !cancelled() }}",
    ])
  })

  it("miss no reader: nothing imports a guard", () => {
    const tracked = execFileSync("git", ["ls-files", "*.mjs", "*.cjs", "*.js", "*.ts", "*.tsx"], {
      cwd: repoRoot,
      encoding: "utf8",
    })
    const importers = tracked
      .split("\n")
      .filter((file) => file !== "" && existsSync(path.join(repoRoot, file)))
      .filter((file) => /(?:from|import)\s*\(?\s*["'][^"']*\.test\.mjs["']/.test(read(file)))
    assert.deepEqual(importers, [])
  })
})
