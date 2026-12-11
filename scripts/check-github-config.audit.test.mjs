// @ts-check
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { parse } from "yaml"
import { emptyRepo, installFakeGh, readFakeRepo } from "./audit-nightly-fake-gh.mjs"
import { AUDIT_WORKFLOW, checkAuditNightly } from "./check-github-config-audit.mjs"

/**
 * checkAuditNightly over the repository's audit-nightly.yml, the plants that break the owner's
 * decision of 2026-12-10 or widen its token (each must fail), and the workflow's own steps run as
 * GitHub runs them: the audit step against a stand-in pnpm that answers as pnpm 10.32.1 does,
 * the issue step on what it wrote against a stand-in GitHub CLI, so no real issue is touched.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const DOC = parse(readFileSync(path.join(ROOT, AUDIT_WORKFLOW), "utf8"))
/** A repository file's text, as check-github-config.mjs reads it. */
const repoText = (/** @type {string} */ rel) =>
  existsSync(path.join(ROOT, rel)) ? readFileSync(path.join(ROOT, rel), "utf8") : undefined
const SCRIPT = path.join(ROOT, "scripts", "audit-nightly.mjs")
const scratch = []
after(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true })
})

/** The findings of a plant: `change` edits a copy of the repository's workflow. */
const plant = (/** @type {(doc: any) => unknown} */ change) => {
  const doc = structuredClone(DOC)
  change(doc)
  return checkAuditNightly(new Map([[AUDIT_WORKFLOW, doc]]), repoText)
}
/** The findings of a repository file whose text `extra` follows. */
const plantFile = (/** @type {string} */ file, /** @type {string} */ extra) =>
  checkAuditNightly(new Map([[AUDIT_WORKFLOW, DOC]]), (rel) =>
    rel === file ? `${repoText(rel) ?? ""}\n${extra}\n` : repoText(rel),
  )
const auditStep = (/** @type {any} */ doc) => doc.jobs.audit.steps.find((s) => s.id === "audit")
const issueStep = (/** @type {any} */ doc) => doc.jobs.issue.steps.at(-1)
/** The audit step with its pnpm audit line replaced by `line`. */
const auditLine = (/** @type {string} */ line) => (/** @type {any} */ doc) => {
  const step = auditStep(doc)
  step.run = step.run.replace(/^pnpm audit .*$/m, line)
}

