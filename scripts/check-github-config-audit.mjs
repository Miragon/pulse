// @ts-check
/**
 * The nightly dependency audit, a part of the GitHub-config gate (check-github-config.mjs, run as
 * `pnpm lint:github`). No pull request runs audit-nightly.yml, so this gate is what holds it to
 * the owner's decision of 2026-12-10 and keeps its token narrow:
 *
 * - it runs on its schedule and by dispatch, never on a pull request, a push or a call, so it
 *   blocks no pull request; one run at a time (a concurrency group that cancels none), so two runs
 *   never open two issues;
 * - no permission at the top level, each job its own as a map, and a timeout;
 * - exactly one line of the workflow runs pnpm's audit, in a step pinned whole (`AUDIT_SCRIPT`,
 *   line by line, with no env, shell or working directory of its own), so pnpm gets exactly
 *   `audit --audit-level high --json`: the owner's level once (high and critical fail) and the
 *   report the issue is written from, nothing else, so no `--prod`, `--production`, `--dev`,
 *   `--only`, `--no-optional` (dev dependencies count: the artifacts bundle some, the toolchain
 *   builds them all), no second level and no `--ignore…` (an accepted advisory goes into pnpm's
 *   auditConfig, reviewed). Pinned, not parsed: bash hands pnpm the words after a redirect too
 *   (`> file --prod`), runs a second command of the line and every line of the step in one shell
 *   (a `pnpm config set`, a write to `.npmrc`), and no reading of the words catches all of that;
 * - no pnpm setting comes through an env key of the workflow, a job or a step (`npm_config_*`,
 *   `pnpm_config_*`), and neither `.npmrc` nor `pnpm-workspace.yaml` sets one by a plain key that
 *   narrows what the audit reads (`NARROWING_SETTINGS`);
 * - its job holds `contents: read` alone, runs no script step before the audit's (where a
 *   `pnpm config set` would narrow it), hands on the step's outcome and has a step that fails
 *   unless that outcome is clean, so a finding fails the run and so does a night without one; no
 *   job or step sets `continue-on-error`, which would end such a run green;
 * - the one write grant is `issues: write`, in a job that runs no package manager and uses no
 *   action but checkout, setup-node without a cache and download-artifact, so no dependency's
 *   code runs next to it, and that runs on the audit's outcome, not its result, since the audit
 *   job fails on the very finding the issue has to say; its issue step writes for the main
 *   branch alone (`AUDIT_ISSUE_WRITES`), so a dispatch on another branch is a dry run;
 * - checkouts keep no token, no run script holds an expression (passed through env instead), and
 *   no step reads a secret but the job's own GITHUB_TOKEN.
 *
 * It holds the workflow against a careless edit, not a deliberate one: it reads the workflow's own
 * keys and the plain keys of the two config files, so an inherited `defaults.run.shell`, a
 * container's env, `BASH_ENV` or `XDG_CONFIG_HOME` at a committed file, a local or `docker://`
 * action before the audit, a quoted or merged config key, or a condition that is never true gets
 * past it; review holds those. check-github-config.audit.test.mjs plants each violation it refuses
 * and runs the workflow's own steps.
 */
import { isDeepStrictEqual } from "node:util"
import { parse } from "yaml"

export const AUDIT_WORKFLOW = ".github/workflows/audit-nightly.yml"
/** The events it runs on, each of them. */
export const AUDIT_TRIGGERS = ["schedule", "workflow_dispatch"]
/**
 * The audit step's lines, exactly: the owner's level once, the report the issue reads, the status
 * the report half tells a finding from a registry error by, and nothing else.
 */
