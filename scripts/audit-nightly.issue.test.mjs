// @ts-check
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { emptyRepo, installFakeGh, readFakeRepo } from "./audit-nightly-fake-gh.mjs"
import { AUDIT_LABEL, MARKER } from "./audit-nightly.mjs"

/**
 * The issue half of the nightly audit (scripts/audit-nightly.mjs `issue`), run as the issue job
 * runs it, against a stand-in for the GitHub CLI first on PATH (scripts/audit-nightly-fake-gh.mjs,
 * no token, a home of its own): no real issue is created. A finding opens one issue where none is
 * open and updates the one that is, never a second one, also once a person noted something above
 * its marker; a second open one closes as a duplicate; a person's issue under the same label
 * stays untouched; an advisory that joined gets a comment; a clean night closes the issue with a
 * comment and touches nothing when none is open; a run off the main branch only reads; a refused
 * write fails the job.
 */

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "audit-nightly.mjs")
const RUN_URL = "https://github.com/acme/repo/actions/runs/42"
const scratch = []
after(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true })
})

/** A finding as the report step writes it into findings.json. */
const finding = (/** @type {string} */ id, severity = "high", module = "ws") => ({
  id,
  severity,
  module,
  versions: ["8.22.0"],
  title: `${module}: an advisory`,
  url: `https://github.com/advisories/${id}`,
  patched: ">=8.23.0",
  paths: [`apps__web>happy-dom>${module}`],
})
const WS = finding("GHSA-37g9-w4hg-h9qr")
const SPAWN = finding("GHSA-ghv9-86vm-4v8m", "critical", "cross-spawn")

/** A repository the stand-in serves, in a directory of its own. */
function repo(/** @type {Partial<import("./audit-nightly-fake-gh.mjs").FakeRepo>} */ start = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "audit-issue-"))
  scratch.push(dir)
  const env = installFakeGh(dir, { ...emptyRepo(), ...start })
  /** Runs the issue command over `findings` as the job does; returns its result. */
  const night = (/** @type {object[]} */ findings, extra = {}) => {
    const file = path.join(dir, "findings.json")
    writeFileSync(file, JSON.stringify(findings))
    return spawnSync(process.execPath, [SCRIPT, "issue", file], {
      encoding: "utf8",
      env: { ...env, GH_REPO: "acme/repo", RUN_URL, AUDIT_ISSUE_WRITES: "true", ...extra },
    })
  }
  return { night, state: () => readFakeRepo(dir) }
}

/** The one read: the REST list of the open issues under the label. */
const LIST = "api --paginate --jq"
/** The calls the stand-in took, as their first three words. */
const callsOf = (/** @type {import("./audit-nightly-fake-gh.mjs").FakeRepo} */ state) =>
  state.calls.map(({ args }) => args.slice(0, 3).join(" "))

const ownIssue = (/** @type {string} */ ids, number = 7) => ({
  number,
  title: "pnpm audit: 1 high or critical advisory in the lockfile",
  body: `${MARKER}: ${ids} -->\nThe nightly…`,
  labels: [AUDIT_LABEL],
  state: /** @type {const} */ ("open"),
  comments: [],
})

