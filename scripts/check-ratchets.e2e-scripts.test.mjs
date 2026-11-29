// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { checkRatchetFile } from "./check-ratchets.mjs"

/**
 * Pulse for VS Code's e2e suites run in CI by their script's name (test:e2e in ci.yml, test:e2e:c8
 * in engines-camunda8.yml), so check-ratchets.mjs pins each command to the merge base as it pins
 * test:smoke: a dropped step or an `|| true` would leave the job green with nothing checked.
 */

const EXTENSION = "apps/vscode/package.json"
const E2E_SCRIPTS = {
  "test:e2e": "node scripts/build.mjs && node scripts/e2e.mjs",
  "test:e2e:c8": "node scripts/build.mjs && node scripts/e2e-c8.mjs",
}
/** The extension's manifest with these scripts. @param {Record<string, string>} scripts */
const manifest = (scripts) =>
  JSON.stringify({ name: "pulse", engines: { vscode: "^1.101.0" }, scripts })

describe("the e2e scripts CI runs by name", () => {
  it("passes them unchanged", () => {
    assert.deepEqual(checkRatchetFile(EXTENSION, manifest(E2E_SCRIPTS), manifest(E2E_SCRIPTS)), [])
  })

  it("flags each one changed in any way", () => {
    for (const changed of [
      { "test:e2e": "node scripts/build.mjs && node scripts/e2e.mjs || true" },
      { "test:e2e": "node scripts/build.mjs" },
      { "test:e2e:c8": "node scripts/build.mjs && node scripts/e2e-c8.mjs || true" },
      { "test:e2e:c8": "true" },
    ]) {
      const after = manifest({ ...E2E_SCRIPTS, ...changed })
      const violations = checkRatchetFile(EXTENSION, manifest(E2E_SCRIPTS), after)
      assert.equal(violations.length, 1, JSON.stringify({ changed, violations }))
      assert.match(violations[0] ?? "", /runs it by name, so it is pinned to the merge base/)
    }
  })

  it("flags each one removed", () => {
    for (const script of Object.keys(E2E_SCRIPTS)) {
      const { [script]: _removed, ...kept } = /** @type {Record<string, string>} */ (E2E_SCRIPTS)
      const violations = checkRatchetFile(EXTENSION, manifest(E2E_SCRIPTS), manifest(kept))
      assert.equal(violations.length, 1, script)
      assert.match(violations[0] ?? "", new RegExp(`"${script}" was removed: a CI or release job`))
    }
  })
})
