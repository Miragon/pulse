// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import {
  CAMUNDA7_E2E_CONDITION,
  CAMUNDA7_E2E_ENGINE,
  checkVscodeE2e,
  e2eRun,
  ENGINE_SCRIPT,
} from "./check-github-config-vscode-e2e.mjs"
import { CAMUNDA8_WORKFLOW, CI_WORKFLOW } from "./check-github-config.mjs"

/**
 * checkVscodeE2e over the repository's workflows and engine.mjs, and the plants that break each
 * rule: for every e2e job (the one on Camunda 7 in ci.yml, the one on Camunda 8 in
 * engines-camunda8.yml) a masked e2e step, a continue-on-error of the job, the user-namespace step
 * missing, masked or after the e2e, VS Code's sandbox off and no screenshots; for the one on
 * Camunda 7 a leg or engine.mjs's default that drifts from the Engines legs, an engine started past
 * its leg, a scope that is not its own, a secret, a kept token, Podman and an "Engines" check that
 * does not read it.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (/** @type {string} */ file) => readFileSync(path.join(ROOT, file), "utf8")
const ENGINE = read(ENGINE_SCRIPT)

/**
 * ci.yml and engines-camunda8.yml, each changed by `edit` on a fresh copy.
 * @param {(ci: any, c8: any) => void} [edit]
 */
function workflows(edit = () => {}) {
  const ci = parse(read(CI_WORKFLOW))
  const c8 = parse(read(CAMUNDA8_WORKFLOW))
  edit(ci, c8)
  return new Map([
    [CI_WORKFLOW, ci],
    [CAMUNDA8_WORKFLOW, c8],
  ])
}

/** The errors of `edit`, one per line. @param {(ci: any, c8: any) => void} edit */
const errorsOf = (edit, engine = ENGINE) => checkVscodeE2e(workflows(edit), engine).join("\n")

const e2eOf = (/** @type {any} */ ci) => ci.jobs["vscode-e2e"]
const c8E2eOf = (/** @type {any} */ c8) => c8.jobs["vscode-e2e"]
/** @param {any} job @param {string} text */
const stepOf = (job, text) =>
  job.steps.find((/** @type {any} */ step) => String(step.run ?? "").includes(text))
/** @param {any} job @param {string} text */
const indexOf = (job, text) => job.steps.indexOf(stepOf(job, text))
const LIFT = "apparmor_restrict_unprivileged_userns"

