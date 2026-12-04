// @ts-check
/**
 * The repository's scripts tests in ci.yml (scripts/*.test.mjs on node:test), a part of the
 * GitHub-config gate (check-github-config.mjs, run as `pnpm lint:github`). Node 22 prints a throw
 * in a describe callback, while a suite is built, as not ok and still exits 0, so a guard that
 * reads a file there passes with the file gone; Node 24 fails the run
 * (check-github-config.scripts-tests.test.mjs runs one). So every step of ci.yml that runs
 * node:test, by `node --test` or by a root script that does, runs on Node 24 or later: the last
 * actions/setup-node of its job before it names that version, and the step asks that this setup
 * succeeded, so a skipped setup never leaves it on the Node 22 of the job's first one. That setup
 * reads no scope and does not continue on an error, so it never skips the step with the job green.
 * The rest of each job keeps the repository's line (.nvmrc). The TypeScript job runs `pnpm test`
 * in its parts, the workspace's tests on Node 22 and the scripts tests on 24, so it runs each part
 * of the root `test` chain, one the chain gains too.
 */

const CI_WORKFLOW = ".github/workflows/ci.yml"

/** The Node the scripts tests run on at least, where a describe callback that throws fails. */
export const SCRIPTS_TESTS_NODE = 24

/** The job that runs the root `test` chain. */
const TEST_JOB = "typescript"

const NODE_TEST = /^node\b.*\s--test\b/
const PNPM_SCRIPT = /^pnpm (?:run )?([\w:-]+)(?:\s|$)/

/** @returns {any[]} */
const stepsOf = (/** @type {any} */ job) => (Array.isArray(job?.steps) ? job.steps : [])

/**
 * The commands of a step's script or of a package script: its lines, cut at `&&`, `||` and `;`.
 * @param {unknown} text
 */
const commandsOf = (text) =>
  String(text ?? "")
    .split(/\n|&&|\|\||;/)
    .map((command) => command.trim().replace(/\s+/g, " "))
    .filter(Boolean)

/**
 * Whether `command` runs node:test, itself or through one of `scripts`.
 * @param {string} command
 * @param {ReadonlySet<string>} scripts
 */
const runsNodeTest = (command, scripts) =>
  NODE_TEST.test(command) || scripts.has(PNPM_SCRIPT.exec(command)?.[1] ?? "")

/**
 * The root scripts that run node:test: by `node --test`, or by `pnpm <script>` of one that does.
 * @param {Record<string, string>} scripts the root package.json's scripts
 * @returns {Set<string>}
 */
export function nodeTestScripts(scripts) {
  /** @type {Set<string>} */
  const found = new Set()
  let size = -1
  while (found.size !== size) {
    size = found.size
    for (const [name, script] of Object.entries(scripts)) {
      if (commandsOf(script).some((command) => runsNodeTest(command, found))) found.add(name)
    }
  }
  return found
}

/** @param {any} step */
const isSetupNode = (step) =>
  typeof step?.uses === "string" && step.uses.split("@")[0] === "actions/setup-node"

/**
 * Each step of ci.yml that runs node:test, with its job and the last actions/setup-node before it.
 * @param {any} ci
 * @param {ReadonlySet<string>} scripts the root scripts that run node:test (nodeTestScripts)
 * @returns {{ job: string, step: any, setup: any }[]}
 */
export function nodeTestSteps(ci, scripts) {
  return Object.entries(ci?.jobs ?? {}).flatMap(([job, body]) => {
    /** @type {any} */
    let setup
    return stepsOf(body).flatMap((step) => {
      if (isSetupNode(step)) setup = step
      const runs = commandsOf(step?.run).some((command) => runsNodeTest(command, scripts))
      return runs ? [{ job, step, setup }] : []
    })
  })
}

