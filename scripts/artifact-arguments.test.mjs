// @ts-check
import assert from "node:assert/strict"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { loadShellTesting, SHELL_TESTING, shellTestingOf } from "./artifact-arguments.mjs"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * How the artifact guards reach widget-shell's built `./testing` (scripts/artifact-arguments.mjs):
 * a build that is missing asks for `pnpm build`, one that fails to load says why, and the
 * repository's own build loads with the rule the guards run.
 */

const dir = mkdtempSync(path.join(tmpdir(), "artifact-arguments-"))
after(() => rmSync(dir, { recursive: true, force: true }))

describe("artifact-arguments: widget-shell's built ./testing", () => {
  it("asks for pnpm build where it is missing", async () => {
    const loaded = await loadShellTesting(path.join(dir, "missing.js"))
    assert.throws(() => shellTestingOf(loaded, "missing.js"), {
      message: "missing.js is missing: run pnpm build first",
    })
  })

  it("says why a build that is there fails to load, never asking for a build", async () => {
    const file = path.join(dir, "broken.js")
    writeFileSync(file, 'throw new Error("a broken build")\n')
    const loaded = await loadShellTesting(file)
    assert.throws(
      () => shellTestingOf(loaded, "broken.js"),
      (error) => {
        assert.ok(error instanceof Error)
        assert.equal(error.message, "broken.js fails to load: a broken build")
        assert.equal(/** @type {Error} */ (error.cause).message, "a broken build")
        return true
      },
    )
  })

  it("loads the repository's build with the rule the guards run", async () => {
    const loaded = await loadShellTesting(path.join(REPO_ROOT, SHELL_TESTING))
    assert.equal(typeof shellTestingOf(loaded).toolCallFindings, "function")
  })
})