describe("checkVscodeE2e", () => {
  it("passes the repository's workflows and engine.mjs", () => {
    assert.deepEqual(checkVscodeE2e(workflows(), ENGINE), [])
  })

  it("fails an e2e step that cannot fail its job: continue-on-error, a skip, a masked run", () => {
    /** @type {Array<(step: any) => unknown>} */
    const masks = [
      (step) => (step["continue-on-error"] = true),
      (step) => (step.if = "false"),
      (step) => (step.run += " || true"),
      (step) => (step.run = `${step.run}\ntrue`),
      (step) => (step.run = step.run.replace("xvfb-run -a ", "")),
    ]
    for (const mask of masks) {
      for (const [file, job, script] of /** @type {const} */ ([
        [CI_WORKFLOW, (/** @type {any} */ ci) => e2eOf(ci), "test:e2e"],
        [
          CAMUNDA8_WORKFLOW,
          (/** @type {any} */ _ci, /** @type {any} */ c8) => c8E2eOf(c8),
          "test:e2e:c8",
        ],
      ])) {
        const errors = errorsOf((ci, c8) => mask(stepOf(job(ci, c8), `run ${script}`)))
        assert.match(
          errors,
          new RegExp(
            `${file}: job vscode-e2e, step .*: the e2e runs in one step that fails its job`,
          ),
          `${file} ${String(mask)}`,
        )
      }
    }
    assert.equal(
      e2eRun("test:e2e"),
      "xvfb-run -a pnpm --fail-if-no-match --filter pulse-cockpit run test:e2e",
    )
  })

  it("fails an e2e job that sets continue-on-error, true or an expression, in both workflows", () => {
    for (const [file, job, leg] of /** @type {const} */ ([
      [CI_WORKFLOW, (/** @type {any} */ ci) => e2eOf(ci), "matrix.flavor == 'cibseven'"],
      [
        CAMUNDA8_WORKFLOW,
        (/** @type {any} */ _ci, /** @type {any} */ c8) => c8E2eOf(c8),
        "matrix.leg.security == 'basic'",
      ],
    ])) {
      for (const value of [true, `\${{ ${leg} }}`]) {
        const errors = errorsOf((ci, c8) => {
          job(ci, c8)["continue-on-error"] = value
        })
        assert.match(
          errors,
          new RegExp(`${file}: job vscode-e2e sets continue-on-error, so a failed e2e reaches`),
          `${file} ${String(value)}`,
        )
      }
    }
  })

  it("lifts the user-namespace restriction before the e2e, unmasked, in every e2e job", () => {
    const missing = errorsOf((ci) => {
      e2eOf(ci).steps.splice(indexOf(e2eOf(ci), LIFT), 1)
    })
    assert.match(missing, /ci\.yml: job vscode-e2e never lifts AppArmor's apparmor_restrict/)
    const after = errorsOf((_ci, c8) => {
      const job = c8E2eOf(c8)
      const [lift] = job.steps.splice(indexOf(job, LIFT), 1)
      job.steps.push(lift)
    })
    assert.match(after, /engines-camunda8\.yml: job vscode-e2e lifts .* only after the e2e/)
    const masked = errorsOf((ci) => {
      stepOf(e2eOf(ci), LIFT).if = "runner.arch == 'ARM64'"
    })
    assert.match(masked, /ci\.yml: job vscode-e2e lifts .* under a condition/)
  })

  it("keeps VS Code's sandbox on and uploads the screenshots of a failed e2e", () => {
    const sandboxOff = errorsOf((ci) => {
      e2eOf(ci).env.PULSE_VSCODE_NO_SANDBOX = "1"
    })
    assert.match(sandboxOff, /ci\.yml: job vscode-e2e turns VS Code's sandbox off/)
    const noScreenshots = errorsOf((_ci, c8) => {
      const job = c8E2eOf(c8)
      job.steps = job.steps.filter(
        (/** @type {any} */ step) =>
          step.with?.path === undefined ||
          !String(step.uses).startsWith("actions/upload-artifact@"),
      )
    })
    assert.match(noScreenshots, /engines-camunda8\.yml: job vscode-e2e uploads no screenshots/)
  })
})

describe("checkVscodeE2e on the e2e on Camunda 7", () => {
  it("runs it in exactly one job of ci.yml, which the Engines check reads", () => {
    const gone = errorsOf((ci) => {
      delete ci.jobs["vscode-e2e"]
      ci.jobs["engines-result"].needs = ["engines", "engines-camunda8"]
    })
    assert.match(gone, /exactly one job runs Pulse for VS Code's e2e on Camunda 7 .*found 0/)
    const unread = errorsOf((ci) => {
      ci.jobs["engines-result"].needs = ["engines", "engines-camunda8"]
    })
    assert.match(unread, /"Engines" check does not need job vscode-e2e/)
  })

  it("runs it in the vscode-camunda7 scope, for a pull request from a fork too, with no secret", () => {
    for (const condition of [
      "needs.changes.outputs.vscode == 'true'",
      `${CAMUNDA7_E2E_CONDITION} && github.event.pull_request.head.repo.full_name == github.repository`,
      undefined,
    ]) {
      const errors = errorsOf((ci) => {
        e2eOf(ci).if = condition
      })
      assert.match(errors, /runs in the vscode-camunda7 scope, a pull request from a fork included/)
    }
    const wrapped = errorsOf((ci) => {
      e2eOf(ci).if = `\${{ ${CAMUNDA7_E2E_CONDITION} }}`
    })
    assert.equal(wrapped, "")
    const secret = errorsOf((ci) => {
      e2eOf(ci).env.TOKEN = "${{ secrets.GITHUB_TOKEN }}"
    })
    assert.match(secret, /reads a secret, which a pull request from a fork never gets/)
  })

  it("reads only, keeps no token, has a timeout and starts its engine on Docker", () => {
    const errors = errorsOf((ci) => {
      const job = e2eOf(ci)
      job.permissions = { contents: "write" }
      delete job["timeout-minutes"]
      delete job.steps[0].with
      delete job.env.PULSE_CONTAINER_TOOL
    })
    assert.match(errors, /names permissions: it reads only/)
    assert.match(errors, /has no timeout-minutes/)
    assert.match(errors, /persist-credentials: false/)
    assert.match(errors, /env PULSE_CONTAINER_TOOL: docker/)
  })

  it("starts each leg's engine with engine:up in one step before the e2e", () => {
    /** @type {Array<(job: any) => unknown>} */
    const plants = [
      (job) => delete stepOf(job, "engine:up").env,
      (job) => (stepOf(job, "engine:up").env.PULSE_ENGINE_IMAGE = "operaton/operaton:2.1.5"),
      (job) => (stepOf(job, "engine:up")["continue-on-error"] = true),
      (job) => job.steps.push(job.steps.splice(indexOf(job, "engine:up"), 1)[0]),
    ]
    for (const plant of plants) {
      const errors = errorsOf((ci) => plant(e2eOf(ci)))
      assert.match(errors, /starts its engine in one step before the e2e/, String(plant))
    }
    assert.deepEqual(CAMUNDA7_E2E_ENGINE.env, { PULSE_ENGINE_IMAGE: "${{ matrix.image }}" })
  })

  it("runs on the Engines legs with engine.mjs's default among them, each side moved alone failing", () => {
    const legs = (/** @type {any} */ job) => job.strategy.matrix.include
    const bumped = (/** @type {any} */ leg) =>
      leg.flavor === "operaton" ? { ...leg, image: "operaton/operaton:2.2.0" } : leg
    const e2eAlone = errorsOf((ci) => {
      e2eOf(ci).strategy.matrix.include = legs(e2eOf(ci)).map(bumped)
    })
    assert.match(
      e2eAlone,
      /runs on cibseven .*, operaton operaton\/operaton:2\.2\.0, the Engines legs/,
    )
    assert.match(
      e2eAlone,
      /engine\.mjs starts operaton\/operaton:2\.1\.5 when PULSE_ENGINE_IMAGE names none/,
    )
    const enginesAlone = errorsOf((ci) => {
      ci.jobs.engines.strategy.matrix.include = legs(ci.jobs.engines).map(bumped)
    })
    assert.match(enginesAlone, /the Engines legs \(job engines\) on .*operaton\/operaton:2\.2\.0: /)
    const defaultAlone = errorsOf(
      () => {},
      ENGINE.replace('"operaton/operaton:2.1.5"', '"operaton/operaton:2.2.0"'),
    )
    assert.match(
      defaultAlone,
      /starts operaton\/operaton:2\.2\.0 when PULSE_ENGINE_IMAGE names none, which no leg/,
    )
    const dropped = errorsOf((ci) => {
      e2eOf(ci).strategy.matrix.include = legs(e2eOf(ci)).filter(
        (/** @type {any} */ leg) => leg.flavor === "operaton",
      )
    })
    assert.match(dropped, /runs on operaton operaton\/operaton:2\.1\.5, the Engines legs/)
    assert.match(checkVscodeE2e(workflows(), undefined).join("\n"), /starts no image when/)
  })
})
