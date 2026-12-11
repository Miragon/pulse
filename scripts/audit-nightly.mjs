#!/usr/bin/env node
// @ts-check
/**
 * The two halves of the nightly dependency audit (.github/workflows/audit-nightly.yml, owner
 * decision 2026-12-10), with Node's built-ins alone, so neither job installs anything:
 *
 * - `report <audit.json> <exit status>` reads what `pnpm audit --audit-level high --json` wrote
 *   over pnpm-lock.yaml, writes its high and critical advisories beside it (findings.json), into
 *   the job summary and as annotations, and sets the job's `outcome`: `found` or `clean`. It fails
 *   on anything else (a registry error, a report that is no JSON, an exit status the report does
 *   not explain), which sets no outcome, so the issue stays as it was;
 * - `issue <findings.json>` keeps the one issue of those advisories through the GitHub CLI: it
 *   opens it on a finding where none is open, updates the one that is and comments when an
 *   advisory joined, and closes it with a comment once a night finds none. It finds the issue by
 *   its label and its marker anywhere in the body, so a note a person adds above the marker keeps
 *   it the run's, through the REST list of open issues, which holds an issue the moment it was
 *   opened (gh's `issue list --label` searches, and the search index can lag behind a run); a
 *   second open issue it closes as a duplicate of the oldest. It writes only where the job says
 *   so (`AUDIT_ISSUE_WRITES=true`, the main branch's runs): a dispatch on another branch reads
 *   the issue and logs what it would send.
 *
 * Every text from the advisory database reaches the issue escaped for a table cell and the log
 * escaped for a workflow command (scripts/audit-nightly.test.mjs).
 */
import { execFileSync } from "node:child_process"
import { appendFileSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

/** The label the run finds its issue by. */
export const AUDIT_LABEL = "dependency-audit"
const LABEL_COLOR = "B60205"
const LABEL_DESCRIPTION = "A high or critical advisory in pnpm-lock.yaml (nightly pnpm audit)"
/** The marker the issue's body starts with, followed by the advisories it lists. */
export const MARKER = "<!-- audit-nightly"
/** The severities that fail the run, worst first (the owner's level: high and critical). */
export const SEVERITIES = ["critical", "high"]
/** The paths shown per advisory; the rest are counted. */
const MAX_PATHS = 5
/** Below GitHub's 65,536 characters of an issue body. */
const MAX_BODY = 60_000

/**
 * @typedef {object} Finding
 * @property {string} id the GHSA id, else the registry's id
 * @property {string} severity
 * @property {string} module
 * @property {string[]} versions the resolved versions it affects
 * @property {string} title
 * @property {string} url
 * @property {string} patched the versions that fix it (`<0.0.0`: none)
 * @property {string[]} paths
 */

const unique = (/** @type {string[]} */ values) => [...new Set(values)].sort()

/** @param {any} advisory @returns {Finding} */
function toFinding(advisory) {
  const found = Array.isArray(advisory.findings) ? advisory.findings : []
  return {
    id: String(advisory.github_advisory_id ?? advisory.id),
    severity: String(advisory.severity),
    module: String(advisory.module_name),
    versions: unique(found.map((/** @type {any} */ entry) => String(entry.version))),
    title: String(advisory.title ?? ""),
    url: String(advisory.url ?? ""),
    patched: String(advisory.patched_versions ?? ""),
    paths: unique(found.flatMap((/** @type {any} */ entry) => entry.paths ?? []).map(String)),
  }
}

/** Worst first, then by package and id, so a night's order is stable. */
const byRank = (/** @type {Finding} */ a, /** @type {Finding} */ b) =>
  SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) ||
  a.module.localeCompare(b.module) ||
  a.id.localeCompare(b.id)

/** @param {string} text @param {number} status */
function parseReport(text, status) {
  try {
    return JSON.parse(text)
  } catch {
    throw new Error(`pnpm audit wrote no JSON report (exit status ${status})`)
  }
}

/** @param {unknown} value @returns {boolean} (no type guard: a report stays `any`) */
const isObject = (value) => value !== null && typeof value === "object"

/** What the registry's error says. @param {any} error */
const errorText = (error) =>
  [error?.code, error?.message].filter(Boolean).join(" ") || "no reason given"

