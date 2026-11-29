// @ts-check
/**
 * The requirable check "Engines" (ci.yml's job engines-result), a part of the GitHub-config gate
 * (check-github-config.mjs, run as `pnpm lint:github`). The branch main requires it in place of
 * every engine leg, so it fails whenever a leg it reads failed:
 *
 * - it runs unless the run is cancelled, under exactly ENGINES_CONDITION: without it a failed
 *   leg skips the check (the implicit success()), and a skipped required check passes;
 * - it needs every job that feeds it in ci.yml: the engine matrices, each named "Engines (…)",
 *   and every job that runs an e2e of Pulse for VS Code;
 * - it runs one step, ENGINES_STEP, which fails on any need whose result is neither success nor
 *   skipped (check-github-config.engines.test.mjs runs it on each result), on GitHub's bash, with
 *   nothing that changes how that step runs or what its result says: the job keeps to
 *   ENGINES_JOB_KEYS, and ci.yml's default shell, if it names one, is bash.
 */
import { isDeepStrictEqual } from "node:util"
import { jobSuites } from "./check-github-config-vscode-e2e.mjs"

const CI_WORKFLOW = ".github/workflows/ci.yml"
/** The name of the check main requires for the engine legs. */
const ENGINES_CHECK = "Engines"
/** The check runs whatever its needs gave, unless the run is cancelled. */
export const ENGINES_CONDITION = "${{ !cancelled() }}"
/** The needs whose result is neither success nor skipped, one `<job>: <result>` per line. */
const FAILED_NEEDS =
  'to_entries[] | select(.value.result != "success" and .value.result != "skipped") | ' +
  '"\\(.key): \\(.value.result)"'
/** The check's one step: it names each failed need and fails. */
export const ENGINES_STEP = {
  name: "Every leg passed",
  env: { NEEDS: "${{ toJSON(needs) }}" },
  run: [
    `failed="$(jq -r '${FAILED_NEEDS}' <<<"$NEEDS")"`,
    'if [ -n "$failed" ]; then',
    '  while IFS= read -r line; do echo "::error::${line}: see the legs of that matrix, ' +
      'Engines (<flavor>), Engines (Camunda 8) or VS Code e2e (<flavor>)"; done <<<"$failed"',
    "  exit 1",
    "fi",
  ].join("\n"),
}
/** What the check's job names: no continue-on-error, defaults, container, env or matrix. */
export const ENGINES_JOB_KEYS = ["if", "name", "needs", "runs-on", "steps", "timeout-minutes"]
/** An engine matrix's check: "Engines (<flavor>)", "Engines (Camunda 8)". */
const ENGINE_LEG = /^Engines \(/

const asList = (/** @type {any} */ value) =>
  value === undefined || value === null ? [] : [value].flat()
/** @returns {[string, any][]} */
const jobsOf = (/** @type {any} */ doc) => Object.entries(doc?.jobs ?? {})

/**
 * The jobs of ci.yml whose result the check reads: the engine matrices and the e2e jobs.
 * @param {any} ci
 */
export const feedersOf = (ci) =>
  jobsOf(ci)
    .filter(([, job]) => ENGINE_LEG.test(String(job?.name ?? "")) || jobSuites(job).length > 0)
    .map(([id]) => id)

/**
 * The check runs under exactly ENGINES_CONDITION and needs every job that feeds it.
 * @param {string} at
 * @param {any} job
 * @param {string[]} feeders
 */
function checkConditionAndNeeds(at, job, feeders) {
  const condition =
    job?.if === ENGINES_CONDITION
      ? []
      : [
          `${at} runs under exactly if: ${ENGINES_CONDITION}: without it a failed leg skips the ` +
            `check, and a skipped required check passes`,
        ]
  const needs = asList(job?.needs)
  return [
    ...condition,
    ...feeders
      .filter((feeder) => !needs.includes(feeder))
      .map((feeder) => `${at} does not need job ${feeder}, so a failed leg of it passes the check`),
  ]
}

/**
 * The check's job keeps to ENGINES_JOB_KEYS, and ci.yml's default shell, if it names one, is bash.
 * @param {string} at
 * @param {any} job
 * @param {any} ci
 */
function checkJobKeys(at, job, ci) {
  const errors = Object.keys(job ?? {})
    .filter((key) => !ENGINES_JOB_KEYS.includes(key))
    .map(
      (key) =>
        `${at} names ${key}: the check keeps to ${ENGINES_JOB_KEYS.join(", ")}, so nothing ` +
        `changes how its step runs or what its result says`,
    )
  const shell = ci?.defaults?.run?.shell
  if (shell !== undefined && shell !== "bash") {
    errors.push(`${CI_WORKFLOW}: defaults.run.shell is ${shell}: the check's step runs on bash`)
  }
  return errors
}

/**
 * The check runs ENGINES_STEP alone.
 * @param {string} at
 * @param {any} job
 */
function checkStep(at, job) {
  const steps = Array.isArray(job?.steps) ? job.steps : []
  const [step] = steps
  const same =
    steps.length === 1 &&
    typeof step?.run === "string" &&
    isDeepStrictEqual({ ...step, run: step.run.trimEnd() }, ENGINES_STEP)
  if (same) return []
  return [
    `${at} runs exactly one step, ENGINES_STEP of scripts/check-github-config-engines.mjs, ` +
      `which fails on any need whose result is neither success nor skipped: change them ` +
      `together, its test runs the step on each result`,
  ]
}

/**
 * The requirable check "Engines" of ci.yml (pure; `ci` is ci.yml parsed): one job, under exactly
 * ENGINES_CONDITION, needing every engine matrix and e2e job, running ENGINES_STEP alone.
 * @param {any} ci
 */
export function checkEnginesResult(ci) {
  const checks = jobsOf(ci).filter(([, job]) => job?.name === ENGINES_CHECK)
  if (checks.length !== 1) {
    return [
      `${CI_WORKFLOW}: exactly one job is the requirable check "${ENGINES_CHECK}", ` +
        `found ${checks.length}`,
    ]
  }
  const [[id, job]] = checks
  const at = `${CI_WORKFLOW}: job ${id} (the check "${ENGINES_CHECK}")`
  return [
    ...checkConditionAndNeeds(at, job, feedersOf(ci)),
    ...checkJobKeys(at, job, ci),
    ...checkStep(at, job),
  ]
}
