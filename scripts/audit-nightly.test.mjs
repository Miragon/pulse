// @ts-check
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import {
  cell,
  commandText,
  issueBody,
  issueTitle,
  listedIds,
  MARKER,
  readFindings,
  summary,
} from "./audit-nightly.mjs"

/**
 * The report half of the nightly audit (scripts/audit-nightly.mjs): what it reads from a report
 * of `pnpm audit --audit-level high --json` and its exit status, what it refuses (a registry
 * error, a report that is no JSON, a status the report does not explain: none of them may close
 * the issue), and what it writes: findings.json, the job summary, the annotations and the
 * outcome. The advisories are shaped as pnpm 10.32.1 wrote them for the lockfile before #914.
 */

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "audit-nightly.mjs")
const scratch = []
after(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true })
})

/** One advisory as `pnpm audit --json` reports it, the fields the report reads. */
const advisory = (/** @type {Record<string, any>} */ fields) => ({
  id: 1_104_584,
  github_advisory_id: "GHSA-ghv9-86vm-4v8m",
  severity: "critical",
  module_name: "cross-spawn",
  title: "cross-spawn: Command injection on Windows when spawning batch files",
  url: "https://github.com/advisories/GHSA-ghv9-86vm-4v8m",
  patched_versions: ">=7.1.0",
  vulnerable_versions: "<7.1.0",
  findings: [{ version: "7.0.6", paths: [".>dotenv-cli>cross-spawn"] }],
  ...fields,
})
const WS = advisory({
  id: 1_104_600,
  github_advisory_id: "GHSA-37g9-w4hg-h9qr",
  severity: "high",
  module_name: "ws",
  title: "ws: Memory exhaustion DoS via unbounded automatic pong responses",
  url: "https://github.com/advisories/GHSA-37g9-w4hg-h9qr",
  patched_versions: ">=8.23.0",
  findings: [{ version: "8.22.0", paths: ["apps__web>happy-dom>ws"] }],
})
const MODERATE = advisory({ id: 3, github_advisory_id: "GHSA-mmmm", severity: "moderate" })
const reportOf = (/** @type {any[]} */ advisories) =>
  JSON.stringify({
    actions: [],
    advisories: Object.fromEntries(advisories.map((entry) => [entry.id, entry])),
    muted: [],
    metadata: {},
  })
const RUN = { runUrl: "https://github.com/acme/repo/actions/runs/7", date: "2026-12-11" }

describe("readFindings", () => {
  it("keeps the high and critical advisories, worst first, with their paths and fix", () => {
    const findings = readFindings(reportOf([WS, MODERATE, advisory({})]), 1)
    assert.deepEqual(
      findings.map((finding) => [finding.severity, finding.module, finding.id]),
      [
        ["critical", "cross-spawn", "GHSA-ghv9-86vm-4v8m"],
        ["high", "ws", "GHSA-37g9-w4hg-h9qr"],
      ],
    )
    assert.deepEqual(findings[1], {
      id: "GHSA-37g9-w4hg-h9qr",
      severity: "high",
      module: "ws",
      versions: ["8.22.0"],
      title: "ws: Memory exhaustion DoS via unbounded automatic pong responses",
      url: "https://github.com/advisories/GHSA-37g9-w4hg-h9qr",
      patched: ">=8.23.0",
      paths: ["apps__web>happy-dom>ws"],
    })
  })

  it("reads a clean report with exit status 0 as no finding", () => {
    assert.deepEqual(readFindings(reportOf([]), 0), [])
  })

  /** @type {[string, string, number, RegExp][]} */
  const refused = [
    [
      "a registry error",
      JSON.stringify({ error: { code: "ECONNREFUSED", message: "request failed" } }),
      1,
      /pnpm audit failed: ECONNREFUSED request failed/,
    ],
    ["a report that is no JSON", "ERR_PNPM_AUDIT_BAD_RESPONSE", 1, /wrote no JSON report/],
    ["an empty report", "", 1, /wrote no JSON report \(exit status 1\)/],
    ["a report without advisories", JSON.stringify({ metadata: {} }), 0, /holds no advisories/],
    ["a status 1 without a finding", reportOf([MODERATE]), 1, /exited with 1, but .* 0 high/],
    ["a status 0 beside a finding", reportOf([WS]), 0, /exited with 0, but .* 1 high/],
  ]
  for (const [name, text, status, message] of refused) {
    it(`refuses ${name}: it says nothing about the lockfile`, () => {
      assert.throws(() => readFindings(text, status), message)
    })
  }
})