/**
 * The advisories of a report, keyed by the registry's id; a report that is no JSON, says the
 * registry's error or holds no advisories throws.
 * @param {string} text
 * @param {number} status
 * @returns {Record<string, any>}
 */
function advisoriesOf(text, status) {
  const report = parseReport(text, status)
  if (!isObject(report)) throw new Error("pnpm audit's report is no object")
  if (Object.hasOwn(report, "error")) {
    throw new Error(`pnpm audit failed: ${errorText(report.error)}`)
  }
  if (!isObject(report.advisories)) throw new Error("pnpm audit's report holds no advisories")
  return report.advisories
}

/**
 * The high and critical advisories of a report of `pnpm audit --json` and the command's exit
 * status. A registry error, a report without advisories, or a status the advisories do not
 * explain (pnpm exits 1 on a finding at its audit level, 0 without one) throws: such a night
 * knows nothing about the lockfile.
 * @param {string} text
 * @param {number} status
 * @returns {Finding[]}
 */
export function readFindings(text, status) {
  const findings = Object.values(advisoriesOf(text, status))
    .filter((advisory) => SEVERITIES.includes(advisory?.severity))
    .map(toFinding)
    .sort(byRank)
  if (findings.length > 0 !== (status !== 0)) {
    throw new Error(
      `pnpm audit exited with ${status}, but its report holds ${findings.length} high or ` +
        `critical advisories`,
    )
  }
  return findings
}

/** A table cell: one line, its pipes escaped, no HTML. @param {string} text */
export const cell = (text) =>
  text
    .replace(/\s+/g, " ")
    .replace(/[\\|]/g, (char) => `\\${char}`)
    .replace(/</g, "&lt;")
    .trim()

/** A link's target: no space or parenthesis ends it early. @param {string} url */
const linkTarget = (url) => encodeURI(url).replace(/\(/g, "%28").replace(/\)/g, "%29")

/** The versions that fix it, or that none does yet. @param {string} patched */
const fixedIn = (patched) => (patched === "" || patched === "<0.0.0" ? "no fix yet" : patched)

/** A path as pnpm reports it (`apps__web>happy-dom>ws`), with its importer's directory. */
const pathText = (/** @type {string} */ value) =>
  value
    .split(">")
    .map((part, index) => (index === 0 ? part.replaceAll("__", "/") : part))
    .join(" > ")

/** @param {string[]} paths */
function pathsCell(paths) {
  const shown = paths.slice(0, MAX_PATHS).map((value) => `\`${cell(pathText(value))}\``)
  const more = paths.length - MAX_PATHS
  return [...shown, ...(more > 0 ? [`and ${more} more`] : [])].join("<br>")
}

/** @param {Finding} finding */
const row = (finding) =>
  `| ${finding.severity} | ${cell(`${finding.module} ${finding.versions.join(", ")}`)} | ` +
  `[${cell(finding.id)}](${linkTarget(finding.url)}) ${cell(finding.title)} | ` +
  `${cell(fixedIn(finding.patched))} | ${pathsCell(finding.paths)} |`

/**
 * pnpm reports the paths the registry names, for its quick audit one per advisory, so the column
 * says that more may lead to it, and the note where every one is listed.
 */
const PATHS_NOTE =
  "pnpm audit names some of the paths to an advisory, often one of several: " +
  "`pnpm why -r <package>` lists every dependent."

/** @param {Finding[]} findings */
export function table(findings) {
  return [
    "| Severity | Package | Advisory | Fixed in | Paths (maybe not all) |",
    "| --- | --- | --- | --- | --- |",
    ...findings.map(row),
    "",
    PATHS_NOTE,
  ].join("\n")
}

/** @param {number} count */
const advisories = (count) => `${count} high or critical ${count === 1 ? "advisory" : "advisories"}`

/** @param {Finding[]} findings */
export const issueTitle = (findings) => `pnpm audit: ${advisories(findings.length)} in the lockfile`

/**
 * The issue's body: the marker with every advisory's id, what the run found and the table, cut
 * to the rows that fit an issue.
 * @param {Finding[]} findings
 * @param {{ runUrl: string, date: string }} run
 */
