// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { scopesFor } from "./ci-scopes.mjs"

/** Pulse for VS Code alone: a charter's scopes come from its rule and its package. */
const PACKAGES = [{ dir: "apps/vscode", manifest: { name: "pulse-cockpit" } }]

const scopes = (...files) => [...scopesFor(files, PACKAGES)].sort()

describe("scopesFor: a sandbox's charter", () => {
  it("runs the TypeScript job for the Camunda 8 sandbox's charter, which sandbox-c8-charter.test.ts reads", () => {
    assert.deepEqual(scopes("apps/vscode/sandbox-c8/README.md"), ["typescript", "vscode-package"])
  })

  it("leaves the shop sandbox's charter, which no test reads, to the .vsix job", () => {
    assert.deepEqual(scopes("apps/vscode/sandbox/README.md"), ["vscode-package"])
  })
})
