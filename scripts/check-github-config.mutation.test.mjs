// @ts-check
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import {
  checkMutationNightly,
  MUTATION_JOB,
  MUTATION_WORKFLOW,
  STOP_MARGIN_MINUTES,
  STRYKER_STEP,
} from "./check-github-config-mutation.mjs"

/**
 * checkMutationNightly over the repository's mutation-nightly.yml, the plants that take the
 * Stryker stop away or make it too late (each must fail), the Stryker step of 0.41.0 among them,
 * and the step's own script run as GitHub runs it, over a stand-in Stryker that saves a partial
 * file on SIGINT as Stryker 10 does.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const DOC = parse(readFileSync(path.join(ROOT, MUTATION_WORKFLOW), "utf8"))
const scratch = /** @type {string[]} */ ([])
after(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true })
})

const jobOf = (/** @type {any} */ doc) => doc.jobs[MUTATION_JOB]
const strykerOf = (/** @type {any} */ doc) =>
  jobOf(doc).steps.find((/** @type {any} */ step) => step.name === STRYKER_STEP)
const saveAt = (/** @type {any} */ doc) =>
  jobOf(doc).steps.findIndex((/** @type {any} */ step) =>
    String(step.uses).startsWith("actions/cache/save@"),
  )
/** The findings of a plant: `change` edits a copy of the repository's workflow. */
const plant = (/** @type {(doc: any) => unknown} */ change) => {
  const doc = structuredClone(DOC)
  change(doc)
  return checkMutationNightly(new Map([[MUTATION_WORKFLOW, doc]])).join("\n")
}

/** The Stryker step as 0.41.0 ran it, under the job's timeout of 30 min alone. */
const STEP_OF_0_41 = (/** @type {any} */ doc) => {
  jobOf(doc)["timeout-minutes"] = 30
  const step = strykerOf(doc)
  delete step.env.STRYKER_MINUTES
  step.run = [
    "args=()",
    'if [ "$FORCE" = true ]; then args+=(--force); fi',
    'pnpm --fail-if-no-match --filter "./${DIR}" exec stryker run "${args[@]}"',
    "",
  ].join("\n")
}

describe("the mutation legs' Stryker stop", () => {
  it("holds for the repository's workflow", () => {
    assert.deepEqual(checkMutationNightly(new Map([[MUTATION_WORKFLOW, DOC]])), [])
  })

  it("fails the Stryker step of 0.41.0, which a job timeout cancelled before it saved", () => {
    const errors = plant(STEP_OF_0_41)
    assert.match(errors, /step Stryker runs Stryker in 1 line\(s\); it runs it in one, exactly/)
    assert.match(errors, /step Stryker needs STRYKER_MINUTES, a whole number of minutes in env/)
  })

  /** @type {[string, (doc: any) => unknown, RegExp][]} */
  const plants = [
    ["a workflow without the job", (doc) => delete doc.jobs[MUTATION_JOB], /no such job/],
    ["a renamed Stryker step", (doc) => (strykerOf(doc).name = "Mutate"), /no step named Stryker/],
    [
      "the stop in front of pnpm exec, which exits at once and leaves Stryker writing",
      (doc) =>
        (strykerOf(doc).run = strykerOf(doc).run.replace(
          "node_modules/.bin/stryker run",
          'pnpm --fail-if-no-match --filter "./${DIR}" exec stryker run',
        )),
      /runs Stryker in 1 line\(s\)/,
    ],
    [
      "the stop without --foreground, which signals the test runners too",
      (doc) => (strykerOf(doc).run = strykerOf(doc).run.replace(" --foreground", "")),
      /runs Stryker in 1 line\(s\)/,
    ],
    [
      "a second line that runs Stryker without the stop",
      (doc) => (strykerOf(doc).run += "node_modules/.bin/stryker run --force\n"),
      /runs Stryker in 2 line\(s\)/,
    ],
    [
      "minutes that are no whole number",
      (doc) => (strykerOf(doc).env.STRYKER_MINUTES = "49.5"),
      /needs STRYKER_MINUTES, a whole number/,
    ],
    [
      "a job timeout too close to the stop",
      (doc) => (jobOf(doc)["timeout-minutes"] = strykerOf(doc).env.STRYKER_MINUTES + 9),
      new RegExp(`less than ${String(STOP_MARGIN_MINUTES)} min for the build before it`),
    ],
    [
      "a job without a timeout",
      (doc) => delete jobOf(doc)["timeout-minutes"],
      /timeout-minutes undefined leaves/,
    ],
    [
      "no step that saves the incremental file",
      (doc) => jobOf(doc).steps.splice(saveAt(doc), 1),
      /a step after Stryker saves reports\/stryker-incremental\.json/,
    ],
    [
      "the save before the Stryker step",
      (doc) => {
        const [save] = jobOf(doc).steps.splice(saveAt(doc), 1)
        jobOf(doc).steps.unshift(save)
      },
      /a step after Stryker saves/,
    ],
    [
      "a save that runs only after a green Stryker step",
      (doc) => delete jobOf(doc).steps[saveAt(doc)].if,
      /if: \$\{\{ !cancelled\(\) \}\}/,
    ],
  ]
  for (const [name, change, message] of plants) {
    it(`fails on ${name}`, () => {
      assert.match(plant(change), message)
    })
  }

  it("passes a job timeout exactly the margin past the stop", () => {
    const errors = plant(
      (doc) => (jobOf(doc)["timeout-minutes"] = strykerOf(doc).env.STRYKER_MINUTES + 10),
    )
    assert.equal(errors, "")
  })
})

