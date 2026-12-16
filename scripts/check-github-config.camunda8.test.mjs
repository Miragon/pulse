// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import {
  CAMUNDA8_CALL_CONDITION,
  CAMUNDA8_CALL_WITH,
  CAMUNDA8_SETTINGS,
  CAMUNDA8_TRIGGERS,
  CAMUNDA8_WORKFLOW,
  CI_WORKFLOW,
  checkCamunda8Legs,
} from "./check-github-config.mjs"

/**
 * checkCamunda8Legs over the repository's workflows and the plants that break each rule: a trigger
 * past ci.yml's guard, a caller without the fork guard or a suite's scope, an image only one side
 * names, the "Engines" check without the legs, a wider permission, a kept token, a job without a
 * timeout, the CLI's legs outside their own job and scope, a step of a suite no entry names; and
 * for Pulse for VS Code's e2e a pull request leg without OIDC, a security no leg runs, a cluster
 * started past its leg and a job that runs outside its scope.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(path.join(ROOT, file), "utf8")
const SETTINGS = JSON.parse(read(CAMUNDA8_SETTINGS))

/**
 * The repository's ci.yml and engines-camunda8.yml, each changed by `edit` on a fresh copy.
 * @param {(legs: any, ci: any) => void} [edit]
 */
function workflows(edit = () => {}) {
  const legs = parse(read(CAMUNDA8_WORKFLOW))
  const ci = parse(read(CI_WORKFLOW))
  edit(legs, ci)
  return new Map([
    [CAMUNDA8_WORKFLOW, legs],
    [CI_WORKFLOW, ci],
  ])
}

const jobOf = (doc) => Object.values(doc.jobs)[0]
const e2eOf = (doc) => doc.jobs["vscode-e2e"]
/** The e2e's matrix with these legs, in the form the workflow writes them. */
const e2eLegs = (pullRequest, nightly) =>
  `\${{ fromJSON(inputs.legs == 'pull-request' && '${JSON.stringify(pullRequest)}' || ` +
  `'${JSON.stringify(nightly)}') }}`
const OIDC_810 = { image: "camunda/camunda:8.10.9", security: "oidc" }
const NIGHTLY = [
  { image: "camunda/camunda:8.10.9", security: "none" },
  { image: "camunda/camunda:8.10.9", security: "basic" },
  { image: "camunda/camunda:8.9.28", security: "oidc" },
]