describe("the issue's text", () => {
  it("escapes a cell's pipes, line breaks and HTML", () => {
    assert.equal(cell("a | b\nc <img src=x>"), "a \\| b c &lt;img src=x>")
    assert.equal(cell(">=1.0.0 <1.2.6 || >=2.0.0"), ">=1.0.0 &lt;1.2.6 \\|\\| >=2.0.0")
  })

  it("starts with the marker of every advisory's id, which an update compares", () => {
    const body = issueBody(readFindings(reportOf([WS, advisory({})]), 1), RUN)
    assert.ok(body.startsWith(MARKER))
    assert.deepEqual(listedIds(body), ["GHSA-ghv9-86vm-4v8m", "GHSA-37g9-w4hg-h9qr"])
    assert.match(body, /found 2 high or critical advisories in `pnpm-lock.yaml` on 2026-12-11/)
    assert.match(body, /\(\[run\]\(https:\/\/github.com\/acme\/repo\/actions\/runs\/7\)\)/)
    assert.match(
      body,
      /\| high \| ws 8\.22\.0 \| \[GHSA-37g9-w4hg-h9qr\]\(https:\/\/github.com\/advisories\/GHSA-37g9-w4hg-h9qr\) ws: Memory .* \| >=8\.23\.0 \| `apps\/web > happy-dom > ws` \|/,
    )
  })

  it("says an advisory no version fixes yet, and cuts the paths shown to five", () => {
    const paths = Array.from({ length: 7 }, (_, index) => `.>dep-${index}>cross-spawn`)
    const body = issueBody(
      readFindings(
        reportOf([
          advisory({ patched_versions: "<0.0.0", findings: [{ version: "7.0.6", paths }] }),
        ]),
        1,
      ),
      RUN,
    )
    assert.match(body, /\| no fix yet \| `\. > dep-0 > cross-spawn`<br>/)
    assert.match(body, /`\. > dep-4 > cross-spawn`<br>and 2 more \|/)
    assert.doesNotMatch(body, /dep-5/)
  })

  it("says pnpm names some of the paths, never that a row's are all, and where all are", () => {
    const findings = readFindings(reportOf([advisory({})]), 1)
    for (const text of [issueBody(findings, RUN), summary(findings)]) {
      assert.match(
        text,
        /^\| Severity \| Package \| Advisory \| Fixed in \| Paths \(maybe not all\) \|$/m,
      )
      assert.match(
        text,
        /\| `\. > dotenv-cli > cross-spawn` \|\n\npnpm audit names some of the paths/,
      )
      assert.match(text, /often one of several: `pnpm why -r <package>` lists every dependent\./)
    }
  })

  it("cuts the rows to what fits an issue and counts the rest", () => {
    const many = Array.from({ length: 400 }, (_, index) =>
      advisory({ id: index, github_advisory_id: `GHSA-${index}`, title: "x".repeat(200) }),
    )
    const body = issueBody(readFindings(reportOf(many), 1), RUN)
    assert.ok(body.length <= 60_000, `${body.length} characters`)
    assert.match(body, /\d+ high or critical advisories more: the run's summary lists every one/)
    assert.equal(listedIds(body).length, 400)
  })

  it("names the count in its title in the right number", () => {
    const one = readFindings(reportOf([WS]), 1)
    assert.equal(issueTitle(one), "pnpm audit: 1 high or critical advisory in the lockfile")
    assert.equal(
      issueTitle([...one, ...one]),
      "pnpm audit: 2 high or critical advisories in the lockfile",
    )
  })

  it("escapes a workflow command's message, so no text starts a command", () => {
    assert.equal(commandText("50%\r\n::set-output name=x::y"), "50%25%0D%0A::set-output name=x::y")
  })

  it("says a clean night in the summary", () => {
    assert.match(summary([]), /No high or critical advisory in `pnpm-lock.yaml`/)
  })
})

describe("the report command", () => {
  /** Runs `report` on `text` as the audit step does; returns its result and what it wrote. */
  const report = (/** @type {string} */ text, /** @type {number} */ status) => {
    const dir = mkdtempSync(path.join(tmpdir(), "audit-report-"))
    scratch.push(dir)
    const file = path.join(dir, "audit.json")
    writeFileSync(file, text)
    for (const name of ["output", "summary"]) writeFileSync(path.join(dir, name), "")
    const result = spawnSync(process.execPath, [SCRIPT, "report", file, String(status)], {
      encoding: "utf8",
      env: {
        PATH: process.env.PATH,
        GITHUB_OUTPUT: path.join(dir, "output"),
        GITHUB_STEP_SUMMARY: path.join(dir, "summary"),
      },
    })
    const read = (/** @type {string} */ name) =>
      existsSync(path.join(dir, name)) ? readFileSync(path.join(dir, name), "utf8") : undefined
    return { ...result, read }
  }

  it("writes findings.json, the summary, an annotation each and the outcome found", () => {
    const result = report(reportOf([WS, MODERATE]), 1)
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.equal(result.read("output"), "outcome=found\n")
    assert.deepEqual(
      JSON.parse(String(result.read("findings.json"))).map((/** @type {any} */ f) => f.id),
      ["GHSA-37g9-w4hg-h9qr"],
    )
    assert.match(String(result.read("summary")), /1 high or critical advisory in `pnpm-lock.yaml`/)
    assert.match(
      result.stdout,
      /^::error title=high advisory in pnpm-lock.yaml::ws 8\.22\.0: GHSA-37g9-w4hg-h9qr ws: .*, fixed in >=8\.23\.0$/m,
    )
  })

  it("writes the outcome clean and an empty findings.json on a clean night", () => {
    const result = report(reportOf([]), 0)
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.equal(result.read("output"), "outcome=clean\n")
    assert.equal(result.read("findings.json"), "[]\n")
  })

  it("fails on a registry error and sets no outcome, so the issue job runs nothing", () => {
    const result = report(JSON.stringify({ error: { code: "ECONNREFUSED", message: "x" } }), 1)
    assert.equal(result.status, 1)
    assert.match(result.stdout, /^::error title=pnpm audit::pnpm audit failed: ECONNREFUSED x$/m)
    assert.equal(result.read("output"), "")
    assert.equal(result.read("findings.json"), undefined)
  })
})