/** The major of a `node-version` (`24`, `24.x`, `24.15.0`), NaN for an alias such as `lts/*`. */
const majorOf = (/** @type {unknown} */ version) =>
  Number(/^(\d+)(?:\.|$)/.exec(String(version ?? ""))?.[1] ?? Number.NaN)

/**
 * Whether a step's `condition` runs it only when the step `id` succeeded.
 * @param {string} condition
 * @param {unknown} id
 */
const asksSuccess = (condition, id) =>
  typeof id === "string" && condition.replace(/\s+/g, "").includes(`steps.${id}.outcome=='success'`)

/**
 * Whether a step reads a scope or continues on an error, so it can be skipped, or fail, with its
 * job green.
 * @param {any} step
 */
const mayBeSkipped = (step) =>
  String(step?.if ?? "").includes("needs.changes.outputs") ||
  step?.["continue-on-error"] !== undefined

/** Where a step is, for a finding. @param {string} job @param {any} step */
const whereOf = (job, step) =>
  `${CI_WORKFLOW}: job ${job}, step "${step.name ?? step.id ?? commandsOf(step.run)[0]}"`

/**
 * What keeps a step that runs node:test off Node 24, or skips it with its job green.
 * @param {{ job: string, step: any, setup: any }} found
 * @returns {string[]}
 */
function nodeFindings({ job, step, setup }) {
  const at = whereOf(job, step)
  const version = setup?.with?.["node-version"]
  if (!(majorOf(version) >= SCRIPTS_TESTS_NODE)) {
    return [
      `${at} runs node:test on Node ${version ?? "of the runner"}, where a describe callback ` +
        `that throws passes the run: put an actions/setup-node with node-version ` +
        `${SCRIPTS_TESTS_NODE} before it`,
    ]
  }
  if (!asksSuccess(String(step.if ?? ""), setup.id)) {
    return [
      `${at} runs node:test whether or not its Node ${SCRIPTS_TESTS_NODE} setup ran, on the ` +
        `job's first Node when it did not: give that actions/setup-node an id and add ` +
        `steps.<id>.outcome == 'success' to the step's if`,
    ]
  }
  if (mayBeSkipped(setup)) {
    return [
      `${at} runs node:test after a Node ${SCRIPTS_TESTS_NODE} setup that reads a scope or ` +
        `continues on an error, which skips the step and leaves the job green: drop the scope ` +
        `and continue-on-error from that actions/setup-node`,
    ]
  }
  return []
}

/**
 * The parts of the root `test` chain the TypeScript job runs no step of: `pnpm test` runs them
 * all, a part `pnpm <script>` runs as itself, another (the turbo run) behind `pnpm` or `pnpm exec`.
 * @param {any} ci
 * @param {Record<string, string>} scripts the root package.json's scripts
 * @returns {string[]}
 */
function chainFindings(ci, scripts) {
  const runs = new Set(stepsOf(ci?.jobs?.[TEST_JOB]).flatMap((step) => commandsOf(step?.run)))
  if (runs.has("pnpm test")) return []
  return commandsOf(scripts.test)
    .filter((part) => ![part, `pnpm ${part}`, `pnpm exec ${part}`].some((run) => runs.has(run)))
    .map(
      (part) =>
        `${CI_WORKFLOW}: job ${TEST_JOB} runs "${part}" of the root test chain in no step: it ` +
        `runs pnpm test in its parts, the scripts tests on Node ${SCRIPTS_TESTS_NODE}, so give ` +
        `the part a step`,
    )
}

/**
 * Every step of ci.yml that runs node:test off Node 24, and every part of the root `test` chain
 * the TypeScript job does not run.
 * @param {any} ci
 * @param {Record<string, string>} scripts the root package.json's scripts
 * @returns {string[]}
 */
export function checkScriptsTests(ci, scripts) {
  return [
    ...nodeTestSteps(ci, nodeTestScripts(scripts)).flatMap(nodeFindings),
    ...chainFindings(ci, scripts),
  ]
}