describe("the nightly audit's shape", () => {
  it("holds for the repository's workflow and settings", () => {
    assert.deepEqual(checkAuditNightly(new Map([[AUDIT_WORKFLOW, DOC]]), repoText), [])
  })

  it("fails when the workflow is gone", () => {
    assert.match(checkAuditNightly(new Map(), repoText).join("\n"), /audit-nightly\.yml is missing/)
  })

  /** @type {[string, string, string, RegExp][]} */
  const settings = [
    [".npmrc", "production=true", ".npmrc sets production", /\.npmrc sets production, which drops/],
    [".npmrc", "only = prod", ".npmrc sets only", /\.npmrc sets only,/],
    [
      "pnpm-workspace.yaml",
      "production: true",
      "pnpm-workspace.yaml sets it",
      /yaml sets production/,
    ],
    [
      "pnpm-workspace.yaml",
      "optional: false",
      "pnpm-workspace.yaml sets optional",
      /sets optional/,
    ],
  ]
  for (const [file, extra, name, message] of settings) {
    it(`fails when ${name}`, () => {
      assert.match(plantFile(file, extra).join("\n"), message)
    })
  }

  /** The audit's line, as the gate pins it. */
  const PINNED = "pnpm audit --audit-level high --json > reports/audit/audit.json || status=$?"
  /**
   * Audit lines that narrow the audit or add to it. Each fails because it is not the pinned line,
   * never by a reading of its words: bash hands pnpm the words after a redirect too (the last
   * three, which a reading up to the first redirect let through) and runs a second command.
   */
  const AUDIT_LINES = [
    "pnpm audit --audit-level high --json --prod > a.json",
    "pnpm audit -P --audit-level high --json > a.json",
    "pnpm audit --audit-level high --json --production",
    "pnpm audit --only=prod --audit-level high --json",
    "pnpm audit --dev --audit-level high --json > a.json",
    "pnpm audit --audit-level high --json --no-optional",
    "pnpm audit --audit-level high --json --ignore-registry-errors > a.json",
    "pnpm audit --audit-level high --ignore CVE-2026-1 --json > a.json",
    "pnpm audit --audit-level high --json --fix",
    "pnpm audit --audit-level critical --json > a.json",
    "pnpm audit --audit-level high --json --audit-level critical > a.json",
    "pnpm audit --audit-level=critical --json > a.json",
    "pnpm audit --json > a.json",
    "pnpm audit --audit-level high > a.json",
    "pnpm audit --json --audit-level high --json",
    "pnpm --prod audit --audit-level high --json > a.json",
    "pnpm audit --audit-level high --json 2>/dev/null --prod > reports/audit/audit.json || status=$?",
    "pnpm audit --audit-level high --json > reports/audit/audit.json --prod || status=$?",
    "pnpm audit --audit-level high --json > reports/audit/audit.json --audit-level critical || status=$?",
    "pnpm audit --audit-level high --json > reports/audit/audit.json && pnpm audit --prod --json > reports/audit/audit.json || status=$?",
  ]
  for (const line of AUDIT_LINES) {
    it(`fails on the audit line ${line}`, () => {
      const errors = plant(auditLine(line))
      const pinned = `job audit: the audit step's line 3 is "${line}", not "${PINNED}": the step runs`
      assert.ok(
        errors.some((error) => error.includes(pinned)),
        errors.join("\n"),
      )
    })
  }

  /** A line before the audit's, run in its shell: each narrows what pnpm reads. */
  const BEFORE = [
    "pnpm config set production true --location project",
    "echo production=true >> .npmrc",
    'pnpm() { command pnpm "$@" --prod; }',
  ]
  for (const line of BEFORE) {
    it(`fails on the line ${line} in the audit step`, () => {
      const errors = plant((d) => (auditStep(d).run = `${line}\n${auditStep(d).run}`))
      assert.match(
        errors.join("\n"),
        /the audit step's line 1 is .*, not "mkdir -p reports\/audit"/,
      )
    })
  }

  /** @type {[string, (doc: any) => unknown, RegExp][]} */
  const plants = [
    ["a pull request", (d) => (d.on.pull_request = null), /runs on pull_request, schedule/],
    ["a push", (d) => (d.on.push = { branches: ["main"] }), /runs on push, schedule/],
    ["no dispatch", (d) => delete d.on.workflow_dispatch, /runs on schedule;/],
    ["no concurrency", (d) => delete d.concurrency, /concurrency group that cancels no run/],
    [
      "a concurrency that cancels",
      (d) => (d.concurrency["cancel-in-progress"] = true),
      /concurrency group that cancels no run/,
    ],
    [
      "top-level permissions",
      (d) => (d.permissions = { contents: "read" }),
      /top-level permissions must be \{\}/,
    ],
    ["write-all", (d) => (d.jobs.issue.permissions = "write-all"), /permissions as a map/],
    ["no timeout", (d) => delete d.jobs.audit["timeout-minutes"], /job audit needs timeout/],
    [
      "a second write",
      (d) => (d.jobs.issue.permissions["pull-requests"] = "write"),
      /job issue holds .*pull-requests.*: the one write is the issue's/,
    ],
    [
      "issues: write in the audit job",
      (d) => (d.jobs.audit.permissions.issues = "write"),
      /job audit runs pnpm audit and must hold exactly \{ contents: read \}/,
    ],
    [
      "a line after the report's in the audit step",
      (d) => (auditStep(d).run += "rm -f reports/audit/findings.json\n"),
      /the audit step's line 5 is "rm -f reports\/audit\/findings\.json", not none:/,
    ],
    [
      "no report line in the audit step",
      (d) => (auditStep(d).run = auditStep(d).run.replace(/^node .*\n/m, "")),
      /the audit step's line 4 is none, not "node scripts\/audit-nightly\.mjs report/,
    ],
    [
      "a script in a step before the audit's",
      (d) => d.jobs.audit.steps.splice(3, 0, { run: "pnpm config set production true" }),
      /job audit runs a script before its audit: only actions run before it/,
    ],
    [
      "a working directory of the audit step's own",
      (d) => (auditStep(d)["working-directory"] = "apps/cli"),
      /the audit step sets working-directory: it holds id, name, run alone/,
    ],
    [
      "an env and a shell of the audit step's own",
      (d) => Object.assign(auditStep(d), { env: { XDG_CONFIG_HOME: "x" }, shell: "sh" }),
      /the audit step sets env, shell:/,
    ],
    [
      "continue-on-error on the audit job",
      (d) => (d.jobs.audit["continue-on-error"] = true),
      /job audit or a step of it sets continue-on-error: a failure fails the run/,
    ],
    [
      "continue-on-error on the step that fails unless clean",
      (d) => (d.jobs.audit.steps.at(-1)["continue-on-error"] = true),
      /job audit or a step of it sets continue-on-error/,
    ],
    [
      "continue-on-error as an expression on the issue step",
      (d) => (issueStep(d)["continue-on-error"] = "${{ true }}"),
      /job issue or a step of it sets continue-on-error/,
    ],
    [
      "a second audit",
      (d) => d.jobs.issue.steps.push({ run: "pnpm audit --audit-level high --json" }),
      /exactly one line runs pnpm audit, found 2/,
    ],
    [
      "a second audit in the same step",
      (d) => (auditStep(d).run += "pnpm -r audit --prod\n"),
      /exactly one line runs pnpm audit, found 2/,
    ],
    [
      "no audit",
      (d) => (auditStep(d).run = "node scripts/audit-nightly.mjs report x.json 0"),
      /exactly one line runs pnpm audit, found 0/,
    ],
    [
      "a pnpm setting in the audit step's env",
      (d) => (auditStep(d).env = { npm_config_production: "true" }),
      /sets npm_config_production, a pnpm setting through the environment/,
    ],
    [
      "a pnpm setting in the workflow's env",
      (d) => (d.env = { PNPM_CONFIG_ONLY: "prod" }),
      /sets PNPM_CONFIG_ONLY,/,
    ],
    [
      "a pnpm setting written to GITHUB_ENV",
      (d) => d.jobs.audit.steps.splice(3, 0, { run: 'echo npm_config_only=prod >> "$GITHUB_ENV"' }),
      /sets npm_config_only,/,
    ],
    [
      "a job outcome that is not the audit step's",
      (d) => (d.jobs.audit.outputs.outcome = "clean"),
      /job audit must hand on its audit step's outcome/,
    ],
    [
      "a run that stays green on a finding",
      (d) => d.jobs.audit.steps.pop(),
      /job audit must fail unless the outcome is clean/,
    ],
    [
      "a run that fails on a finding alone, not on a night without an outcome",
      (d) => (d.jobs.audit.steps.at(-1).if = "steps.audit.outputs.outcome == 'found'"),
      /job audit must fail unless the outcome is clean/,
    ],
    [
      "an issue job that waits for the audit's success",
      (d) => (d.jobs.issue.if = "${{ success() }}"),
      /job issue writes the issue, so it needs audit and runs on its outcome/,
    ],
    [
      "an issue job that waits for nothing",
      (d) => delete d.jobs.issue.needs,
      /job issue writes the issue, so it needs audit/,
    ],
    [
      "a package manager beside issues: write",
      (d) => (issueStep(d).run = "pnpm install --frozen-lockfile"),
      /job issue holds issues: write and runs "pnpm"/,
    ],
    [
      "npx beside issues: write",
      (d) => (issueStep(d).run = "npx some-reporter"),
      /job issue holds issues: write and runs "npx"/,
    ],
    [
      "a cache beside issues: write",
      (d) => (d.jobs.issue.steps[1].with.cache = "pnpm"),
      /job issue holds issues: write and restores a cache/,
    ],
    [
      "setup-node's own cache beside issues: write",
      (d) => delete d.jobs.issue.steps[1].with["package-manager-cache"],
      /job issue holds issues: write and restores a cache/,
    ],
    [
      "pnpm's setup with its install beside issues: write",
      (d) =>
        d.jobs.issue.steps.splice(1, 0, {
          uses: d.jobs.audit.steps[1].uses,
          with: { run_install: true },
        }),
      /job issue holds issues: write and uses pnpm\/action-setup: beside the write only/,
    ],
    [
      "actions/cache beside issues: write",
      (d) => d.jobs.issue.steps.splice(1, 0, { uses: "actions/cache@0000000 # v5" }),
      /job issue holds issues: write and uses actions\/cache:/,
    ],
    [
      "an issue step that writes on any branch",
      (d) => (issueStep(d).env.AUDIT_ISSUE_WRITES = "true"),
      /with AUDIT_ISSUE_WRITES: \$\{\{ github\.ref == 'refs\/heads\/main' \}\}/,
    ],
    [
      "an issue step without the branch's setting",
      (d) => delete issueStep(d).env.AUDIT_ISSUE_WRITES,
      /so a dispatch on another branch writes no issue/,
    ],
    [
      "a checkout that keeps its token",
      (d) => delete d.jobs.issue.steps[0].with,
      /job issue: actions\/checkout must set persist-credentials: false/,
    ],
    [
      "an expression in a run script",
      (d) => (issueStep(d).run = "echo ${{ github.event.inputs.title }}"),
      /template injection/,
    ],
    [
      "a secret",
      (d) => (issueStep(d).env.GH_TOKEN = "${{ secrets.RELEASE_TOKEN }}"),
      /job issue reads a secret/,
    ],
  ]
  for (const [name, change, message] of plants) {
    it(`fails on ${name}`, () => {
      assert.match(plant(change).join("\n"), message)
    })
  }
})