export const AUDIT_SCRIPT = [
  "mkdir -p reports/audit",
  "status=0",
  "pnpm audit --audit-level high --json > reports/audit/audit.json || status=$?",
  'node scripts/audit-nightly.mjs report reports/audit/audit.json "$status"',
]
/** What the audit step holds: no env, shell or working directory of its own. */
const AUDIT_STEP_KEYS = ["id", "name", "run"]
/** pnpm's settings that drop dependencies from what the audit reads, in a file or a flag. */
export const NARROWING_SETTINGS = ["production", "dev", "only", "optional"]
/** The issue step's setting: only the main branch's runs write the issue. */
export const ISSUE_WRITES = "${{ github.ref == 'refs/heads/main' }}"
/** The actions the job that holds issues: write may use: none installs a dependency. */
export const WRITE_JOB_ACTIONS = [
  "actions/checkout",
  "actions/setup-node",
  "actions/download-artifact",
]
/** The one write grant, and the job that holds it, whole. */
const ISSUE_JOB_PERMISSIONS = { contents: "read", issues: "write" }
/** A package manager, any verb: the issue job runs none. */
const PACKAGE_MANAGER = /\b(?:pnpm|pnpx|npm|npx|yarn|yarnpkg|corepack|bun|bunx)\b(?![-.]\w)/
/** A secret other than the job's own GITHUB_TOKEN. */
const SECRET = /\bsecrets\.(?!GITHUB_TOKEN\b)[\w-]+/
/** A line that runs pnpm's audit, in any form (`pnpm --dir x audit` too). */
const AUDIT_MENTION = /\bpnpm\b.*\baudit\b/
/** A pnpm setting through the environment, as a key or in a run script. */
const PNPM_ENV = /\b(?:npm|pnpm)_config_\w+/i
/** The step that keeps the issue. */
const ISSUE_RUN = /\bscripts\/audit-nightly\.mjs issue\b/

/** @returns {[string, any][]} */
const jobsOf = (/** @type {any} */ doc) => Object.entries(doc?.jobs ?? {})
/** @returns {any[]} */
const stepsOf = (/** @type {any} */ job) => (Array.isArray(job?.steps) ? job.steps : [])
const runOf = (/** @type {any} */ step) => (typeof step?.run === "string" ? step.run : "")
/** @param {any} step @param {string} action */
const usesAction = (step, action) => String(step?.uses ?? "").split("@")[0] === action
/** An expression or condition as one line of single spaces. @param {unknown} value */
const squeeze = (value) => String(value ?? "").replace(/\s+/g, " ")
const asList = (/** @type {unknown} */ value) =>
  value === undefined || value === null ? [] : [value].flat()
const isMap = (/** @type {unknown} */ value) =>
  value !== null && typeof value === "object" && !Array.isArray(value)
const grantsWrite = (/** @type {any} */ job) =>
  Object.values(isMap(job?.permissions) ? job.permissions : {}).includes("write")
/** Whether a job or a step goes on past its own failure. @param {any} part */
const keepsGoing = (part) => (part?.["continue-on-error"] ?? false) !== false

/** @param {any} doc */
function checkTriggers(doc) {
  const events = Object.keys(isMap(doc?.on) ? doc.on : {}).sort()
  if (isDeepStrictEqual(events, [...AUDIT_TRIGGERS].sort())) return []
  return [
    `${AUDIT_WORKFLOW}: runs on ${events.join(", ") || "nothing"}; it runs on ` +
      `${AUDIT_TRIGGERS.join(" and ")} exactly, so it blocks no pull request and a night can be ` +
      `run again by hand`,
  ]
}

/** @param {any} doc */
function checkConcurrency(doc) {
  const concurrency = isMap(doc?.concurrency) ? doc.concurrency : {}
  const { group } = concurrency
  if (typeof group === "string" && group !== "" && !concurrency["cancel-in-progress"]) return []
  return [
    `${AUDIT_WORKFLOW}: needs a concurrency group that cancels no run in progress, so two runs ` +
      `never open two issues`,
  ]
}

/** @param {any} doc */
const checkTopPermissions = (doc) =>
  isDeepStrictEqual(doc?.permissions, {})
    ? []
    : [`${AUDIT_WORKFLOW}: top-level permissions must be {}: each job names its own`]