export function issueBody(findings, { runUrl, date }) {
  for (let shown = findings.length; ; shown -= 1) {
    const cut = findings.length - shown
    const body = [
      `${MARKER}: ${findings.map((finding) => finding.id).join(" ")} -->`,
      `The nightly \`pnpm audit --audit-level high\` found ${advisories(findings.length)} in ` +
        `\`pnpm-lock.yaml\` on ${date} ([run](${runUrl})). The run rewrites this text each ` +
        `night, so a note goes into a comment, and closes the issue once a night finds none.`,
      "",
      table(findings.slice(0, shown)),
      ...(cut > 0 ? ["", `${advisories(cut)} more: the run's summary lists every one.`] : []),
      "",
      "A fix raises the dependent past the advisory, or adds an override with its reason to " +
        "`pnpm-workspace.yaml`.",
      "",
    ].join("\n")
    if (body.length <= MAX_BODY || shown === 0) return body
  }
}

/** The advisory ids an issue's body lists in its marker. @param {string} body */
export const listedIds = (body) =>
  (new RegExp(`${MARKER}:([^>]*)-->`).exec(body)?.[1] ?? "").split(/\s+/).filter(Boolean)

/** @typedef {(args: string[], input?: string) => string} Gh the GitHub CLI: its stdout */
/**
 * @typedef {object} IssueContext
 * @property {Gh} read the GitHub CLI for the one read, the open issues under the label
 * @property {Gh} write the GitHub CLI for every write (a dry run's logs it and sends nothing)
 * @property {string} runUrl
 * @property {string} date
 */
/** @typedef {{ number: number, body: string }} OpenIssue */

/** The REST list of the open issues under the label, consistent where gh's search may lag. */
const OPEN_ISSUES = `repos/{owner}/{repo}/issues?labels=${AUDIT_LABEL}&state=open&per_page=100`
/** One line of JSON per issue, pull requests (which the list holds too) left out. */
const ISSUE_LINES = ".[] | select(.pull_request == null) | {number, body}"

/**
 * The open issues the run keeps, oldest first: under its label, with its marker anywhere in the
 * body.
 * @param {Gh} read
 * @returns {OpenIssue[]}
 */
function openIssues(read) {
  return read(["api", "--paginate", "--jq", ISSUE_LINES, OPEN_ISSUES])
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line))
    .map((/** @type {any} */ issue) => ({
      number: Number(issue.number),
      body: String(issue.body ?? ""),
    }))
    .filter((issue) => issue.body.includes(MARKER))
    .sort((a, b) => a.number - b.number)
}

/** @param {IssueContext} context @param {Finding[]} findings */
function openNew({ write, runUrl, date }, findings) {
  // --force: the label stays once its first issue closed, and this keeps it as the run made it.
  write([
    ...["label", "create", AUDIT_LABEL, "--force"],
    ...["--color", LABEL_COLOR, "--description", LABEL_DESCRIPTION],
  ])
  const created = write(
    [
      ...["issue", "create", "--title", issueTitle(findings)],
      ...["--label", AUDIT_LABEL, "--body-file", "-"],
    ],
    issueBody(findings, { runUrl, date }),
  )
  return `Opened ${created.trim()}.`
}

/** @param {IssueContext} context @param {OpenIssue} issue @param {Finding[]} findings */
function update({ write, runUrl, date }, issue, findings) {
  const number = String(issue.number)
  const before = listedIds(issue.body)
  write(
    ["issue", "edit", number, "--title", issueTitle(findings), "--body-file", "-"],
    issueBody(findings, { runUrl, date }),
  )
  const joined = findings.filter((finding) => !before.includes(finding.id))
  if (joined.length === 0) return `Updated #${number}.`
  const names = joined.map((finding) => `${finding.id} (${finding.severity}, ${finding.module})`)
  write(
    ["issue", "comment", number, "--body-file", "-"],
    `New since the last update: ${cell(names.join(", "))} ([run](${runUrl})).\n`,
  )
  return `Updated #${number}, ${advisories(joined.length)} new.`
}

/**
 * Closes `issues`, each with `comment`; says which.
 * @param {Gh} write
 * @param {OpenIssue[]} issues
 * @param {{ reason: string, comment: string }} close
 */
function closeEach(write, issues, { reason, comment }) {
  for (const { number } of issues) {
    write(["issue", "close", String(number), "--reason", reason, "--comment", comment])
  }
  return issues.map(({ number }) => `#${number}`).join(", ")
}

