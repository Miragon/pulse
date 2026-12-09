// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import {
  CLI_BINARY_JOBS,
  checkCliBinaryRunners,
  isIntelMacRunner,
} from "./check-github-config-cli-binaries.mjs"

/**
 * checkCliBinaryRunners over the repository's publish-cli.yml and ci.yml, and the plants that
 * bring an Intel Mac back into a CLI binary matrix: the leg 0.38.0 built on macos-26-intel, another
 * Intel label in either matrix or as a job's own runs-on, in any case, and a job of the list renamed
 * away; and those that hide the runners from the check: a matrix, a matrix value or a runs-on
 * built by an expression, a job without runs-on. The arm64 labels, `-xlarge` among them, pass.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")

/** The two workflows as parsed, each changed by `edit`. @param {(docs: Map<string, any>) => void} edit */
const errorsOf = (edit = () => {}) => {
  const docs = new Map(
    CLI_BINARY_JOBS.map(({ file }) => [file, parse(readFileSync(path.join(ROOT, file), "utf8"))]),
  )
  edit(docs)
  return checkCliBinaryRunners(docs)
}
/** @param {Map<string, any>} docs @param {number} at */
const jobAt = (docs, at) => {
  const { file, job } = CLI_BINARY_JOBS[at] ?? { file: "", job: "" }
  return docs.get(file).jobs[job]
}
const REASON =
  /Node\.js supports single executable applications on macOS arm64 only, and the owner decided on 2026-12-09 that Intel Macs get no standalone executable/

describe("checkCliBinaryRunners", () => {
  it("passes the repository's CLI binary matrices, which build on no Intel Mac", () => {
    assert.deepEqual(errorsOf(), [])
  })

  it("fails the Intel Mac leg of 0.38.0 in publish-cli.yml, naming the reason and the decision", () => {
    const errors = errorsOf((docs) => {
      jobAt(docs, 0).strategy.matrix.include.push({
        target: "macos-x64",
        runner: "macos-26-intel",
        file: "pulse-cli-macos-x64",
      })
    })
    assert.equal(errors.length, 1)
    assert.match(
      errors[0] ?? "",
      /^\.github\/workflows\/publish-cli\.yml job binaries: macos-26-intel/,
    )
    assert.match(errors[0] ?? "", REASON)
    assert.match(errors[0] ?? "", /the npm package @miragon\/pulse-cli or the image ghcr\.io/)
  })

  it("fails an Intel Mac runner in ci.yml's matrix and as a job's own runs-on", () => {
    for (const runner of ["macos-15-intel", "macos-13", "macos-14-large", "macos-latest-large"]) {
      const errors = errorsOf((docs) => {
        jobAt(docs, 1).strategy.matrix.include.push({ target: "macos-x64", runner })
      })
      assert.match(
        errors.join("\n"),
        new RegExp(`ci\\.yml job cli-binaries: ${runner} is an Intel`),
      )
    }
    const own = errorsOf((docs) => {
      jobAt(docs, 0)["runs-on"] = ["macos-12"]
    })
    assert.match(own.join("\n"), /publish-cli\.yml job binaries: macos-12 is an Intel Mac runner/)
  })

  it("fails a CLI binary job that is gone, whose matrix it no longer reads", () => {
    const errors = errorsOf((docs) => {
      const { jobs } = docs.get(CLI_BINARY_JOBS[1]?.file ?? "")
      jobs["cli-executables"] = jobs["cli-binaries"]
      delete jobs["cli-binaries"]
    })
    assert.deepEqual(errors, [
      ".github/workflows/ci.yml: no job cli-binaries, the CLI binary matrix lint:github reads",
    ])
  })

  it("tells the Intel labels from the arm64 ones", () => {
    const intel = ["macos-26-intel", "macos-15-intel", "macos-13", "macos-10.15", "macos-15-large"]
    const other = ["macos-latest", "macos-14", "macos-26", "macos-13-xlarge", "macos-latest-xlarge"]
    const rest = ["ubuntu-latest", "windows-latest", "macos-x64", "pulse-cli-macos-x64"]
    assert.deepEqual(intel.filter(isIntelMacRunner), intel)
    assert.deepEqual([...other, ...rest].filter(isIntelMacRunner), [])
  })

  it("reads a label in any case, as GitHub matches runner labels", () => {
    const intel = ["macOS-15-intel", "MACOS-13", "macOS-latest-large", "macos-26-Intel"]
    assert.deepEqual(intel.filter(isIntelMacRunner), intel)
    assert.deepEqual(["macOS-latest", "macOS-14-xlarge"].filter(isIntelMacRunner), [])
    const errors = errorsOf((docs) => {
      jobAt(docs, 0).strategy.matrix.include.push({ target: "macos-x64", runner: "macOS-15-intel" })
    })
    assert.match(errors.join("\n"), /publish-cli\.yml job binaries: macOS-15-intel is an Intel/)
  })

  it("fails a runner it cannot read: a matrix or a value built by an expression, no runs-on", () => {
    const fromJson = '${{ fromJSON(\'{"include":[{"runner":"macos-15-intel"}]}\') }}'
    /** @type {[string, (job: any) => void][]} */
    const plants = [
      [fromJson, (job) => (job.strategy.matrix = fromJson)],
      [fromJson, (job) => (job.strategy.matrix.include = fromJson)],
      [
        "${{ inputs.runner }}",
        (job) => (job.strategy.matrix.include[0].runner = "${{ inputs.runner }}"),
      ],
      ["${{ vars.MAC_RUNNER }}", (job) => (job["runs-on"] = "${{ vars.MAC_RUNNER }}")],
      ["no runs-on", (job) => delete job["runs-on"]],
    ]
    for (const [at, { file, job }] of CLI_BINARY_JOBS.entries()) {
      for (const [what, plant] of plants) {
        const errors = errorsOf((docs) => plant(jobAt(docs, at)))
        assert.equal(errors.length, 1, `${file} ${what}: ${errors.join("\n")}`)
        assert.ok(errors[0]?.startsWith(`${file} job ${job}: ${what}`), errors[0])
        assert.match(errors[0] ?? "", /lint:github cannot read the runner/)
      }
    }
  })
})
