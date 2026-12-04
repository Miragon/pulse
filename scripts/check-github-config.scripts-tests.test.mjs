// @ts-check
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import {
  checkScriptsTests,
  nodeTestScripts,
  nodeTestSteps,
  SCRIPTS_TESTS_NODE,
} from "./check-github-config-scripts-tests.mjs"
import { CI_WORKFLOW } from "./check-github-config.mjs"

/**
 * checkScriptsTests over the repository's ci.yml and root scripts, and the plants that put the
 * scripts tests on the job's Node 22 (`pnpm test` whole, the always-on guards after the job's one
 * setup), run them past a skipped Node 24 setup, or drop a part of the root `test` chain. And the
 * run the gate stands on: Node 24 fails a run whose describe callback throws, under the reporters
 * ci.yml sets, so the case fails the scripts tests in CI on an older Node; a local run on one, as
 * on .nvmrc's 22, skips it and says why.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const CI = readFileSync(path.join(ROOT, CI_WORKFLOW), "utf8")
/** @type {Record<string, string>} */
const SCRIPTS = JSON.parse(readFileSync(path.join(ROOT, "package.json"), "utf8")).scripts
const MAJOR = Number(process.versions.node.split(".")[0])

/** The findings over ci.yml changed by `edit`, one per line. @param {(ci: any) => void} edit */
const errorsOf = (edit, scripts = SCRIPTS) => {
  const ci = parse(CI)
  edit(ci)
  return checkScriptsTests(ci, scripts).join("\n")
}
/** The steps of a job of ci.yml. @param {any} ci @param {string} job @returns {any[]} */
const stepsOf = (ci, job) => ci.jobs[job].steps
/** The index of a job's Node 24 setup. @param {any} ci @param {string} job */
const setupAt = (ci, job) => stepsOf(ci, job).findIndex((step) => step.id === "node-24")
/** The step of `job` whose script includes `text`. @param {any} ci @param {string} job */
const stepRunning = (ci, job, /** @type {string} */ text) =>
  stepsOf(ci, job).find((step) => String(step.run ?? "").includes(text))