/**
 * Keeps the one issue of `findings`: opens, updates or closes it, and closes a second open one
 * as a duplicate of the oldest. Returns what it did.
 * @param {Finding[]} findings
 * @param {IssueContext} context
 */
export function syncIssue(findings, context) {
  const issues = openIssues(context.read)
  if (findings.length === 0) {
    if (issues.length === 0) return "No high or critical advisory, and no audit issue is open."
    const comment =
      `The nightly audit found no high or critical advisory on ${context.date} ` +
      `([run](${context.runUrl})).`
    return `Closed ${closeEach(context.write, issues, { reason: "completed", comment })}.`
  }
  const [kept, ...duplicates] = issues
  if (kept === undefined) return openNew(context, findings)
  const done = update(context, kept, findings)
  if (duplicates.length === 0) return done
  const comment = `A duplicate of #${kept.number}, which the nightly audit keeps.`
  const closed = closeEach(context.write, duplicates, { reason: "not planned", comment })
  return `${done} Closed ${closed} as a duplicate.`
}

/** A workflow command's message: its `%`, CR and LF escaped, so no text starts a command. */
export const commandText = (/** @type {string} */ text) =>
  text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A")

/** @param {Finding} finding */
const annotation = (finding) =>
  `::error title=${finding.severity} advisory in pnpm-lock.yaml::` +
  commandText(
    `${finding.module} ${finding.versions.join(", ")}: ${finding.id} ${finding.title}, fixed in ` +
      fixedIn(finding.patched),
  )

/** @param {Finding[]} findings */
export const summary = (findings) =>
  findings.length === 0
    ? "## pnpm audit\n\nNo high or critical advisory in `pnpm-lock.yaml`.\n"
    : `## pnpm audit\n\n${advisories(findings.length)} in \`pnpm-lock.yaml\`:\n\n${table(findings)}\n`

/** `report`: findings.json beside the report, the summary, the annotations and the outcome. */
function report(/** @type {string} */ file, /** @type {string} */ status, env = process.env) {
  const findings = readFindings(readFileSync(file, "utf8"), Number(status))
  writeFileSync(
    path.join(path.dirname(file), "findings.json"),
    `${JSON.stringify(findings, null, 2)}\n`,
  )
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary(findings))
  for (const finding of findings) console.log(annotation(finding))
  const outcome = findings.length > 0 ? "found" : "clean"
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `outcome=${outcome}\n`)
  console.log(`pnpm audit: ${advisories(findings.length)} (${outcome})`)
}

/** @type {Gh} */
const send = (args, input) =>
  execFileSync("gh", args, { input, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"] })

/** A dry run's write: logs the call and sends nothing. @type {Gh} */
const logOnly = (args) => {
  console.log(`Dry run, not sent: gh ${args.join(" ")}`)
  return "a new issue"
}

/**
 * `issue`: the GitHub CLI on the findings the report step wrote, writing only with
 * `AUDIT_ISSUE_WRITES=true` (the main branch's runs), else a dry run.
 */
function issue(/** @type {string} */ file, env = process.env) {
  const findings = JSON.parse(readFileSync(file, "utf8"))
  if (!Array.isArray(findings)) throw new Error(`${file} holds no list of findings`)
  const writes = env.AUDIT_ISSUE_WRITES === "true"
  if (!writes) console.log("A dry run: this run writes no issue (AUDIT_ISSUE_WRITES is not true).")
  const date = new Date().toISOString().slice(0, 10)
  const context = { read: send, write: writes ? send : logOnly, runUrl: env.RUN_URL ?? "", date }
  const done = syncIssue(findings, context)
  console.log(writes ? done : `Sent nothing (a dry run); a run that writes would have: ${done}`)
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (isMain) {
  const [command, file, status] = process.argv.slice(2)
  try {
    if (command === "report" && file !== undefined && status !== undefined) report(file, status)
    else if (command === "issue" && file !== undefined) issue(file)
    else {
      console.error("usage: audit-nightly.mjs report <audit.json> <status> | issue <findings.json>")
      process.exit(2)
    }
  } catch (error) {
    console.log(`::error title=pnpm audit::${commandText(String(error?.message ?? error))}`)
    process.exit(1)
  }
}
