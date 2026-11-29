// @ts-check
/**
 * Pulse for VS Code's e2e jobs, a part of the GitHub-config gate (check-github-config.mjs, run as
 * `pnpm lint:github`), so that an e2e fails its job whenever it fails:
 *
 * - every job that runs an e2e of the extension (test:e2e on Camunda 7, test:e2e:c8 on Camunda 8)
 *   lifts AppArmor's restriction of user namespaces in a step before it, keeps VS Code's sandbox
 *   on, runs the e2e in one step that nothing masks, sets no continue-on-error of its own (which
 *   would hand the jobs that need it a success, the check "Engines" among them) and uploads its
 *   screenshots when it fails (checkVscodeE2eJobs);
 * - the e2e on Camunda 7 runs in one job of ci.yml, in the vscode-camunda7 scope of
 *   scripts/ci-scopes.mjs and for a pull request from a fork too, which it can since it reads no
 *   secret; it starts each image of the Engines legs (ci.yml's job engines) with engine:up on
 *   Docker, engine.mjs's default image among them, and the check "Engines" reads it
 *   (checkCamunda7E2e).
 */
import { isDeepStrictEqual } from "node:util"

const CI_WORKFLOW = ".github/workflows/ci.yml"
/** engine:up's script: the engine it starts when PULSE_ENGINE_IMAGE names none. */
export const ENGINE_SCRIPT = "apps/vscode/scripts/engine.mjs"
/** The e2e on Camunda 7 runs in its scope alone, so for a pull request from a fork too. */
export const CAMUNDA7_E2E_CONDITION = "needs.changes.outputs.vscode-camunda7 == 'true'"
/** The e2e's engine: engine:up started with the image of the leg. */
export const CAMUNDA7_E2E_ENGINE = {
  run: "pnpm --fail-if-no-match --filter pulse-cockpit run engine:up",
  env: { PULSE_ENGINE_IMAGE: "${{ matrix.image }}" },
}
/** The step that runs an e2e suite of the extension, as its job runs it. */
export const e2eRun = (/** @type {string} */ script) =>
  `xvfb-run -a pnpm --fail-if-no-match --filter pulse-cockpit run ${script}`

/** A step that runs one of the extension's e2e suites (test:e2e, test:e2e:c8), in any form. */
const RUNS_AN_E2E = /--filter pulse-cockpit run (test:e2e(?::c8)?)(?![\w:])/
/** What the step that lifts AppArmor's restriction of user namespaces writes to. */
const USER_NAMESPACES = "apparmor_restrict_unprivileged_userns"
/** Where the e2e writes a screenshot of every step it reached. */
const SCREENSHOTS = "apps/vscode/test-results/e2e/"
const SANDBOX_OFF = /PULSE_VSCODE_NO_SANDBOX|--no-sandbox/
const DEFAULT_IMAGE = /PULSE_ENGINE_IMAGE \?\? "([^"]+)"/

const asList = (/** @type {any} */ value) =>
  value === undefined || value === null ? [] : [value].flat()
/** @returns {[string, any][]} */
const jobsOf = (/** @type {any} */ doc) => Object.entries(doc?.jobs ?? {})
/** @returns {any[]} */
const stepsOf = (/** @type {any} */ job) => (Array.isArray(job?.steps) ? job.steps : [])
const runOf = (/** @type {any} */ step) => (typeof step?.run === "string" ? step.run : "")
const conditionOf = (/** @type {any} */ job) =>
  String(job?.if ?? "")
    .trim()
    .replace(/^\$\{\{([\s\S]*)\}\}$/, "$1")
    .replace(/\s+/g, " ")
    .trim()
const isMasked = (/** @type {any} */ step) =>
  step?.if !== undefined || step?.["continue-on-error"] !== undefined
/** The e2e suites a step runs. */
const suitesOf = (/** @type {any} */ step) =>
  [...runOf(step).matchAll(new RegExp(RUNS_AN_E2E, "g"))].map(([, script]) => String(script))
/** The e2e suites a job runs. */
export const jobSuites = (/** @type {any} */ job) => [...new Set(stepsOf(job).flatMap(suitesOf))]

/**
 * Each step of `script` runs exactly its one command, nothing masking it.
 * @param {string} at
 * @param {any[]} steps
 * @param {string} script
 */
function checkE2eStep(at, steps, script) {
  return steps
    .filter((step) => suitesOf(step).includes(script))
    .filter((step) => runOf(step).trim() !== e2eRun(script) || isMasked(step))
    .map(
      (step) =>
        `${at}, step ${JSON.stringify(step.name ?? runOf(step))}: the e2e runs in one step that ` +
        `fails its job, exactly run: ${e2eRun(script)}, with no if and no continue-on-error`,
    )
}

