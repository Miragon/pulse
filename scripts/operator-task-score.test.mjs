// @ts-check
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { checkRatchetFile, ratchetKind, run } from "./check-ratchets.mjs"

/**
 * lint:ratchets holds the operator tasks' score (scripts/operator-task-score.mjs): planted changes
 * of a score file against its base, and a run in each of two synthetic repositories, one whose
 * commit has no trailer and one whose trailer covers an expected failure that joins.
 */

const SCORE = "apps/mcp-server/test/operator-tasks/score.json"
const FAILS = { failsAt: 1, failure: "[ENGINE_DIALECT_NOT_SERVED]", reason: "#841 M1 serves it" }

/**
 * A score file's text with these lines.
 * @param {Record<string, unknown>} lines
 */
const score = (lines) => `${JSON.stringify({ $comment: "", ...lines }, null, 2)}\n`

const BASE = score({ "c7/health": "passes", "c8/inspect": FAILS })

/** @param {Record<string, unknown> | null} lines */
const check = (lines) => checkRatchetFile(SCORE, BASE, lines === null ? null : score(lines))

describe("the operator tasks' score", () => {
  it("is the ratchet of every app's score file, and of no other file there", () => {
    assert.equal(ratchetKind(SCORE), "operator-task-score")
    assert.equal(ratchetKind("apps/cli/test/operator-tasks/score.json"), "operator-task-score")
    assert.equal(ratchetKind("apps/mcp-server/test/operator-tasks/score.ts"), null)
    assert.equal(ratchetKind("packages/core/ui/test/operator-tasks/score.json"), null)
  })

  it("lets an expected failure pass or fail otherwise, and a new task join passing", () => {
    assert.deepEqual(check({ "c7/health": "passes", "c8/inspect": "passes" }), [])
    assert.deepEqual(check({ "c7/health": "passes", "c8/inspect": { ...FAILS, failsAt: 2 } }), [])
    assert.deepEqual(check({ "c7/health": "passes", "c8/inspect": FAILS, "c8/new": "passes" }), [])
  })

  it("fails a task that leaves, one that passed and is now expected to fail, and a new expected failure", () => {
    const [left] = check({ "c7/health": "passes" })
    assert.match(left, /"c8\/inspect" left the score\. A task stays/)
    const [lowered] = check({ "c7/health": FAILS, "c8/inspect": FAILS })
    assert.match(lowered, /"c7\/health" passed and is now expected to fail/)
    const [joined] = check({ "c7/health": "passes", "c8/inspect": FAILS, "c8/new": FAILS })
    assert.match(joined, /"c8\/new" joins the score as an expected failure/)
  })

  it("fails the file removed, task by task, and a broken one", () => {
    assert.equal(check(null).length, 2)
    assert.match(checkRatchetFile(SCORE, BASE, "{")[0], /is not valid JSON/)
    assert.deepEqual(checkRatchetFile(SCORE, null, score({ "c8/new": FAILS })), [])
  })
})

const dirs = /** @type {string[]} */ ([])
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

/** A repository whose `main` holds BASE, on a branch of it. */
function synthetic() {
  const dir = mkdtempSync(path.join(tmpdir(), "ratchet-score-"))
  dirs.push(dir)
  // Never the caller's GIT_* (a hook exports GIT_DIR): it would point these commits elsewhere.
  const env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"))),
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@example.com",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@example.com",
  }
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync("git", args, { cwd: dir, env, encoding: "utf8", stdio: "pipe" }).trim()
  const commit = (/** @type {string} */ message, /** @type {string} */ text) => {
    mkdirSync(path.dirname(path.join(dir, SCORE)), { recursive: true })
    writeFileSync(path.join(dir, SCORE), text)
    git("add", "-A")
    git("commit", "-q", "-m", message)
  }
  git("init", "-q", "-b", "main")
  commit("test: the operator tasks", BASE)
  git("checkout", "-q", "-b", "branch")
  const ratchets = async () => {
    const out = /** @type {string[]} */ ([])
    const code = await run({
      root: dir,
      argv: ["node", "check-ratchets.mjs", "main"],
      env: {},
      log: (line) => out.push(line),
      error: (line) => out.push(line),
    })
    return { code, out: out.join("\n") }
  }
  return { commit, ratchets }
}

describe("lint:ratchets on a score", () => {
  it("fails a task that passed and fails now, and waves a new expected failure its trailer covers", async () => {
    const lowered = synthetic()
    lowered.commit(
      "refactor: merge the status tools",
      score({ "c7/health": FAILS, "c8/inspect": FAILS }),
    )
    const failed = await lowered.ratchets()
    assert.equal(failed.code, 1, failed.out)
    assert.match(failed.out, /RATCHET VIOLATION .*"c7\/health" passed and is now expected to fail/)

    const joined = synthetic()
    const lines = { "c7/health": "passes", "c8/inspect": FAILS, "c8/jobs": FAILS }
    joined.commit(
      "test: a cluster's jobs\n\nRatchet-Exception: the jobs screen lands in M6",
      score(lines),
    )
    const waved = await joined.ratchets()
    assert.equal(waved.code, 0, waved.out)
    assert.match(waved.out, /RATCHET EXCEPTION APPLIED: .*"c8\/jobs" joins the score/)
  })
})
