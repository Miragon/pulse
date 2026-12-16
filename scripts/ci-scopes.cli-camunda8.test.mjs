// @ts-check
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { SCOPES, scopesFor } from "./ci-scopes.mjs"

/**
 * The cli-camunda8 scope of scripts/ci-scopes.mjs starts the job cli of engines-camunda8.yml, the
 * CLI's cluster suite, for what that suite reads (#941): the CLI's bundle, its support and engine
 * config, and the packages and stack files it reads beside. A change of the CLI alone runs it and
 * leaves the conformance legs (the camunda8 scope) off; a change of what both read runs both. The
 * import walk of ci-scopes.camunda8.test.mjs holds every file the suite reads to this scope.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packages = expandWorkspaceGlobs(
  repoRoot,
  workspaceGlobs(readFileSync(path.join(repoRoot, "pnpm-workspace.yaml"), "utf8")),
).map((dir) => ({
  dir,
  manifest: JSON.parse(readFileSync(path.join(repoRoot, dir, "package.json"), "utf8")),
}))

/** @param {string[]} files */
const scopes = (...files) => [...scopesFor(files, packages)].sort()

const CLI = "apps/cli"
const ADAPTER = "packages/connectors/c8/c8-adapter"
const CONNECTOR = "packages/connectors/engine/engine-connector"

describe("the cli-camunda8 scope", () => {
  it("is a scope of the changes job, which the legs' workflow and ci.yml run", () => {
    assert.ok(SCOPES.includes("cli-camunda8"))
    assert.ok(scopes(".github/workflows/engines-camunda8.yml").includes("cli-camunda8"))
    assert.ok(scopes(".github/workflows/ci.yml").includes("cli-camunda8"))
    assert.ok(!scopes(".github/workflows/mutation-nightly.yml").includes("cli-camunda8"))
  })

  it("runs the CLI's legs alone for a change of the CLI: its suite, support, config and bundle", () => {
    for (const file of [
      `${CLI}/test/integration/camunda8.it.test.ts`,
      `${CLI}/test/integration/camunda8/legs.it.test.ts`,
      `${CLI}/test/integration/support/selection.ts`,
      `${CLI}/vitest.integration.config.ts`,
      `${CLI}/package.json`,
      `${CLI}/tsdown.config.ts`,
      // The sources of the bundle it runs (#841 L5): the cluster's code, and what each command
      // shares, the refusal's hook, the flavor's adapter, the session, a sign-in without auth and
      // the transport among them.
      `${CLI}/src/api/camunda8-rest/transport.ts`,
      `${CLI}/src/workflow/cluster-status.ts`,
      `${CLI}/src/workflow/deploy.ts`,
      `${CLI}/src/cli/program.ts`,
      `${CLI}/src/cli/operation.ts`,
      `${CLI}/src/engines/index.ts`,
      `${CLI}/src/cli/session.ts`,
      `${CLI}/src/config/resolve-none.ts`,
      `${CLI}/src/http/client.ts`,
      `${CLI}/src/generated/catalog.json`,
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      const read = scopes(file)
      assert.ok(read.includes("cli-camunda8"), file)
      assert.ok(!read.includes("camunda8"), file)
    }
  })

  it("runs both legs for what both suites read: c8-core, engine-core, the transport, the stack", () => {
    for (const file of [
      "packages/connectors/c8/c8-core/src/c8-runtime.ts",
      "packages/connectors/c8/c8-core/src/testing/index.ts",
      "packages/connectors/c8/c8-core/world/order.bpmn",
      "packages/connectors/engine/engine-core/src/model/root-causes.ts",
      "packages/core/http/src/oauth/client-credentials.ts",
      "packages/core/profile/src/index.ts",
      `${ADAPTER}/test/support/cluster-settings.json`,
      `${ADAPTER}/test/support/keycloak-realm.json`,
      // The files of c7-core the conformance rule names, which the CLI's bundle holds too.
      "packages/connectors/c7/c7-core/src/errors.ts",
      "packages/connectors/c7/c7-core/src/select.ts",
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      const read = scopes(file)
      assert.ok(read.includes("cli-camunda8") && read.includes("camunda8"), file)
    }
  })

  it("leaves the CLI's legs off for what only the conformance legs read, and the CLI's other tests", () => {
    for (const file of [
      // The conformance legs' own: the adapter, its other support, the server's wire.
      `${ADAPTER}/src/wire/camunda-wire.ts`,
      `${ADAPTER}/test/support/engine-container.ts`,
      `${ADAPTER}/test/c8-conformance.engine.test.ts`,
      `${CONNECTOR}/src/lib/core-adapter/c8-runtime.engine.test.ts`,
      `${CONNECTOR}/src/lib/engine/c8-connection.ts`,
      "packages/core/board/src/builder/board-builder.ts",
      "packages/core/screens/src/builder/process-screen.ts",
      "packages/core/widget-shell/src/testing/module-server.ts",
      // The CLI's Camunda 7 suites, its unit tests, a snapshot, the standalone bundle's config,
      // its README and what its bundle imports for Camunda 7 alone.
      `${CLI}/test/integration/cibseven.it.test.ts`,
      `${CLI}/test/integration/support/engines.ts`,
      `${CLI}/src/api/camunda8-rest/transport.test.ts`,
      `${CLI}/src/workflow/cluster-status.test.ts`,
      `${CLI}/src/cli/workflow/__snapshots__/help.test.ts.snap`,
      `${CLI}/tsdown.standalone.config.ts`,
      `${CLI}/README.md`,
      "packages/connectors/c7/c7-core/src/index.ts",
      "packages/core/migration-plan/src/index.ts",
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(!scopes(file).includes("cli-camunda8"), file)
    }
  })

  it("runs a change of the CLI's code with its checks and its own legs, never the conformance legs", () => {
    assert.deepEqual(scopes(`${CLI}/src/cli/program.ts`), ["cli", "cli-camunda8", "typescript"])
    assert.deepEqual(scopes(`${CLI}/test/integration/camunda8/cluster.ts`), [
      "cli",
      "cli-camunda8",
      "typescript",
    ])
  })
})