/**
 * The step that lifts AppArmor's restriction of user namespaces runs, unmasked, before the e2e.
 * @param {string} at
 * @param {any[]} steps
 * @param {string} script
 */
function checkUserNamespaces(at, steps, script) {
  const lift = steps.findIndex((step) => runOf(step).includes(USER_NAMESPACES))
  const e2e = steps.findIndex((step) => suitesOf(step).includes(script))
  const why =
    "VS Code's sandbox needs user namespaces, which Ubuntu 24.04 grants only the programs " +
    "AppArmor names, and a downloaded VS Code is none"
  if (lift === -1) {
    return [`${at} never lifts AppArmor's ${USER_NAMESPACES} before the e2e: ${why}`]
  }
  if (lift > e2e)
    return [`${at} lifts ${USER_NAMESPACES} only after the e2e, move it before: ${why}`]
  return isMasked(steps[lift]) ? [`${at} lifts ${USER_NAMESPACES} under a condition: ${why}`] : []
}

/**
 * The job keeps VS Code's sandbox on and uploads the screenshots of a failed e2e.
 * @param {string} at
 * @param {any} job
 */
function checkSandboxAndScreenshots(at, job) {
  const errors = []
  if (SANDBOX_OFF.test(JSON.stringify(job))) {
    errors.push(`${at} turns VS Code's sandbox off: lift ${USER_NAMESPACES} instead`)
  }
  const uploads = stepsOf(job).some(
    (step) =>
      String(step.uses ?? "").startsWith("actions/upload-artifact@") &&
      /\bfailure\(\)/.test(String(step.if ?? "")) &&
      step.with?.path === SCREENSHOTS,
  )
  if (!uploads) {
    errors.push(
      `${at} uploads no screenshots of a failed e2e: actions/upload-artifact of ` +
        `${SCREENSHOTS} under if: failure()`,
    )
  }
  return errors
}

/**
 * The job fails when its e2e fails: a continue-on-error of the job, `true` or an expression, hands
 * the jobs that need it a success (for engines-camunda8.yml's, through ci.yml's call), so the
 * check "Engines" would pass a failed e2e.
 * @param {string} at
 * @param {any} job
 */
function checkJobResult(at, job) {
  if (job?.["continue-on-error"] === undefined) return []
  return [
    `${at} sets continue-on-error, so a failed e2e reaches the jobs that need it, the check ` +
      `"Engines" among them, as success: drop it, so a failed e2e fails its job`,
  ]
}

/**
 * Every job of `workflows` that runs an e2e of the extension: its step, its result, the user
 * namespaces, the sandbox and the screenshots.
 * @param {Map<string, any>} workflows
 */
export function checkVscodeE2eJobs(workflows) {
  return [...workflows].flatMap(([file, doc]) =>
    jobsOf(doc).flatMap(([id, job]) =>
      jobSuites(job).flatMap((script) => {
        const at = `${file}: job ${id}`
        return [
          ...checkE2eStep(at, stepsOf(job), script),
          ...checkJobResult(at, job),
          ...checkUserNamespaces(at, stepsOf(job), script),
          ...checkSandboxAndScreenshots(at, job),
        ]
      }),
    ),
  )
}

/**
 * The job runs in its scope, so for a pull request from a fork too, and reads no secret.
 * @param {string} at
 * @param {any} job
 */
function checkCamunda7E2eScope(at, job) {
  const errors = []
  if (conditionOf(job) !== CAMUNDA7_E2E_CONDITION) {
    errors.push(
      `${at} runs in the vscode-camunda7 scope, a pull request from a fork included, under ` +
        `exactly if: ${CAMUNDA7_E2E_CONDITION}`,
    )
  }
  if (JSON.stringify(job).includes("secrets.")) {
    errors.push(`${at} reads a secret, which a pull request from a fork never gets: it needs none`)
  }
  return errors
}

/**
 * The job reads only, keeps no token, has a timeout and starts its engine on Docker.
 * @param {string} at
 * @param {any} job
 */
function checkCamunda7E2eRunner(at, job) {
  const errors = []
  if (job?.permissions !== undefined) errors.push(`${at} names permissions: it reads only`)
  if (typeof job?.["timeout-minutes"] !== "number") errors.push(`${at} has no timeout-minutes`)
  const checkouts = stepsOf(job).filter((step) =>
    String(step.uses ?? "").startsWith("actions/checkout@"),
  )
  if (checkouts.some((step) => step.with?.["persist-credentials"] !== false)) {
    errors.push(`${at} checks out with the token kept: set persist-credentials: false`)
  }
  if (job?.env?.PULSE_CONTAINER_TOOL !== "docker") {
    errors.push(
      `${at} lets engine.mjs take Podman, which the runner has beside Docker: ` +
        `env PULSE_CONTAINER_TOOL: docker`,
    )
  }
  return errors
}