describe("checkCamunda8Legs", () => {
  it("passes the repository's workflows against the suites' cluster settings", () => {
    assert.deepEqual(checkCamunda8Legs(workflows(), SETTINGS), [])
  })

  it("runs the legs on ci.yml's call, a schedule and a dispatch, never a pull request of its own", () => {
    const pullRequest = workflows((legs) => {
      legs.on.pull_request = { branches: ["main"] }
    })
    assert.match(checkCamunda8Legs(pullRequest, SETTINGS).join("\n"), /runs on pull_request;/)
    const noSchedule = workflows((legs) => {
      delete legs.on.schedule
    })
    assert.match(checkCamunda8Legs(noSchedule, SETTINGS)[0] ?? "", /does not run on schedule/)
    assert.deepEqual(CAMUNDA8_TRIGGERS, ["workflow_call", "schedule", "workflow_dispatch"])
    assert.equal(checkCamunda8Legs(new Map(), SETTINGS).length, 1)
  })

  it("starts exactly the images the suites name, each side bumped alone failing", () => {
    const matrixAlone = workflows((legs) => {
      jobOf(legs).strategy.matrix.image = ["camunda/camunda:8.9.28", "camunda/camunda:8.11.0"]
    })
    assert.match(
      checkCamunda8Legs(matrixAlone, SETTINGS)[0] ?? "",
      /starts camunda\/camunda:8\.11\.0, camunda\/camunda:8\.9\.28, the suites .*: bump them/,
    )
    const settingsAlone = {
      ...SETTINGS,
      images: {
        ...SETTINGS.images,
        camunda: [...SETTINGS.images.camunda, "camunda/camunda:8.11.0"],
      },
    }
    // Every job misses it, the conformance legs, the CLI's and the e2e, whose pull request leg runs
    // the newest.
    const missed = checkCamunda8Legs(workflows(), settingsAlone)
    assert.equal(missed.filter((error) => /: bump them together$/.test(error)).length, 3)
    assert.match(missed.join("\n"), /pull request runs one leg, on camunda\/camunda:8\.11\.0 with/)
  })

  it("calls the legs from ci.yml in the camunda8 scope, never for a pull request from a fork", () => {
    for (const condition of [
      "needs.changes.outputs.camunda8 == 'true'",
      `${CAMUNDA8_CALL_CONDITION} || true`,
      "github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository",
    ]) {
      const plant = workflows((_legs, ci) => {
        ci.jobs["engines-camunda8"].if = condition
      })
      assert.match(
        checkCamunda8Legs(plant, SETTINGS)[0] ?? "",
        /never for a pull request from a fork/,
        condition,
      )
    }
    const wrapped = workflows((_legs, ci) => {
      ci.jobs["engines-camunda8"].if = `\${{ ${CAMUNDA8_CALL_CONDITION} }}`
    })
    assert.deepEqual(checkCamunda8Legs(wrapped, SETTINGS), [])
    const uncalled = workflows((_legs, ci) => {
      delete ci.jobs["engines-camunda8"]
    })
    assert.match(checkCamunda8Legs(uncalled, SETTINGS)[0] ?? "", /exactly one job calls .*found 0/)
    const secrets = workflows((_legs, ci) => {
      ci.jobs["engines-camunda8"].secrets = "inherit"
    })
    assert.match(checkCamunda8Legs(secrets, SETTINGS)[0] ?? "", /passes secrets/)
  })

  it("calls them in each suite's scope: the condition and the inputs name both", () => {
    const conformanceOnly = workflows((_legs, ci) => {
      ci.jobs["engines-camunda8"].if = CAMUNDA8_CALL_CONDITION.replace(
        " || needs.changes.outputs.vscode-camunda8 == 'true'",
        "",
      )
    })
    assert.match(checkCamunda8Legs(conformanceOnly, SETTINGS)[0] ?? "", /scopes of the Camunda 8/)
    const withoutCli = workflows((_legs, ci) => {
      ci.jobs["engines-camunda8"].if = CAMUNDA8_CALL_CONDITION.replace(
        " || needs.changes.outputs.cli-camunda8 == 'true'",
        "",
      )
    })
    assert.match(checkCamunda8Legs(withoutCli, SETTINGS)[0] ?? "", /scopes of the Camunda 8/)
    for (const edit of [
      (/** @type {any} */ call) => delete call.with["vscode-e2e"],
      (/** @type {any} */ call) => delete call.with.cli,
      (/** @type {any} */ call) => (call.with.cli = "${{ needs.changes.outputs.camunda8 }}"),
      (/** @type {any} */ call) => (call.with["vscode-e2e"] = "true"),
      (/** @type {any} */ call) => (call.with.conformance = "${{ needs.changes.outputs.vscode }}"),
      (/** @type {any} */ call) => (call.with.legs = "nightly"),
    ]) {
      const plant = workflows((_legs, ci) => edit(ci.jobs["engines-camunda8"]))
      assert.match(
        checkCamunda8Legs(plant, SETTINGS)[0] ?? "",
        /each suite its scope, exactly with:/,
        String(edit),
      )
    }
    assert.deepEqual(CAMUNDA8_CALL_WITH, {
      legs: "pull-request",
      conformance: "${{ needs.changes.outputs.camunda8 }}",
      cli: "${{ needs.changes.outputs.cli-camunda8 }}",
      "vscode-e2e": "${{ needs.changes.outputs.vscode-camunda8 }}",
    })
  })

  it("runs the CLI's legs in their own job in the cli-camunda8 scope, and every suite step as a suite's", () => {
    const cliJob = (/** @type {any} */ doc) => doc.jobs.cli
    const unguarded = workflows((doc) => {
      delete cliJob(doc).if
    })
    assert.match(
      checkCamunda8Legs(unguarded, SETTINGS)[0] ?? "",
      /job cli runs .*pulse-cli run test:engines, so it runs in the cli-camunda8 scope: if: inputs\.cli != 'false'/,
    )
    // A CLI step back in the conformance legs would run them for the CLI alone, or the CLI's for
    // a change of the adapter: that job cannot skip on both inputs.
    const merged = workflows((doc) => {
      jobOf(doc).steps.push(cliJob(doc).steps.at(-1))
    })
    assert.match(
      checkCamunda8Legs(merged, SETTINGS).join("\n"),
      /job legs runs .*pulse-cli run test:engines, so it runs in the cli-camunda8 scope/,
    )
    const gone = workflows((doc) => {
      delete doc.jobs.cli
    })
    assert.match(
      checkCamunda8Legs(gone, SETTINGS)[0] ?? "",
      /no job runs .*pulse-cli run test:engines/,
    )
    const unknown = workflows((doc) => {
      jobOf(doc).steps.push({
        name: "C7 adapter",
        run: "pnpm --fail-if-no-match --filter @miragon/pulse-c7-adapter run test:engines",
      })
    })
    assert.match(
      checkCamunda8Legs(unknown, SETTINGS)[0] ?? "",
      /step "C7 adapter" runs a suite no entry of CAMUNDA8_SUITES names/,
    )
  })

  it("has the one requirable Engines check read the legs", () => {
    const alone = workflows((_legs, ci) => {
      ci.jobs["engines-result"].needs = ["engines"]
    })
    assert.match(
      checkCamunda8Legs(alone, SETTINGS)[0] ?? "",
      /"Engines" check does not need job engines-camunda8/,
    )
  })

  it("reads only: no wider permission, no token kept by the checkout, a timeout per job", () => {
    const wider = workflows((legs) => {
      legs.permissions = { contents: "read", packages: "write" }
      jobOf(legs).permissions = { contents: "write" }
    })
    assert.equal(checkCamunda8Legs(wider, SETTINGS).length, 2)
    const kept = workflows((legs) => {
      delete jobOf(legs).steps[0].with
      delete jobOf(legs)["timeout-minutes"]
    })
    const errors = checkCamunda8Legs(kept, SETTINGS).join("\n")
    assert.match(errors, /persist-credentials: false/)
    assert.match(errors, /has no timeout-minutes/)
  })
})