/** @param {string} id @param {any} job */
function checkJob(id, job) {
  const at = `${AUDIT_WORKFLOW}: job ${id}`
  const errors = []
  if (!isMap(job?.permissions)) {
    errors.push(`${at} must name its permissions as a map (a string such as write-all grants all)`)
  }
  if (typeof job?.["timeout-minutes"] !== "number") errors.push(`${at} needs timeout-minutes`)
  if (grantsWrite(job) && !isDeepStrictEqual(job.permissions, ISSUE_JOB_PERMISSIONS)) {
    errors.push(
      `${at} holds ${JSON.stringify(job.permissions)}: the one write is the issue's, ` +
        `exactly ${JSON.stringify(ISSUE_JOB_PERMISSIONS)}`,
    )
  }
  if (SECRET.test(JSON.stringify(job ?? {}))) {
    errors.push(`${at} reads a secret: the audit needs none but the job's own GITHUB_TOKEN`)
  }
  for (const step of stepsOf(job)) errors.push(...checkStep(at, job, step))
  return errors
}

/** @param {string} at @param {any} job @param {any} step */
function checkStep(at, job, step) {
  const errors = []
  if (runOf(step).includes("${{")) {
    errors.push(`${at}: a run script holds a \${{ }} expression (template injection); use env`)
  }
  if (usesAction(step, "actions/checkout") && step.with?.["persist-credentials"] !== false) {
    errors.push(`${at}: actions/checkout must set persist-credentials: false`)
  }
  return grantsWrite(job) ? [...errors, ...checkWriteStep(at, step)] : errors
}

/** Whether a setup-node step would restore a cache. @param {any} step */
const restoresCache = (step) =>
  step?.with?.["package-manager-cache"] !== false || step?.with?.cache !== undefined

/**
 * An action beside the write: one of WRITE_JOB_ACTIONS, its setup-node without a cache.
 * @param {string} at
 * @param {any} step
 */
function checkWriteAction(at, step) {
  const action = String(step?.uses ?? "").split("@")[0] ?? ""
  if (action === "") return []
  if (!WRITE_JOB_ACTIONS.includes(action)) {
    return [
      `${at} holds issues: write and uses ${action}: beside the write only ` +
        `${WRITE_JOB_ACTIONS.join(", ")} run`,
    ]
  }
  if (action !== "actions/setup-node" || !restoresCache(step)) return []
  return [
    `${at} holds issues: write and restores a cache: its actions/setup-node sets ` +
      `package-manager-cache: false and no cache`,
  ]
}

/** A step of the job that holds issues: write. @param {string} at @param {any} step */
function checkWriteStep(at, step) {
  const tool = PACKAGE_MANAGER.exec(runOf(step))?.[0]
  return [
    ...(tool === undefined
      ? []
      : [`${at} holds issues: write and runs "${tool}": the audit job runs it`]),
    ...checkWriteAction(at, step),
  ]
}

/** The lines that run pnpm's audit, each as its step and job. @param {any} doc */
const auditLines = (doc) =>
  jobsOf(doc).flatMap(([id, job]) =>
    stepsOf(job).flatMap((step) =>
      runOf(step)
        .split("\n")
        .filter((line) => AUDIT_MENTION.test(line))
        .map(() => ({ id, job, step })),
    ),
  )

/**
 * The audit's step, whole: AUDIT_SCRIPT line by line, and id, name and run alone. Reports the first
 * line that differs.
 * @param {string} at
 * @param {any} step
 */
function checkAuditStep(at, step) {
  const lines = runOf(step).trimEnd().split("\n")
  const length = Math.max(lines.length, AUDIT_SCRIPT.length)
  const index = Array.from({ length }, (_, i) => i).find((i) => lines[i] !== AUDIT_SCRIPT[i])
  const quote = (/** @type {string | undefined} */ line) =>
    line === undefined ? "none" : `"${line}"`
  const keys = Object.keys(step).filter((key) => !AUDIT_STEP_KEYS.includes(key))
  return [
    ...(index === undefined
      ? []
      : [
          `${at}: the audit step's line ${index + 1} is ${quote(lines[index])}, not ` +
            `${quote(AUDIT_SCRIPT[index])}: the step runs AUDIT_SCRIPT exactly, since bash hands ` +
            `pnpm the words after a redirect too and runs every line in one shell`,
        ]),
    ...(keys.length === 0
      ? []
      : [
          `${at}: the audit step sets ${keys.join(", ")}: it holds ${AUDIT_STEP_KEYS.join(", ")} ` +
            `alone, so nothing of its own changes what pnpm reads`,
        ]),
  ]
}