describe("the workflow's own steps, against stand-ins for pnpm and the GitHub CLI", () => {
  const BASH = existsSync("/bin/bash") ? "/bin/bash" : "bash"
  /** A checkout of the scripts the steps run, a stand-in pnpm and a stand-in GitHub CLI. */
  const runner = () => {
    const dir = mkdtempSync(path.join(tmpdir(), "audit-steps-"))
    scratch.push(dir)
    // The one script the steps run, which imports nothing of the repository.
    mkdirSync(path.join(dir, "work", "scripts"), { recursive: true })
    copyFileSync(SCRIPT, path.join(dir, "work", "scripts", "audit-nightly.mjs"))
    const env = installFakeGh(dir, emptyRepo())
    writeFileSync(
      path.join(dir, "bin", "pnpm"),
      '#!/bin/sh\necho "$*" >> "$STUB_LOG"\ncat "$STUB_REPORT"\nexit "$STUB_STATUS"\n',
    )
    chmodSync(path.join(dir, "bin", "pnpm"), 0o755)
    /** Runs `script` as GitHub runs a step under `shell: bash`, in the checkout. */
    const step = (/** @type {string} */ script, /** @type {Record<string, string>} */ extra) =>
      spawnSync(BASH, ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
        cwd: path.join(dir, "work"),
        encoding: "utf8",
        env: { ...env, STUB_LOG: path.join(dir, "pnpm.log"), ...extra },
      })
    const read = (/** @type {string} */ rel) => readFileSync(path.join(dir, rel), "utf8")
    return { dir, step, read, repo: () => readFakeRepo(dir) }
  }
  const audit = (/** @type {ReturnType<typeof runner>} */ at, report, status) => {
    writeFileSync(path.join(at.dir, "report.json"), JSON.stringify(report))
    writeFileSync(path.join(at.dir, "output"), "")
    return at.step(auditStep(DOC).run, {
      STUB_REPORT: path.join(at.dir, "report.json"),
      STUB_STATUS: String(status),
      GITHUB_OUTPUT: path.join(at.dir, "output"),
    })
  }
  const ADVISORY = {
    id: 1,
    github_advisory_id: "GHSA-37g9-w4hg-h9qr",
    severity: "high",
    module_name: "ws",
    title: "ws: Memory exhaustion DoS via unbounded automatic pong responses",
    url: "https://github.com/advisories/GHSA-37g9-w4hg-h9qr",
    patched_versions: ">=8.23.0",
    findings: [{ version: "8.22.0", paths: ["apps__web>happy-dom>ws"] }],
  }

  it("audits with the owner's flags, and the issue step opens the issue from its report", () => {
    const at = runner()
    const result = audit(at, { advisories: { 1: ADVISORY }, metadata: {} }, 1)
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.equal(at.read("pnpm.log"), "audit --audit-level high --json\n")
    assert.equal(at.read("output"), "outcome=found\n")
    const issue = at.step(issueStep(DOC).run, {
      GH_REPO: "acme/repo",
      RUN_URL: "https://r/1",
      AUDIT_ISSUE_WRITES: "true",
    })
    assert.equal(issue.status, 0, issue.stdout + issue.stderr)
    const [opened] = at.repo().issues
    assert.equal(opened.title, "pnpm audit: 1 high or critical advisory in the lockfile")
    assert.match(
      opened.body,
      /\| high \| ws 8\.22\.0 \|.*\| >=8\.23\.0 \| `apps\/web > happy-dom > ws` \|/,
    )
  })

  it("fails the audit step on a registry error and sets no outcome", () => {
    const at = runner()
    const result = audit(at, { error: { code: "ECONNREFUSED", message: "request failed" } }, 1)
    assert.equal(result.status, 1)
    assert.match(result.stdout, /pnpm audit failed: ECONNREFUSED request failed/)
    assert.equal(at.read("output"), "")
  })

  it("sets the outcome clean on a clean night", () => {
    const at = runner()
    const result = audit(at, { advisories: {}, metadata: {} }, 0)
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.equal(at.read("output"), "outcome=clean\n")
  })
})