describe("checkScriptsTests: every step that runs node:test runs on Node 24", () => {
  it("passes the repository's ci.yml, whose TypeScript and quality jobs run the scripts tests", () => {
    assert.deepEqual(checkScriptsTests(parse(CI), SCRIPTS), [])
    const found = nodeTestSteps(parse(CI), nodeTestScripts(SCRIPTS))
    assert.deepEqual(found.map(({ job }) => job).sort(), ["quality", "typescript"])
    assert.ok(found.every(({ setup }) => setup.with["node-version"] === SCRIPTS_TESTS_NODE))
  })

  it("finds the root scripts that run node:test, through a pnpm script too", () => {
    assert.ok(nodeTestScripts(SCRIPTS).has("test") && nodeTestScripts(SCRIPTS).has("test:scripts"))
    assert.ok(!nodeTestScripts(SCRIPTS).has("build") && !nodeTestScripts(SCRIPTS).has("lint"))
    const scripts = {
      a: "node --test x.test.mjs",
      b: "pnpm a && echo done",
      c: "pnpm run b",
      d: "node x.mjs --testing",
    }
    assert.deepEqual([...nodeTestScripts(scripts)].sort(), ["a", "b", "c"])
  })

  it("names the scripts tests on the job's Node 22: pnpm test whole, the guards without a setup", () => {
    const errors = errorsOf((ci) => {
      const steps = stepsOf(ci, "typescript")
      steps.splice(setupAt(ci, "typescript"), 2)
      stepRunning(ci, "typescript", "turbo run test").run = "pnpm test"
      stepsOf(ci, "quality").splice(setupAt(ci, "quality"), 1)
    })
    assert.match(errors, /job typescript, step "pnpm test" runs node:test on Node 22/)
    assert.match(errors, /job quality, step "Repo-wide guards[^"]*" runs node:test on Node 22/)
    assert.doesNotMatch(errors, /root test chain/)
  })

  it("names a step that runs past a skipped Node 24 setup, or after a setup without an id", () => {
    const skipped = errorsOf((ci) => {
      stepRunning(ci, "typescript", "pnpm test:scripts").if = "${{ !cancelled() }}"
    })
    assert.match(skipped, /job typescript, step "pnpm test:scripts" runs node:test whether or not/)
    const unnamed = errorsOf((ci) => delete stepsOf(ci, "quality")[setupAt(ci, "quality")].id)
    assert.match(unnamed, /job quality, step "Repo-wide guards[^"]*" runs node:test whether or not/)
  })

  it("names a step after a Node 24 setup that reads a scope or continues on an error", () => {
    const scoped = errorsOf((ci) => {
      stepsOf(ci, "typescript")[setupAt(ci, "typescript")].if = "needs.changes.outputs.c == 'true'"
    })
    assert.match(scoped, /job typescript, step "pnpm test:scripts" runs node:test after a Node 24/)
    const failing = errorsOf((ci) => {
      stepsOf(ci, "quality")[setupAt(ci, "quality")]["continue-on-error"] = true
    })
    assert.match(
      failing,
      /job quality, step "Repo-wide guards[^"]*" runs node:test after a Node 24/,
    )
  })

  it("names a part of the root test chain the TypeScript job does not run", () => {
    const grown = errorsOf(() => {}, { ...SCRIPTS, test: `${SCRIPTS.test} && pnpm test:extra` })
    assert.match(grown, /job typescript runs "pnpm test:extra" of the root test chain in no step/)
    const dropped = errorsOf((ci) => {
      const steps = stepsOf(ci, "typescript")
      steps.splice(steps.indexOf(stepRunning(ci, "typescript", "turbo run test")), 1)
    })
    assert.match(dropped, /runs "turbo run test --continue=dependencies-successful" of the root/)
  })
})

/**
 * On an older Node outside GitHub Actions, as a local run on .nvmrc's 22, the case that needs
 * Node 24 skips and says why; in CI it runs, so the scripts tests fail there on an older Node.
 */
const OLDER_NODE =
  MAJOR < SCRIPTS_TESTS_NODE &&
  process.env.GITHUB_ACTIONS !== "true" &&
  `CI runs the scripts tests on Node ${SCRIPTS_TESTS_NODE}: Node ${MAJOR}, as here, passes a run ` +
    `whose describe callback throws`

/** A test file whose describe callback reads a file that is gone, while its suite is built. */
const THROWING_SUITE = [
  'import { readFileSync } from "node:fs"',
  'import { describe, it } from "node:test"',
  'describe("reads while it is built", () => {',
  '  const text = readFileSync("gone.md", "utf8")',
  "  it('never runs', () => text)",
  "})",
].join("\n")

describe("the run the gate stands on", () => {
  it("fails on a describe that throws, under ci.yml's reporters", { skip: OLDER_NODE }, () => {
    const step = stepRunning(parse(CI), "typescript", "pnpm test:scripts")
    const options = String(step.env.NODE_OPTIONS).replace("${{ github.workspace }}", ROOT)
    const dir = mkdtempSync(path.join(tmpdir(), "describe-throw-"))
    try {
      writeFileSync(path.join(dir, "throws.test.mjs"), THROWING_SUITE)
      const { NODE_TEST_CONTEXT, NODE_OPTIONS, GITHUB_STEP_SUMMARY, ...clean } = process.env
      const { status, stdout } = spawnSync(process.execPath, ["--test", "throws.test.mjs"], {
        cwd: dir,
        encoding: "utf8",
        env: { ...clean, NODE_OPTIONS: options },
      })
      assert.match(stdout, /^::error file=throws\.test\.mjs,line=3::reads while it is built: /m)
      assert.equal(status, 1, `Node ${process.versions.node} passed a run whose describe throws`)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