/**
 * The job starts its engine in one step before the e2e, from the image of the leg.
 * @param {string} at
 * @param {any} job
 */
function checkCamunda7E2eEngine(at, job) {
  const steps = stepsOf(job)
  const engines = steps.filter((step) => runOf(step).includes("run engine:up"))
  const [engine] = engines
  const started =
    engines.length === 1 &&
    runOf(engine).trim() === CAMUNDA7_E2E_ENGINE.run &&
    isDeepStrictEqual(engine.env, CAMUNDA7_E2E_ENGINE.env) &&
    !isMasked(engine) &&
    steps.indexOf(engine) < steps.findIndex((step) => suitesOf(step).includes("test:e2e"))
  if (started) return []
  return [
    `${at} starts its engine in one step before the e2e, with no if and no continue-on-error: ` +
      JSON.stringify(CAMUNDA7_E2E_ENGINE),
  ]
}

/** A job's legs: its matrix's flavor and image pairs, sorted. */
const legsOf = (/** @type {any} */ job) =>
  asList(job?.strategy?.matrix?.include)
    .map(({ flavor, image }) => ({ flavor, image }))
    .sort((a, b) => String(a.flavor).localeCompare(String(b.flavor)))
const named = (/** @type {{ flavor: string, image: string }[]} */ legs) =>
  legs.map(({ flavor, image }) => `${flavor} ${image}`).join(", ") || "none"

/**
 * The job's legs are the Engines legs, and engine.mjs's default image is one of them.
 * @param {string} at
 * @param {any} job
 * @param {any} ci
 * @param {string | undefined} engineScript
 */
function checkCamunda7E2eImages(at, job, ci, engineScript) {
  const errors = []
  const legs = legsOf(job)
  const expected = legsOf(ci?.jobs?.engines)
  if (expected.length === 0 || !isDeepStrictEqual(legs, expected)) {
    errors.push(
      `${at} runs on ${named(legs)}, the Engines legs (job engines) on ${named(expected)}: ` +
        `each matrix.include names the flavor and the image of a leg, bump them together`,
    )
  }
  const fallback = DEFAULT_IMAGE.exec(engineScript ?? "")?.[1]
  if (!legs.some(({ image }) => image === fallback)) {
    errors.push(
      `${ENGINE_SCRIPT} starts ${fallback ?? "no image"} when PULSE_ENGINE_IMAGE names none, ` +
        `which no leg of ${at} runs: bump them together`,
    )
  }
  return errors
}

/**
 * Pulse for VS Code's e2e on Camunda 7 in ci.yml (`ci`): one job, in its scope with forks, on the
 * Engines legs from engine:up, engine.mjs's default among them, read by the "Engines" check.
 * @param {any} ci
 * @param {string | undefined} engineScript
 */
export function checkCamunda7E2e(ci, engineScript) {
  const jobs = jobsOf(ci).filter(([, job]) => jobSuites(job).includes("test:e2e"))
  if (jobs.length !== 1) {
    return [
      `${CI_WORKFLOW}: exactly one job runs Pulse for VS Code's e2e on Camunda 7 ` +
        `(${e2eRun("test:e2e")}), found ${jobs.length}`,
    ]
  }
  const [[id, job]] = jobs
  const at = `${CI_WORKFLOW}: job ${id}`
  const read = jobsOf(ci).some(
    ([, other]) => other?.name === "Engines" && asList(other.needs).includes(id),
  )
  return [
    ...checkCamunda7E2eScope(at, job),
    ...checkCamunda7E2eRunner(at, job),
    ...checkCamunda7E2eEngine(at, job),
    ...checkCamunda7E2eImages(at, job, ci, engineScript),
    ...(read
      ? []
      : [
          `${CI_WORKFLOW}: the "Engines" check does not need job ${id}, so the one requirable ` +
            `engine result passes without the e2e on Camunda 7`,
        ]),
  ]
}

/**
 * Pulse for VS Code's e2e jobs (pure; `workflows` holds every workflow, ci.yml among them, and
 * `engineScript` is ENGINE_SCRIPT read).
 * @param {Map<string, any>} workflows
 * @param {string | undefined} engineScript
 */
export function checkVscodeE2e(workflows, engineScript) {
  return [
    ...checkVscodeE2eJobs(workflows),
    ...checkCamunda7E2e(workflows.get(CI_WORKFLOW), engineScript),
  ]
}