/**
 * Whether a step of `job` exits 1 unless `outcome` is clean.
 * @param {any} job
 * @param {string} outcome
 */
const failsUnlessClean = (job, outcome) =>
  stepsOf(job).some(
    (step) => squeeze(step?.if).includes(`${outcome} != 'clean'`) && /\bexit 1\b/.test(runOf(step)),
  )

/**
 * The audit's job: contents: read alone, no script before the audit's (a `pnpm config set` there
 * would narrow it), its step's outcome as the job's, and a step that fails the run unless that
 * outcome is clean, so a finding fails it and so does a night that ends without a report the
 * script could read.
 * @param {string} at
 * @param {any} job
 * @param {any} step
 */
function checkAuditJob(at, job, step) {
  const errors = []
  if (!isDeepStrictEqual(job.permissions, { contents: "read" })) {
    errors.push(`${at} runs pnpm audit and must hold exactly { contents: read }`)
  }
  const before = stepsOf(job).slice(0, stepsOf(job).indexOf(step))
  if (before.some((earlier) => runOf(earlier) !== "")) {
    errors.push(`${at} runs a script before its audit: only actions run before it`)
  }
  const outcome = `steps.${step.id}.outputs.outcome`
  if (typeof step.id !== "string" || !squeeze(job.outputs?.outcome).includes(outcome)) {
    errors.push(`${at} must hand on its audit step's outcome (outputs.outcome: \${{ ${outcome} }})`)
  }
  if (!failsUnlessClean(job, outcome)) {
    errors.push(
      `${at} must fail unless the outcome is clean (a step with if: ${outcome} != 'clean' that ` +
        `exits 1): a high or critical advisory fails the run`,
    )
  }
  return errors
}

/**
 * The job that writes the issue runs on the audit's outcome, not its result: the audit job fails
 * on a finding, so a job that waits for its success would never write the issue.
 * @param {any} doc
 * @param {string} auditJob
 */
const checkIssueJobs = (doc, auditJob) =>
  jobsOf(doc)
    .filter(([, job]) => grantsWrite(job))
    .filter(
      ([, job]) =>
        !asList(job?.needs).includes(auditJob) ||
        !squeeze(job?.if).includes("!cancelled()") ||
        !squeeze(job?.if).includes(`needs.${auditJob}.outputs.outcome`),
    )
    .map(
      ([id]) =>
        `${AUDIT_WORKFLOW}: job ${id} writes the issue, so it needs ${auditJob} and runs on its ` +
        `outcome (if: \${{ !cancelled() && needs.${auditJob}.outputs.outcome != '' }}): the ` +
        `audit job fails on a finding`,
    )

/** @param {any} doc */
function checkAudit(doc) {
  const found = auditLines(doc)
  if (found.length !== 1) {
    return [`${AUDIT_WORKFLOW}: exactly one line runs pnpm audit, found ${found.length}`]
  }
  const [{ id, job, step }] = found
  const at = `${AUDIT_WORKFLOW}: job ${id}`
  return [...checkAuditStep(at, step), ...checkAuditJob(at, job, step), ...checkIssueJobs(doc, id)]
}

/**
 * A pnpm setting through the environment: an env key at any level, or a run script that names
 * one (written to GITHUB_ENV, say). The command line does not show it.
 * @param {any} doc
 */
