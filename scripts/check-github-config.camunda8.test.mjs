// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import {
  CAMUNDA8_CALL_CONDITION,
  CAMUNDA8_SETTINGS,
  CAMUNDA8_TRIGGERS,
  CAMUNDA8_WORKFLOW,
  CI_WORKFLOW,
  checkCamunda8Legs,
} from "./check-github-config.mjs"

/**
 * checkCamunda8Legs over the repository's workflows and the plants that break each rule: a trigger
 * past ci.yml's guard, a caller without the fork guard, an image only one side names, the
 * "Engines" check without the legs, a wider permission, a kept token, a job without a timeout.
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
    assert.equal(checkCamunda8Legs(workflows(), settingsAlone).length, 1)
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
