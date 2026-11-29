// @ts-check
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import {
  checkEnginesResult,
  ENGINES_CONDITION,
  ENGINES_JOB_KEYS,
  ENGINES_STEP,
  feedersOf,
} from "./check-github-config-engines.mjs"
import { CI_WORKFLOW } from "./check-github-config.mjs"

/**
 * checkEnginesResult over the repository's ci.yml, and the plants that let a failed leg pass the
 * requirable check "Engines": its `if` dropped or changed, a need dropped (each engine matrix and
 * the e2e, and a new engine job not read), its step weakened, masked or joined by another, a key of
 * the job or ci.yml's default shell that changes how the step runs. ENGINES_STEP itself runs on
 * each result of a need, as GitHub's bash runs it, and so does a weakened copy, which the run
 * tells apart.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const CI = readFileSync(path.join(ROOT, CI_WORKFLOW), "utf8")
const ENGINES_JOB = "engines-result"
/** What a weakened step adds to the filter: a failed need passes. @type {[string, string]} */
const WEAKENED = ['!= "skipped"', '!= "skipped" and .value.result != "failure"']

/** The errors of ci.yml changed by `edit`, one per line. @param {(ci: any) => void} edit */
const errorsOf = (edit) => {
  const ci = parse(CI)
  edit(ci)
  return checkEnginesResult(ci).join("\n")
}
const checkOf = (/** @type {any} */ ci) => ci.jobs[ENGINES_JOB]
const stepOf = (/** @type {any} */ ci) => checkOf(ci).steps[0]
const STEP_ERROR = /job engines-result \(the check "Engines"\) runs exactly one step, ENGINES_STEP/

