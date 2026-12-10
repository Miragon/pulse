// @ts-check
/**
 * The CLI's standalone executables, a part of the GitHub-config gate (check-github-config.mjs,
 * run as `pnpm lint:github`): no CLI binary matrix (publish-cli.yml's binaries, ci.yml's
 * cli-binaries) builds on an Intel Mac. Node.js supports single executable applications on macOS
 * arm64 only (nodejs/node#60250 skips their tests on x64 macOS); the Intel Mac executable of
 * 0.38.0, built on Node.js 24.24.0, stopped in dyld before it answered, and the owner decided on
 * 2026-12-09 that Intel Macs get no executable: they take the npm package or the image. It reads
 * a label in any case, as GitHub does, and fails where it cannot read the runners: a job of the
 * list that is gone, a job without `runs-on`, an expression in its matrix, or one in its
 * `runs-on` other than a value of that matrix (check-github-config.cli-binaries.test.mjs).
 */

/** The jobs that build the CLI's executables, by workflow. */
export const CLI_BINARY_JOBS = [
  { file: ".github/workflows/publish-cli.yml", job: "binaries" },
  { file: ".github/workflows/ci.yml", job: "cli-binaries" },
]

/** A runner label of GitHub's macOS images, its version and its size or kind, in lower case. */
const MACOS_LABEL = /^macos-(latest|\d+(?:\.\d+)?)(?:-(\w+))?$/

/** The one expression `runs-on` may hold: a value of the job's matrix, which the check reads. */
const MATRIX_VALUE = /^\$\{\{\s*matrix\.[\w-]+\s*\}\}$/

/**
 * Whether a runner label names an Intel Mac: an `-intel` image (macos-15-intel, macos-26-intel),
 * a `-large` one (Intel; `-xlarge` is arm64), or macOS 13 and older without a size. GitHub
 * matches labels in any case, so `macOS-15-intel` is one too.
 * @param {string} label
 */
export function isIntelMacRunner(label) {
  const [, version = "", kind] = MACOS_LABEL.exec(label.toLowerCase()) ?? []
  if (version === "") return false
  if (kind !== undefined) return kind === "intel" || kind === "large"
  return version !== "latest" && Number.parseFloat(version) <= 13
}

/**
 * Every string of a job's `runs-on` and matrix, where a runner label stands.
 * @param {unknown} value
 * @returns {string[]}
 */
const stringsOf = (value) => {
  if (typeof value === "string") return [value]
  if (Array.isArray(value)) return value.flatMap(stringsOf)
  return value && typeof value === "object" ? Object.values(value).flatMap(stringsOf) : []
}

/** @param {string} value */
const isExpression = (value) => value.includes("${{")

/**
 * What in a job hides its runners from the check: no `runs-on`, an expression in it other than
 * a matrix value, an expression in the matrix.
 * @param {any} job
 */
const unreadOf = (job) => {
  const runsOn = stringsOf(job["runs-on"])
  return [
    ...(runsOn.length === 0 ? ["no runs-on"] : []),
    ...runsOn.filter((value) => isExpression(value) && !MATRIX_VALUE.test(value)),
    ...stringsOf(job.strategy?.matrix).filter(isExpression),
  ]
}

/**
 * The CLI binary jobs that are gone, hide their runners or name an Intel Mac runner.
 * @param {Map<string, any>} workflows the parsed workflows by repository path
 * @returns {string[]}
 */
export function checkCliBinaryRunners(workflows) {
  return CLI_BINARY_JOBS.flatMap(({ file, job: id }) => {
    const job = workflows.get(file)?.jobs?.[id]
    if (job === undefined) return [`${file}: no job ${id}, the CLI binary matrix lint:github reads`]
    const unread = [...new Set(unreadOf(job))].map(
      (what) =>
        `${file} job ${id}: ${what}, so lint:github cannot read the runner it builds on, nor ` +
        "keep out an Intel Mac, where Node.js supports no single executable. Name each runner " +
        "as a label, in runs-on or in the matrix (runs-on may read it as ${{ matrix.<key> }}).",
    )
    const labels = stringsOf([job["runs-on"], job.strategy?.matrix])
    const intel = [...new Set(labels.filter(isIntelMacRunner))].map(
      (label) =>
        `${file} job ${id}: ${label} is an Intel Mac runner. Node.js supports single executable ` +
        "applications on macOS arm64 only, and the owner decided on 2026-12-09 that Intel Macs " +
        "get no standalone executable of the CLI: they take the npm package @miragon/pulse-cli " +
        "or the image ghcr.io/miragon/pulse-cli.",
    )
    return [...unread, ...intel]
  })
}
