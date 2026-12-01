// @ts-check
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { run } from "./check-ratchets.mjs"

/**
 * lint:ratchets runs the kit surface's departure rule (scripts/kit-surface.mjs) in a synthetic
 * repository: `main` cuts the release v0.1.0 (release-please's manifest and its tag) with a golden
 * that marks `Old` deprecated, then adds `Fresh`; a branch changes the golden.
 */

const GOLDEN = "packages/core/ui/test/__golden__/kit-surface.json"
const TRAILER = "Ratchet-Exception: the owner retires Panel at once"
const dirs = /** @type {string[]} */ ([])
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true })
})

/**
 * A golden's text with these names of `.`; `deprecated` marks the names it lists.
 * @param {string[]} names
 * @param {string[]} [deprecated]
 */
const golden = (names, deprecated = []) =>
  `${JSON.stringify(
    {
      $comment: "",
      entries: {
        "@miragon/pulse-ui": Object.fromEntries(
          names.map((name) => [
            name,
            {
              declared: `const ${name}: number`,
              ...(deprecated.includes(name) ? { deprecated: "Use Panel." } : {}),
            },
          ]),
        ),
      },
      reached: {},
    },
    null,
    2,
  )}\n`

/**
 * The repository, on `branch`. `releaseHolds`: whether the release's commit holds the golden.
 * @param {{ releaseHolds?: boolean }} [options]
 */
function synthetic({ releaseHolds = true } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "ratchet-kit-"))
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
  const write = (/** @type {string} */ rel, /** @type {string} */ text) => {
    mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    writeFileSync(path.join(dir, rel), text)
  }
  const commit = (/** @type {string} */ message, /** @type {() => void} */ change) => {
    change()
    git("add", "-A")
    git("commit", "-q", "--allow-empty", "-m", message)
    return git("rev-parse", "HEAD")
  }
  git("init", "-q", "-b", "main")
  commit("chore(main): release 0.1.0", () => {
    write(".release-please-manifest.json", '{ ".": "0.1.0" }\n')
    if (releaseHolds) write(GOLDEN, golden(["Panel", "Old"], ["Old"]))
  })
  git("tag", "v0.1.0")
  commit("feat: Fresh", () => write(GOLDEN, golden(["Panel", "Old", "Fresh"])))
  git("checkout", "-q", "-b", "branch")
  const check = async () => {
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
  return { dir, git, write, commit, check }
}

describe("lint:ratchets holds the kit surface to the latest release", () => {
  it("fails a name the release held unmarked, naming it, the release and what to do", async () => {
    const repo = synthetic()
    repo.commit("refactor: drop Panel", () => repo.write(GOLDEN, golden(["Old", "Fresh"])))
    const { code, out } = await repo.check()
    assert.equal(code, 1, out)
    assert.match(
      out,
      /RATCHET VIOLATION .*"Panel" left @miragon\/pulse-ui, and the latest release v0\.1\.0 did not mark it @deprecated/,
    )
    assert.match(out, /export it again from its old place under its old name/)
  })

  it("passes a name the release marked, one added since, a new name and a changed type", async () => {
    const repo = synthetic()
    repo.commit("refactor: retire Old, drop Fresh, add Newer", () => {
      const next = JSON.parse(golden(["Panel", "Newer"]))
      next.entries["@miragon/pulse-ui"].Panel.declared = "function Panel(): Element"
      repo.write(GOLDEN, `${JSON.stringify(next, null, 2)}\n`)
    })
    const { code, out } = await repo.check()
    assert.equal(code, 0, out)
  })

  it("fails while the release holds no golden, and when this clone lacks the release's tag", async () => {
    const before = synthetic({ releaseHolds: false })
    before.commit("refactor: drop Old", () => before.write(GOLDEN, golden(["Panel", "Fresh"])))
    const none = await before.check()
    assert.equal(none.code, 1, none.out)
    assert.match(none.out, /"Old" left .*v0\.1\.0 holds no kit surface golden here/)

    const untagged = synthetic()
    untagged.git("tag", "-d", "v0.1.0")
    untagged.commit("refactor: drop Old", () => untagged.write(GOLDEN, golden(["Panel", "Fresh"])))
    const lacking = await untagged.check()
    assert.equal(lacking.code, 1, lacking.out)
    assert.match(lacking.out, /holds no tag v0\.1\.0 .*git fetch origin --tags/)
  })

  it("fails a golden removed, and waves a removal the commit's trailer covers", async () => {
    const removed = synthetic()
    removed.commit("refactor: no golden", () => rmSync(path.join(removed.dir, GOLDEN)))
    const gone = await removed.check()
    assert.equal(gone.code, 1, gone.out)
    assert.match(gone.out, /was removed: a kit surface golden is never removed/)

    const waved = synthetic()
    const sha = waved.commit(`refactor!: drop Panel\n\n${TRAILER}`, () =>
      waved.write(GOLDEN, golden(["Old", "Fresh"])),
    )
    const covered = await waved.check()
    assert.equal(covered.code, 0, covered.out)
    assert.match(covered.out, /RATCHET EXCEPTION APPLIED: .*"Panel" left @miragon\/pulse-ui/)
    assert.ok(covered.out.includes(`waved by ${sha.slice(0, 9)}`), covered.out)
  })
})