describe("checkCamunda8Legs on Pulse for VS Code's e2e", () => {
  it("passes the e2e's legs: OIDC on 8.10 for a pull request, the rest nightly", () => {
    const legs = workflows((doc) => {
      e2eOf(doc).strategy.matrix.leg = e2eLegs([OIDC_810], NIGHTLY)
    })
    assert.deepEqual(checkCamunda8Legs(legs, SETTINGS), [])
  })

  it("runs the pull request leg with OIDC on the newest image, which walks every step", () => {
    for (const pullRequest of [
      [{ ...OIDC_810, security: "none" }],
      [{ ...OIDC_810, security: "basic" }],
      [OIDC_810, { ...OIDC_810, security: "basic" }],
      [{ ...OIDC_810, image: "camunda/camunda:8.9.28" }],
      [],
    ]) {
      const plant = workflows((doc) => {
        e2eOf(doc).strategy.matrix.leg = e2eLegs(pullRequest, NIGHTLY)
      })
      assert.match(
        checkCamunda8Legs(plant, SETTINGS).join("\n"),
        /the pull request runs one leg, on camunda\/camunda:8\.10\.9 with security oidc/,
        JSON.stringify(pullRequest),
      )
    }
  })

  it("runs every security of the cluster across the legs, on exactly the suites' images", () => {
    const noBasic = workflows((doc) => {
      e2eOf(doc).strategy.matrix.leg = e2eLegs([OIDC_810], [NIGHTLY[0], NIGHTLY[2]])
    })
    assert.match(
      checkCamunda8Legs(noBasic, SETTINGS)[0] ?? "",
      /the legs run security none, oidc, the cluster knows basic, none, oidc/,
    )
    const one = workflows((doc) => {
      e2eOf(doc).strategy.matrix.leg = e2eLegs([OIDC_810], [NIGHTLY[0], NIGHTLY[1]])
    })
    assert.match(
      checkCamunda8Legs(one, SETTINGS)[0] ?? "",
      /job vscode-e2e starts camunda\/camunda:8\.10\.9, the suites .*: bump them together/,
    )
    const unread = workflows((doc) => {
      e2eOf(doc).strategy.matrix.leg = `\${{ fromJSON('${JSON.stringify([OIDC_810])}') }}`
    })
    assert.match(checkCamunda8Legs(unread, SETTINGS).join("\n"), /job vscode-e2e names no legs/)
  })

  it("starts each leg's cluster from the leg's image and security", () => {
    const cluster = (doc) =>
      e2eOf(doc).steps.find((/** @type {any} */ step) => String(step.run).includes("c8:up"))
    for (const edit of [
      (/** @type {any} */ step) => delete step.env.SECURITY,
      (/** @type {any} */ step) => (step.env.PULSE_ENGINE_IMAGE = "camunda/camunda:8.10.9"),
      (/** @type {any} */ step) => (step.run = step.run.replace(' --security "$SECURITY"', "")),
      (/** @type {any} */ step) => (step.run = step.run.replace("$SECURITY", "oidc")),
    ]) {
      const plant = workflows((doc) => edit(cluster(doc)))
      assert.match(
        checkCamunda8Legs(plant, SETTINGS)[0] ?? "",
        /job vscode-e2e starts its cluster in one step/,
        String(edit),
      )
    }
  })

  it("runs the e2e in its scope alone, and fails without it", () => {
    const unguarded = workflows((doc) => {
      delete e2eOf(doc).if
    })
    assert.match(
      checkCamunda8Legs(unguarded, SETTINGS)[0] ?? "",
      /job vscode-e2e runs .*test:e2e:c8, so it runs in the vscode-camunda8 scope: if: inputs\.vscode-e2e != 'false'/,
    )
    const crossed = workflows((doc) => {
      jobOf(doc).if = "inputs.vscode-e2e != 'false'"
    })
    assert.match(
      checkCamunda8Legs(crossed, SETTINGS)[0] ?? "",
      /job legs runs .*pulse-c8-adapter run test:engines, so it runs in the camunda8 scope/,
    )
    const gone = workflows((doc) => {
      delete doc.jobs["vscode-e2e"]
    })
    assert.match(checkCamunda8Legs(gone, SETTINGS)[0] ?? "", /no job runs xvfb-run .*test:e2e:c8/)
  })

  it("fails a suite's step that cannot fail its job: continue-on-error, a skip, a masked run", () => {
    const stepOf = (/** @type {any} */ job, /** @type {string} */ run) =>
      job.steps.find((/** @type {any} */ step) => String(step.run).includes(run))
    const e2e = (/** @type {any} */ doc) => stepOf(e2eOf(doc), "test:e2e:c8")
    const adapter = (/** @type {any} */ doc) => stepOf(jobOf(doc), "run test:engines")
    /** @type {Array<[(doc: any) => unknown, RegExp]>} */
    const plants = [
      [(doc) => (e2e(doc)["continue-on-error"] = true), /step "Pulse for VS Code on the cluster/],
      [(doc) => (e2e(doc).if = "false"), /step "Pulse for VS Code on the cluster/],
      [(doc) => (e2e(doc).run += " || true"), /no job runs xvfb-run|step "Pulse for VS Code/],
      [(doc) => (adapter(doc).if = "false"), /step "Adapter conformance/],
      [(doc) => (adapter(doc).run += "\ntrue"), /step "Adapter conformance/],
      [(doc) => (stepOf(e2eOf(doc), "c8:up")["continue-on-error"] = true), /starts its cluster/],
    ]
    for (const [edit, message] of plants) {
      const plant = workflows((doc) => edit(doc))
      assert.match(checkCamunda8Legs(plant, SETTINGS).join("\n"), message, String(edit))
    }
  })

  it("leaves the e2e to the one requirable Engines check, as the conformance legs", () => {
    const alone = workflows((_legs, ci) => {
      ci.jobs["engines-result"].needs = ["engines"]
    })
    assert.match(
      checkCamunda8Legs(alone, SETTINGS).join("\n"),
      /"Engines" check does not need job engines-camunda8/,
    )
  })
})