const HAS_TIMEOUT = spawnSync("timeout", ["--version"]).status === 0

describe("the Stryker step's own script, over a stand-in Stryker", { skip: !HAS_TIMEOUT }, () => {
  const BASH = existsSync("/bin/bash") ? "/bin/bash" : "bash"
  /**
   * A package with a stand-in Stryker behind a bin that execs node, as pnpm's bins do: it saves a
   * partial incremental file on SIGINT and exits 130 as Stryker 10 does, else ends after `ms`
   * with `status`.
   */
  const leg = (/** @type {number} */ ms, /** @type {number} */ status) => {
    const dir = mkdtempSync(path.join(tmpdir(), "mutation-step-"))
    scratch.push(dir)
    mkdirSync(path.join(dir, "node_modules", ".bin"), { recursive: true })
    writeFileSync(
      path.join(dir, "stryker.mjs"),
      [
        'import { mkdirSync, writeFileSync } from "node:fs"',
        'process.on("SIGINT", () => {',
        '  mkdirSync("reports", { recursive: true })',
        '  writeFileSync("reports/stryker-incremental.json", "{}")',
        "  process.exit(130)",
        "})",
        `setTimeout(() => process.exit(${String(status)}), ${String(ms)})`,
      ].join("\n"),
    )
    const bin = path.join(dir, "node_modules", ".bin", "stryker")
    writeFileSync(bin, '#!/bin/sh\nexec node "$(dirname "$0")/../../stryker.mjs" "$@"\n')
    chmodSync(bin, 0o755)
    return dir
  }
  /** Runs the step's script as GitHub runs a step under `shell: bash`, stopping at `minutes`. */
  const run = (/** @type {string} */ dir, /** @type {string} */ minutes) =>
    spawnSync(BASH, ["--noprofile", "--norc", "-eo", "pipefail", "-c", strykerOf(DOC).run], {
      cwd: tmpdir(),
      encoding: "utf8",
      env: { ...process.env, DIR: dir, FORCE: "false", STRYKER_MINUTES: minutes },
    })

  it("stops Stryker alone with SIGINT, keeps the file it saves and fails with 124", () => {
    const dir = leg(60_000, 0)
    const result = run(dir, "0.02")
    assert.equal(result.status, 124, result.stdout + result.stderr)
    assert.match(result.stdout, /::error::Stryker ran past 0\.02 min and saved the mutants/)
    assert.equal(readFileSync(path.join(dir, "reports", "stryker-incremental.json"), "utf8"), "{}")
  })

  it("passes Stryker's own status on when it ends in its time", () => {
    const result = run(leg(10, 1), "1")
    assert.equal(result.status, 1, result.stdout + result.stderr)
    assert.doesNotMatch(result.stdout, /::error::/)
  })
})