describe("the issue command against a stand-in for the GitHub CLI", () => {
  it("opens one issue with its label on a finding where none is open", () => {
    const { night, state } = repo()
    const result = night([SPAWN, WS])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /Opened https:\/\/github.com\/acme\/repo\/issues\/1\./)
    const after = state()
    assert.deepEqual(callsOf(after), [LIST, `label create ${AUDIT_LABEL}`, "issue create --title"])
    const [issue] = after.issues
    assert.equal(after.issues.length, 1)
    assert.equal(issue.title, "pnpm audit: 2 high or critical advisories in the lockfile")
    assert.deepEqual(issue.labels, [AUDIT_LABEL])
    assert.ok(issue.body.startsWith(`${MARKER}: GHSA-ghv9-86vm-4v8m GHSA-37g9-w4hg-h9qr -->`))
    assert.match(issue.body, /\| critical \| cross-spawn 8\.22\.0 \|/)
    assert.match(issue.body, new RegExp(`\\(\\[run\\]\\(${RUN_URL}\\)\\)`))
  })

  it("opens it again under the label the closed one left, which exists by then", () => {
    const closed = { ...ownIssue(WS.id), state: /** @type {const} */ ("closed") }
    const { night, state } = repo({ labels: [AUDIT_LABEL], issues: [closed] })
    const result = night([WS])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.deepEqual(
      state().issues.map(({ number, state: open }) => [number, open]),
      [
        [7, "closed"],
        [8, "open"],
      ],
    )
  })

  it("updates the open issue on the next finding and opens no second one", () => {
    const { night, state } = repo()
    night([WS])
    const result = night([WS])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /^Updated #1\.$/m)
    const after = state()
    assert.equal(after.issues.length, 1)
    assert.deepEqual(callsOf(after).slice(3), [LIST, "issue edit 1"])
    assert.deepEqual(after.issues[0].comments, [])
  })

  it("comments on an advisory that joined, beside the update", () => {
    const { night, state } = repo({ labels: [AUDIT_LABEL], issues: [ownIssue(WS.id)] })
    const result = night([SPAWN, WS])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /Updated #7, 1 high or critical advisory new\./)
    const [issue] = state().issues
    assert.equal(issue.title, "pnpm audit: 2 high or critical advisories in the lockfile")
    assert.deepEqual(issue.comments, [
      `New since the last update: GHSA-ghv9-86vm-4v8m (critical, cross-spawn) ([run](${RUN_URL})).\n`,
    ])
  })

  it("keeps the oldest of two open issues, closes the other and leaves a person's alone", () => {
    const person = { ...ownIssue(WS.id, 3), body: "Our own note on ws" }
    const { night, state } = repo({
      labels: [AUDIT_LABEL],
      issues: [ownIssue(WS.id, 9), person, ownIssue(WS.id, 5)],
    })
    const result = night([WS])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /^Updated #5\. Closed #9 as a duplicate\.$/m)
    const after = state()
    assert.deepEqual(callsOf(after), [LIST, "issue edit 5", "issue close 9"])
    assert.ok(after.calls[2].args.includes("not planned"))
    assert.deepEqual(
      after.issues.map(({ number, state: open, comments }) => [number, open, comments]),
      [
        [9, "closed", ["A duplicate of #5, which the nightly audit keeps."]],
        [3, "open", []],
        [5, "open", []],
      ],
    )
    assert.equal(after.issues.find((issue) => issue.number === 3)?.body, "Our own note on ws")
  })

  it("keeps the issue a person noted something in above its marker, and opens no second", () => {
    const noted = {
      ...ownIssue(WS.id, 5),
      body: `Triage: waiting for happy-dom upstream.\r\n\r\n${ownIssue(WS.id).body}`,
    }
    const { night, state } = repo({ labels: [AUDIT_LABEL], issues: [noted] })
    const result = night([WS])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /^Updated #5\.$/m)
    const after = state()
    assert.deepEqual(callsOf(after), [LIST, "issue edit 5"])
    assert.equal(after.issues.length, 1)
    assert.match(after.issues[0].body, /The run rewrites this text each night, so a note goes into/)
  })

  it("closes the open issue with a comment on a clean night", () => {
    const { night, state } = repo({ labels: [AUDIT_LABEL], issues: [ownIssue(WS.id)] })
    const result = night([])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /^Closed #7\.$/m)
    const after = state()
    assert.deepEqual(callsOf(after), [LIST, "issue close 7"])
    assert.ok(after.calls[1].args.includes("completed"))
    assert.equal(after.issues[0].state, "closed")
    assert.match(
      after.issues[0].comments[0],
      new RegExp(`^The nightly audit found no high or critical advisory on \\d{4}-\\d\\d-\\d\\d `),
    )
  })

  it("only reads on a clean night with no issue open", () => {
    const { night, state } = repo()
    const result = night([])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /No high or critical advisory, and no audit issue is open\./)
    assert.deepEqual(callsOf(state()), [LIST])
  })

  it("closes every open issue it keeps on a clean night", () => {
    const { night, state } = repo({
      labels: [AUDIT_LABEL],
      issues: [ownIssue(WS.id, 4), ownIssue(WS.id, 6)],
    })
    const result = night([])
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.match(result.stdout, /^Closed #4, #6\.$/m)
    assert.deepEqual(callsOf(state()), [LIST, "issue close 4", "issue close 6"])
  })

  /** @type {[string, Record<string, string>][]} */
  const offMain = [
    ["a branch's dispatch", { AUDIT_ISSUE_WRITES: "false" }],
    ["a step without the setting", { AUDIT_ISSUE_WRITES: "" }],
  ]
  for (const [name, extra] of offMain) {
    it(`only reads on ${name}, and logs what it would send`, () => {
      const { night, state } = repo({ labels: [AUDIT_LABEL], issues: [ownIssue(WS.id)] })
      const closing = night([], extra)
      assert.equal(closing.status, 0, closing.stdout + closing.stderr)
      assert.match(closing.stdout, /^A dry run: this run writes no issue/m)
      assert.match(closing.stdout, /^Dry run, not sent: gh issue close 7 --reason completed /m)
      assert.match(
        closing.stdout,
        /^Sent nothing \(a dry run\); a run that writes would have: Closed #7\.$/m,
      )
      const opening = repo().night([SPAWN], extra)
      assert.match(opening.stdout, /^Dry run, not sent: gh issue create --title /m)
      assert.match(opening.stdout, /would have: Opened a new issue\.$/m)
      const after = state()
      assert.deepEqual(callsOf(after), [LIST])
      assert.equal(after.issues[0].state, "open")
    })
  }

  it("fails the job when the GitHub CLI refuses a write", () => {
    const { night } = repo({ labels: [AUDIT_LABEL], issues: [ownIssue(WS.id)] })
    const result = night([WS], { FAKE_GH_FAIL: "1" })
    assert.equal(result.status, 1)
    assert.match(result.stdout, /^::error title=pnpm audit::Command failed: gh issue edit 7/m)
  })

  it("fails on a findings file that holds no list", () => {
    const { night } = repo()
    const result = night(/** @type {any} */ ({ advisories: {} }))
    assert.equal(result.status, 1)
    assert.match(result.stdout, /holds no list of findings/)
  })
})
