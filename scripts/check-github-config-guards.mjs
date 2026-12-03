// @ts-check
/**
 * The repository's guards over Markdown, a part of the GitHub-config gate
 * (check-github-config.mjs, run as `pnpm lint:github`). A pull request that changes only Markdown
 * outside the TypeScript scope (a root file such as CLAUDE.md, a template's, most package READMEs,
 * the pages under docs/ only the brand scope reads; the rules of scripts/ci-scopes.mjs) skips the
 * TypeScript job, the one that runs `pnpm test`. A guard that reads that Markdown, or that a file
 * of it exists, and runs only there would let such a change merge green and turn the next pull
 * request red, so ci.yml runs each of ALWAYS_ON_GUARDS in a step on every pull request: a job that
 * runs unless the run is cancelled, a step that reads no scope and does not continue on an error,
 * its `node --test` line naming the guard. No guard reads in a describe callback: there Node 22,
 * which the step runs on, prints a throw as not ok and exits 0 (check-github-config.guards.test.mjs
 * holds the guards to it).
 */

const CI_WORKFLOW = ".github/workflows/ci.yml"

/** The guards over the tracked Markdown, each a node:test file a repo-wide step runs. */
export const ALWAYS_ON_GUARDS = [
  "scripts/docs-refs.test.mjs",
  "scripts/old-names.test.mjs",
  "scripts/camunda8-scope.test.mjs",
  "scripts/verification-claims.test.mjs",
  "scripts/markdown-tables.test.mjs",
  // The pages under docs/ against the sidebar of the site's config.
  "scripts/docs-sidebar.test.mjs",
  // engine-core's README, whose table lists what stands ahead of the admission rule.
  "scripts/engine-core-admission.test.mjs",
  // Each names Markdown among the files a scope leaves off and fails when one of them is gone.
  "scripts/ci-scopes.camunda8.test.mjs",
  "scripts/ci-scopes.vscode-camunda7.test.mjs",
  "scripts/ci-scopes.vscode-camunda8.test.mjs",
  // The test of this list, which asks that each Markdown file its table of readers names exists.
  "scripts/check-github-config.guards.test.mjs",
]

/** A job's `if` that runs it unless the run is cancelled. */
const UNLESS_CANCELLED = /^\$\{\{\s*!\s*cancelled\(\)\s*\}\}$/
/** A line of a step's script that runs node's test runner over the files it names. */
const NODE_TEST = /^\s*node --test (.+)$/

/** @returns {any[]} */
const stepsOf = (/** @type {any} */ job) => (Array.isArray(job?.steps) ? job.steps : [])

/**
 * Whether `step` of `job` runs on every pull request and fails the run when it fails.
 * @param {any} job
 * @param {any} step
 */
const runsAlways = (job, step) =>
  UNLESS_CANCELLED.test(String(job?.if ?? "")) &&
  !String(step?.if ?? "").includes("needs.changes.outputs") &&
  step?.["continue-on-error"] === undefined

/**
 * The test files ci.yml runs on every pull request: those a `node --test` line names in a step
 * that runs always.
 * @param {any} ci
 * @returns {Set<string>}
 */
export function alwaysOnTests(ci) {
  const files = Object.values(ci?.jobs ?? {}).flatMap((job) =>
    stepsOf(job)
      .filter((step) => runsAlways(job, step))
      .flatMap((step) => String(step?.run ?? "").split("\n"))
      .flatMap((line) => NODE_TEST.exec(line)?.[1]?.trim().split(/\s+/) ?? []),
  )
  return new Set(files)
}

/**
 * Every guard of `guards` no step of ci.yml runs on every pull request.
 * @param {any} ci
 * @param {{ guards?: readonly string[] }} [options]
 * @returns {string[]}
 */
export function checkAlwaysOnGuards(ci, { guards = ALWAYS_ON_GUARDS } = {}) {
  const run = alwaysOnTests(ci)
  return guards
    .filter((guard) => !run.has(guard))
    .map(
      (guard) =>
        `${CI_WORKFLOW}: no step runs ${guard} on every pull request (node --test in the ` +
        `always-on step "Repo-wide guards"): a change of Markdown outside the TypeScript ` +
        `scope skips that job, so the guard would let it merge and fail the next pull request`,
    )
}
