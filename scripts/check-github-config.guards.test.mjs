// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import {
  ALWAYS_ON_GUARDS,
  alwaysOnTests,
  checkAlwaysOnGuards,
} from "./check-github-config-guards.mjs"
import { CI_WORKFLOW } from "./check-github-config.mjs"
import { scopesFor } from "./ci-scopes.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * checkAlwaysOnGuards over the repository's ci.yml, and the plants that leave a guard over the
 * Markdown to the TypeScript job alone: its file dropped from the always-on step, the step put
 * into a scope, allowed to fail, or its job run only on success.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const CI = readFileSync(path.join(ROOT, CI_WORKFLOW), "utf8")
const TABLES = "scripts/markdown-tables.test.mjs"

/** The errors of ci.yml changed by `edit`, one per line. @param {(ci: any) => void} edit */
const errorsOf = (edit) => {
  const ci = parse(CI)
  edit(ci)
  return checkAlwaysOnGuards(ci).join("\n")
}
/** The always-on step of the quality job. @param {any} ci */
const guardStep = (ci) =>
  ci.jobs.quality.steps.find((/** @type {any} */ step) =>
    String(step.name ?? "").startsWith("Repo-wide guards"),
  )

describe("checkAlwaysOnGuards: the guards over Markdown run on every pull request", () => {
  it("passes the repository's ci.yml, which runs every guard in its always-on step", () => {
    assert.deepEqual(checkAlwaysOnGuards(parse(CI)), [])
    assert.ok(ALWAYS_ON_GUARDS.every((guard) => alwaysOnTests(parse(CI)).has(guard)))
  })

  it("holds the guards to a change of Markdown that runs no scope (CLAUDE.md, a README)", () => {
    const packages = readWorkspace(ROOT)
    for (const file of ["CLAUDE.md", "templates/composed-server/README.md"]) {
      assert.deepEqual([...scopesFor([file], packages)], [], file)
    }
  })

  it("names a guard the always-on step drops", () => {
    const errors = errorsOf((ci) => {
      const step = guardStep(ci)
      step.run = step.run.replace(` ${TABLES}`, "")
    })
    assert.match(errors, /no step runs scripts\/markdown-tables\.test\.mjs on every pull request/)
    assert.doesNotMatch(errors, /docs-refs/)
  })

  it("counts no step in a scope, none that continues on an error, none of a job on success", () => {
    for (const edit of [
      (/** @type {any} */ ci) => (guardStep(ci).if = "needs.changes.outputs.typescript == 'true'"),
      (/** @type {any} */ ci) => (guardStep(ci)["continue-on-error"] = true),
      (/** @type {any} */ ci) => delete ci.jobs.quality.if,
    ]) {
      assert.match(errorsOf(edit), /no step runs scripts\/markdown-tables\.test\.mjs/)
    }
  })
})
