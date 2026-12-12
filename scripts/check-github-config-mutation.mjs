// @ts-check
/**
 * The nightly mutation run's stop, a part of the GitHub-config gate (check-github-config.mjs, run
 * as `pnpm lint:github`). No pull request runs mutation-nightly.yml. Stryker writes a leg's
 * incremental file only when it ends: a leg the job's timeout cancels skips the step that saves
 * it, so the next night starts cold again and runs past the timeout again (c7-core's leg on
 * 2026-12-08 and 2026-12-11, cancelled by the job's 30 min with 7,123 of 7,190 and 7,202 of 7,323
 * mutants tested). The gate pins what lets such a leg resume instead:
 *
 * - its Stryker step runs Stryker in exactly one line, `STRYKER_LINE`: GNU timeout sends SIGINT
 *   to Stryker alone at the step's `STRYKER_MINUTES` (`--foreground`) and waits for it, since the
 *   package's bin execs node (`pnpm exec` would answer the SIGINT with SIGTERM to Stryker and exit
 *   at once, so the step would end and the save start before Stryker wrote its file); Stryker
 *   then writes the mutants it tested into its incremental file, restores the sources it mutated
 *   in place and exits; the step fails, the run is not cancelled;
 * - `STRYKER_MINUTES` is a whole number of minutes at least `STOP_MARGIN_MINUTES` under the job's
 *   `timeout-minutes`, room for the install and build before it and the save after it;
 * - a later step saves the incremental file unless the run was cancelled.
 *
 * check-github-config.mutation.test.mjs plants each violation, the Stryker step of 0.41.0 among
 * them, and runs the step's script over a stand-in Stryker.
 */

export const MUTATION_WORKFLOW = ".github/workflows/mutation-nightly.yml"
/** The job of one leg per mutated package. */
export const MUTATION_JOB = "mutation"
/** The step that runs Stryker, by its name. */
export const STRYKER_STEP = "Stryker"
/** The one line of the step that runs Stryker. */
export const STRYKER_LINE =
  'timeout --foreground --signal=INT --kill-after=1m "${STRYKER_MINUTES}m" node_modules/.bin/stryker run "${args[@]}" || status=$?'
/** The minutes the job keeps past Stryker's stop. */
export const STOP_MARGIN_MINUTES = 10
/** The file Stryker resumes from, as every stryker.config.json names it. */
const INCREMENTAL_FILE = "reports/stryker-incremental.json"
const RUNS_UNLESS_CANCELLED = /^\$\{\{\s*!\s*cancelled\(\)\s*\}\}$/

/** @returns {any[]} */
const stepsOf = (/** @type {any} */ job) => (Array.isArray(job?.steps) ? job.steps : [])
/** @param {any} step */
const savesIncrementalFile = (step) =>
  String(step?.uses ?? "").split("@")[0] === "actions/cache/save" &&
  String(step?.with?.path ?? "").endsWith(`/${INCREMENTAL_FILE}`)

/** @param {string} at @param {any} step */
function checkStopLine(at, step) {
  const lines = String(step?.run ?? "")
    .split("\n")
    .map((line) => line.trim())
  const running = lines.filter((line) => /\bstryker\b/.test(line))
  if (running.length === 1 && running[0] === STRYKER_LINE) return []
  return [
    `${at}: step ${STRYKER_STEP} runs Stryker in ${running.length} line(s); it runs it in one, ` +
      `exactly \`${STRYKER_LINE}\`, so Stryker alone gets SIGINT at STRYKER_MINUTES and saves ` +
      "the mutants it tested before the job's timeout cancels the leg",
  ]
}

/** @param {string} at @param {any} job @param {any} step */
function checkMinutes(at, job, step) {
  const minutes = Number(step?.env?.STRYKER_MINUTES)
  const timeout = job?.["timeout-minutes"]
  if (!Number.isInteger(minutes) || minutes <= 0) {
    return [`${at}: step ${STRYKER_STEP} needs STRYKER_MINUTES, a whole number of minutes in env`]
  }
  if (typeof timeout === "number" && timeout - minutes >= STOP_MARGIN_MINUTES) return []
  return [
    `${at}: timeout-minutes ${String(timeout)} leaves Stryker's ${String(minutes)} min less ` +
      `than ${String(STOP_MARGIN_MINUTES)} min for the build before it and the save after it`,
  ]
}

/** @param {string} at @param {any[]} steps @param {number} strykerAt */
function checkSave(at, steps, strykerAt) {
  const saveAt = steps.findIndex(savesIncrementalFile)
  const save = steps[saveAt]
  if (saveAt > strykerAt && RUNS_UNLESS_CANCELLED.test(String(save?.if ?? "").trim())) return []
  return [
    `${at}: a step after ${STRYKER_STEP} saves ${INCREMENTAL_FILE} with actions/cache/save, ` +
      "if: ${{ !cancelled() }}, so a leg that ran past its time or below its threshold keeps " +
      "what it tested",
  ]
}

/**
 * The ways the mutation legs' Stryker stop is gone or too late.
 * @param {Map<string, any>} workflows the parsed workflows by repository path
 * @returns {string[]}
 */
export function checkMutationNightly(workflows) {
  const at = `${MUTATION_WORKFLOW} job ${MUTATION_JOB}`
  const job = workflows.get(MUTATION_WORKFLOW)?.jobs?.[MUTATION_JOB]
  if (job === undefined) return [`${at}: no such job, whose Stryker stop lint:github reads`]
  const steps = stepsOf(job)
  const strykerAt = steps.findIndex((step) => step?.name === STRYKER_STEP)
  if (strykerAt < 0) return [`${at}: no step named ${STRYKER_STEP}`]
  const stryker = steps[strykerAt]
  return [
    ...checkStopLine(at, stryker),
    ...checkMinutes(at, job, stryker),
    ...checkSave(at, steps, strykerAt),
  ]
}
