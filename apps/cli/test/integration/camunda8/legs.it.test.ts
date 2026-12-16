/**
 * The CLI's cluster suite (camunda8.it.test.ts) runs where it should, on the cluster it names:
 * `PULSE_CLI_IT_ENGINES` selects it beside the Camunda 7 engines and fails on a name it does not
 * know; `PULSE_ENGINE_IMAGE` and `PULSE_C8_SECURITY` name one of the stack's images and securities
 * or fail; and the job cli of CI's Camunda 8 legs builds the CLI and runs the suite in two steps,
 * each setting every variable it reads from the leg, the cluster suite alone, without security and
 * with Basic on a pull request and with OIDC nightly, so every security of the stack. Without
 * Docker.
 */

import { readFileSync } from "node:fs"
import { afterEach, describe, expect, it, vi } from "vitest"
import { isSelected } from "../support/selection.js"
import { c8Leg } from "./cluster.js"

const WORKFLOW = new URL("../../../../../.github/workflows/engines-camunda8.yml", import.meta.url)
const SETTINGS = JSON.parse(
  readFileSync(
    new URL(
      "../../../../../packages/connectors/c8/c8-adapter/test/support/cluster-settings.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { readonly images: { readonly camunda: string[] }; readonly security: object }
const CLUSTER_SOURCE = new URL("cluster.ts", import.meta.url)
const CLI_RUN = "--filter @miragon/pulse-cli run test:engines"
/** A step's env and condition: the leg's image and the security of its field, the suite alone. */
const stepOf = (field: string) => ({
  if: `\${{ !cancelled() && steps.build.outcome == 'success' && matrix.leg.${field} != '' }}`,
  env: {
    PULSE_ENGINE_IMAGE: "${{ matrix.image }}",
    PULSE_C8_SECURITY: `\${{ matrix.leg.${field} }}`,
    PULSE_CLI_IT_ENGINES: "camunda8",
    PULSE_CLI_IT_SKIP_PACK: '"1"',
  },
})

/** A job of the workflow, as its text: from its key to the next job's. */
const jobOf = (workflow: string, id: string) =>
  workflow.split(/\n(?= {2}[\w-]+:\n)/).find((job) => job.startsWith(`  ${id}:\n`)) ?? ""

/** Each step of a job, as its text: a step starts with a dash at the steps' indent. */
const stepsOf = (job: string) => job.split(/\n {6}- /).slice(1)

/** A step's condition and env, each value as the workflow writes it. */
function stepFields(step: string) {
  const block = /^ {8}env:\n((?: {10}.*\n?)+)/m.exec(step)?.[1] ?? ""
  const env = [...block.matchAll(/^ {10}(\w+): (.+)$/gm)].map(([, name, value]) => [name, value])
  return { if: /^ {8}if: (.+)$/m.exec(step)?.[1], env: Object.fromEntries(env) as object }
}

/** The fields of a job's legs, the pull request ones and the nightly ones, by the matrix. */
function legsOf(job: string) {
  const [, pullRequest = "[]", nightly = "[]"] =
    /inputs\.legs == 'pull-request'\s*&&\s*'([^']*)'\s*\|\|\s*'([^']*)'/.exec(job) ?? []
  const logins = (legs: string) =>
    (JSON.parse(legs) as { cli?: string; cliLogin?: string }[]).map(({ cli, cliLogin }) => [
      cli,
      cliLogin,
    ])
  return { pullRequest: logins(pullRequest), nightly: logins(nightly) }
}

describe("PULSE_CLI_IT_ENGINES", () => {
  it("selects the cluster suite beside the Camunda 7 engines, every one without a value", () => {
    expect(isSelected("camunda8", {})).toBe(true)
    expect(isSelected("operaton", {})).toBe(true)
    expect(isSelected("camunda8", { PULSE_CLI_IT_ENGINES: " camunda8 " })).toBe(true)
    expect(isSelected("cibseven", { PULSE_CLI_IT_ENGINES: "camunda8" })).toBe(false)
    expect(isSelected("camunda8", { PULSE_CLI_IT_ENGINES: "operaton,cibseven" })).toBe(false)
  })

  it("fails on a name it does not know, so a typo never passes as a skipped run", () => {
    expect(() => isSelected("camunda8", { PULSE_CLI_IT_ENGINES: "camunda-8" })).toThrow(
      "PULSE_CLI_IT_ENGINES contains unknown engine(s) camunda-8; expected a comma separated " +
        "subset of operaton, cibseven, camunda8",
    )
  })
})

describe("the cluster a run starts", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it("is the stack's newest image without security, else the image and security named", () => {
    const newest = SETTINGS.images.camunda.at(-1) ?? ""
    vi.stubEnv("PULSE_ENGINE_IMAGE", " ")
    vi.stubEnv("PULSE_C8_SECURITY", "")
    expect(c8Leg()).toEqual({ image: newest, version: newest.split(":")[1], security: "none" })
    vi.stubEnv("PULSE_ENGINE_IMAGE", SETTINGS.images.camunda[0])
    vi.stubEnv("PULSE_C8_SECURITY", "oidc")
    expect(c8Leg()).toMatchObject({ image: SETTINGS.images.camunda[0], security: "oidc" })
  })

  it("fails on an image or a security the stack does not start", () => {
    vi.stubEnv("PULSE_ENGINE_IMAGE", "camunda/camunda:8.8.0")
    expect(() => c8Leg()).toThrow(
      `PULSE_ENGINE_IMAGE must be one of ${SETTINGS.images.camunda.join(", ")}, not camunda/camunda:8.8.0`,
    )
    vi.stubEnv("PULSE_ENGINE_IMAGE", "")
    vi.stubEnv("PULSE_C8_SECURITY", "saml")
    expect(() => c8Leg()).toThrow("PULSE_C8_SECURITY must be one of none, basic, oidc, not saml")
  })
})

describe("CI's Camunda 8 legs", () => {
  const workflow = readFileSync(WORKFLOW, "utf8")
  const job = jobOf(workflow, "cli")

  it("build the CLI's bundle in the job cli, then run the suite in two steps, each setting what it reads", () => {
    const steps = stepsOf(job)
    expect(job).toContain("\n    if: inputs.cli != 'false'\n")
    expect(steps.find((step) => step.startsWith("id: build"))).toContain(
      "--filter=@miragon/pulse-cli...",
    )
    const runs = steps.filter((step) => step.includes(CLI_RUN))
    expect(runs.map(stepFields)).toEqual([stepOf("cli"), stepOf("cliLogin")])
    expect(stepsOf(workflow).filter((step) => step.includes(CLI_RUN))).toHaveLength(2)
    const read = [...readFileSync(CLUSTER_SOURCE, "utf8").matchAll(/choiceOf\("(\w+)"/g)]
    expect(read.map(([, variable]) => variable).sort()).toEqual([
      "PULSE_C8_SECURITY",
      "PULSE_ENGINE_IMAGE",
    ])
  })

  it("sign in without security and with Basic on a pull request and with OIDC nightly", () => {
    const { pullRequest, nightly } = legsOf(job)
    expect(pullRequest).toEqual([["none", "basic"]])
    expect(nightly).toEqual([["", "oidc"]])
    const securities = [...pullRequest, ...nightly].flat().filter((security) => security !== "")
    expect(securities.sort()).toEqual(Object.keys(SETTINGS.security).sort())
  })
})