describe("checkEnginesResult", () => {
  it("passes the repository's ci.yml, whose Engines check reads both matrices and the e2e", () => {
    assert.deepEqual(checkEnginesResult(parse(CI)), [])
    assert.deepEqual(feedersOf(parse(CI)), ["engines", "engines-camunda8", "vscode-e2e"])
  })

  it("runs the check unless the run is cancelled, under exactly that if", () => {
    for (const condition of [undefined, "${{ always() }}", "${{ success() }}", "!cancelled()"]) {
      const errors = errorsOf((ci) => {
        checkOf(ci).if = condition
      })
      assert.match(
        errors,
        /engines-result \(the check "Engines"\) runs under exactly if: \$\{\{ !cancelled\(\) \}\}/,
        String(condition),
      )
    }
    assert.equal(ENGINES_CONDITION, "${{ !cancelled() }}")
  })

  it("needs every engine matrix and e2e job, a new one too", () => {
    for (const need of ["engines", "engines-camunda8", "vscode-e2e"]) {
      const errors = errorsOf((ci) => {
        checkOf(ci).needs = checkOf(ci).needs.filter((/** @type {string} */ id) => id !== need)
      })
      assert.match(errors, new RegExp(`does not need job ${need}, so a failed leg of it passes`))
    }
    const unread = errorsOf((ci) => {
      ci.jobs["engines-c9"] = { ...ci.jobs.engines, name: "Engines (Camunda 9)" }
    })
    assert.match(unread, /does not need job engines-c9/)
    const one = errorsOf((ci) => {
      checkOf(ci).needs = "engines"
    })
    assert.match(one, /does not need job vscode-e2e/)
    assert.doesNotMatch(one, /does not need job engines,/)
  })

  it("fails a step that passes a failed need, or one that something masks", () => {
    /** @type {Array<(ci: any) => unknown>} */
    const plants = [
      (ci) => (stepOf(ci).run = stepOf(ci).run.replace(...WEAKENED)),
      (ci) => (stepOf(ci).run = "true"),
      (ci) => (stepOf(ci)["continue-on-error"] = true),
      (ci) => (stepOf(ci).if = "${{ false }}"),
      (ci) => (stepOf(ci).shell = "bash {0}"),
      (ci) => (stepOf(ci).env.NEEDS = "${{ toJSON(needs.engines) }}"),
      (ci) => checkOf(ci).steps.push({ run: "exit 0" }),
      (ci) => (checkOf(ci).steps = []),
    ]
    for (const plant of plants) assert.match(errorsOf(plant), STEP_ERROR, String(plant))
  })

  it("fails a key of the job or a default shell that changes how the step runs", () => {
    for (const [key, value] of /** @type {const} */ ([
      ["continue-on-error", true],
      ["defaults", { run: { shell: "bash {0}" } }],
      ["container", "alpine:3"],
    ])) {
      const errors = errorsOf((ci) => {
        checkOf(ci)[key] = value
      })
      assert.match(errors, new RegExp(`names ${key}: the check keeps to`), key)
    }
    const shell = errorsOf((ci) => {
      ci.defaults = { run: { shell: "bash {0}" } }
    })
    assert.match(shell, /defaults\.run\.shell is bash \{0\}: the check's step runs on bash/)
    assert.equal(
      errorsOf((ci) => {
        ci.defaults = { run: { shell: "bash" } }
      }),
      "",
    )
    assert.deepEqual(Object.keys(checkOf(parse(CI))).sort(), ENGINES_JOB_KEYS)
  })

  it("finds the one check named Engines", () => {
    const none = errorsOf((ci) => {
      checkOf(ci).name = "Engine legs"
    })
    assert.match(none, /exactly one job is the requirable check "Engines", found 0/)
    const two = errorsOf((ci) => {
      ci.jobs["engines-result-2"] = { ...checkOf(ci) }
    })
    assert.match(two, /exactly one job is the requirable check "Engines", found 2/)
  })
})

// ── What the step does on each result ───────────────────────────────────────

const BASH = existsSync("/bin/bash") ? "/bin/bash" : "bash"
const RESULTS = ["success", "skipped", "failure", "cancelled"]

/**
 * The step's exit code and output with every need a success but `need`, which gave `result`, run
 * the way GitHub runs a step under its default shell (bash -eo pipefail).
 * @param {string} run
 * @param {string} need
 * @param {string} result
 */
function runStep(run, need, result) {
  const needs = Object.fromEntries(
    ["engines", "engines-camunda8", "vscode-e2e"].map((id) => [
      id,
      { result: id === need ? result : "success", outputs: {} },
    ]),
  )
  const { status, stdout, stderr, error } = spawnSync(
    BASH,
    ["--noprofile", "--norc", "-eo", "pipefail", "-c", run],
    { env: { PATH: process.env.PATH, NEEDS: JSON.stringify(needs) }, encoding: "utf8" },
  )
  assert.equal(error, undefined, "bash runs the step")
  assert.doesNotMatch(
    stderr,
    /jq: command not found/,
    "the step runs jq, as GitHub's runner has it",
  )
  return { status, stdout }
}

/** The exit code of `run` for each result of one need. @param {string} run */
const exitCodes = (run) =>
  Object.fromEntries(RESULTS.map((result) => [result, runStep(run, "vscode-e2e", result).status]))

describe("ENGINES_STEP", () => {
  it("passes a success or a skip and fails a failure or a cancel, naming the leg", () => {
    assert.deepEqual(exitCodes(ENGINES_STEP.run), {
      success: 0,
      skipped: 0,
      failure: 1,
      cancelled: 1,
    })
    for (const need of ["engines", "engines-camunda8", "vscode-e2e"]) {
      const { status, stdout } = runStep(ENGINES_STEP.run, need, "failure")
      assert.equal(status, 1, need)
      assert.match(stdout, new RegExp(`^::error::${need}: failure: see the legs`, "m"))
    }
    assert.equal(stepOfCi().run.trimEnd(), ENGINES_STEP.run)
  })

  it("tells a weakened step apart: it passes a failed need", () => {
    assert.equal(exitCodes(ENGINES_STEP.run.replace(...WEAKENED)).failure, 0)
    assert.equal(exitCodes("true").failure, 0)
  })
})

/** The step of the repository's ci.yml. */
function stepOfCi() {
  return stepOf(parse(CI))
}