function checkPnpmEnv(doc) {
  const steps = jobsOf(doc).flatMap(([, job]) => stepsOf(job))
  const maps = [doc?.env, ...jobsOf(doc).map(([, job]) => job?.env), ...steps.map((s) => s?.env)]
  const names = [
    ...maps
      .flatMap((map) => Object.keys(isMap(map) ? map : {}))
      .filter((key) => PNPM_ENV.test(key)),
    ...steps.flatMap((step) => PNPM_ENV.exec(runOf(step))?.[0] ?? []),
  ]
  return [...new Set(names)].map(
    (name) =>
      `${AUDIT_WORKFLOW}: sets ${name}, a pnpm setting through the environment that the ` +
      `audit's command does not show: the audit runs on the repository's settings alone`,
  )
}

/**
 * The keys of `.npmrc` (`key=value` lines) and the top level of `pnpm-workspace.yaml`.
 * @param {(rel: string) => string | undefined} textOf
 * @returns {[string, string[]][]}
 */
function settingsOf(textOf) {
  const npmrc = (textOf(".npmrc") ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "" && !/^[#;]/.test(line))
    .map((line) => (line.split("=")[0] ?? "").trim())
  const workspace = parse(textOf("pnpm-workspace.yaml") ?? "")
  return [
    [".npmrc", npmrc],
    ["pnpm-workspace.yaml", Object.keys(isMap(workspace) ? workspace : {})],
  ]
}

/**
 * A setting of the repository's that drops dependencies from what the audit reads.
 * @param {(rel: string) => string | undefined} textOf
 */
const checkRepoSettings = (textOf) =>
  settingsOf(textOf).flatMap(([file, keys]) =>
    keys
      .filter((key) => NARROWING_SETTINGS.includes(key))
      .map(
        (key) =>
          `${file} sets ${key}, which drops dependencies from what the nightly pnpm audit reads: ` +
          `it reads every one (owner decision 2026-12-10)`,
      ),
  )

/**
 * No job or step goes on past a failure: a finding fails the run, and so does an issue the run
 * could not write.
 * @param {any} doc
 */
const checkKeepsGoing = (doc) =>
  jobsOf(doc)
    .filter(([, job]) => [job, ...stepsOf(job)].some(keepsGoing))
    .map(
      ([id]) =>
        `${AUDIT_WORKFLOW}: job ${id} or a step of it sets continue-on-error: a failure fails ` +
        `the run, so a finding never ends green`,
    )

/**
 * The step that keeps the issue writes for the main branch alone; a dispatch on another branch
 * only reads.
 * @param {any} doc
 */
function checkIssueWrites(doc) {
  const steps = jobsOf(doc)
    .flatMap(([, job]) => stepsOf(job))
    .filter((step) => ISSUE_RUN.test(runOf(step)))
  if (steps.length === 1 && squeeze(steps[0].env?.AUDIT_ISSUE_WRITES) === ISSUE_WRITES) return []
  return [
    `${AUDIT_WORKFLOW}: exactly one step runs audit-nightly.mjs issue, with AUDIT_ISSUE_WRITES: ` +
      `${ISSUE_WRITES}, so a dispatch on another branch writes no issue`,
  ]
}

/**
 * Every violation of the nightly audit's shape (pure; `workflows` maps each file to its parsed
 * doc, `textOf` a repository file to its text or undefined).
 * @param {Map<string, any>} workflows
 * @param {(rel: string) => string | undefined} textOf
 * @returns {string[]}
 */
export function checkAuditNightly(workflows, textOf) {
  const doc = workflows.get(AUDIT_WORKFLOW)
  if (doc === undefined) {
    return [`${AUDIT_WORKFLOW} is missing: the nightly pnpm audit (owner decision 2026-12-10)`]
  }
  const errors = [
    ...checkTriggers(doc),
    ...checkConcurrency(doc),
    ...checkTopPermissions(doc),
    ...checkAudit(doc),
    ...checkPnpmEnv(doc),
    ...checkRepoSettings(textOf),
    ...checkIssueWrites(doc),
    ...checkKeepsGoing(doc),
  ]
  for (const [id, job] of jobsOf(doc)) errors.push(...checkJob(id, job))
  return errors
}
