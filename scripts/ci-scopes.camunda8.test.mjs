// @ts-check
import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { SCOPES, scopesFor } from "./ci-scopes.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * The camunda8 scope of scripts/ci-scopes.mjs, which starts the conformance legs of
 * engines-camunda8.yml (its job legs): plants that hold a Camunda 8 file in and a file outside it
 * out. ci-scopes.engine-connector.test.mjs holds the connector's files, ci-scopes.suites.test.mjs
 * what the suites import and read, ci-scopes.cli-camunda8.test.mjs the scope of the CLI's own legs.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const packages = readWorkspace(repoRoot)

/** @param {string[]} files */
const scopes = (...files) => [...scopesFor(files, packages)].sort()
/** @param {string} file @param {string} [scope] */
const inScope = (file, scope = "camunda8") => scopesFor([file], packages).has(scope)

const ADAPTER = "packages/connectors/c8/c8-adapter"
const CONNECTOR = "packages/connectors/engine/engine-connector"
const CLI = "apps/cli"

describe("the camunda8 scope", () => {
  it("is a scope of the changes job", () => {
    assert.ok(SCOPES.includes("camunda8"))
  })

  it("runs the Camunda 8 legs and lint:github for the legs' workflow", () => {
    assert.deepEqual(scopes(".github/workflows/engines-camunda8.yml"), [
      "camunda8",
      "cli-camunda8",
      "typescript",
      "vscode-camunda8",
    ])
    assert.ok(scopes(".github/workflows/ci.yml").includes("camunda8"))
    assert.ok(!scopes(".github/workflows/mutation-nightly.yml").includes("camunda8"))
  })

  it("turns the legs on for a Camunda 8 file: the suites, their support, the code they run", () => {
    for (const file of [
      `${ADAPTER}/test/c8-conformance.engine.test.ts`,
      `${ADAPTER}/test/support/engine-container.ts`,
      `${ADAPTER}/test/support/job-worker-tasks.ts`,
      `${ADAPTER}/test/support/cluster-settings.json`,
      `${ADAPTER}/test/support/keycloak-realm.json`,
      `${ADAPTER}/src/wire/camunda-wire.ts`,
      `${ADAPTER}/package.json`,
      `${ADAPTER}/vitest.engines.config.ts`,
      "packages/connectors/c8/c8-core/src/c8-runtime.ts",
      "packages/connectors/c8/c8-core/src/testing/board-engine.json",
      "packages/connectors/c8/c8-core/world/waits.bpmn",
      "packages/connectors/c8/c8-core/world/job-worker-task.bpmn",
      "packages/connectors/engine/engine-core/src/testing/conformance/laws/engine-laws.ts",
      "packages/core/http/src/oauth/client-credentials.ts",
      "packages/core/profile/src/index.ts",
      "packages/core/board/src/builder/board-builder.ts",
      "packages/core/screens/src/builder/process-screen.ts",
      "packages/core/widget-shell/src/testing/module-server.ts",
      // What a cluster's reads call of c7-core: dates, the bounded map, the selection and its reasons.
      "packages/connectors/c7/c7-core/src/dates.ts",
      "packages/connectors/c7/c7-core/src/util.ts",
      "packages/connectors/c7/c7-core/src/select.ts",
      "packages/connectors/c7/c7-core/src/errors.ts",
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(inScope(file), file)
    }
  })

  it("leaves them off for a file outside it: unit tests, Camunda 7, the editors, the CLI", () => {
    for (const file of [
      `${ADAPTER}/test/c8-board-numbers.test.ts`,
      `${ADAPTER}/test/wire/transport-cases.test.ts`,
      `${ADAPTER}/test/support/fake-camunda-rest.ts`,
      `${ADAPTER}/test/architecture/engine-config.test.ts`,
      `${ADAPTER}/scripts/c8.mjs`,
      `${ADAPTER}/README.md`,
      "packages/connectors/c8/c8-core/test/c8-runtime.test.ts",
      "packages/connectors/engine/engine-core/test/conformance-kit.test.ts",
      "packages/core/widget-shell/src/composed-server.ts",
      "packages/connectors/c7/c7-core/src/runtime/c7-runtime.ts",
      "packages/connectors/c7/c7-core/src/cause.ts",
      "packages/connectors/c7/c7-core/src/variable-change.ts",
      "packages/connectors/c7/c7-adapter/src/index.ts",
      "packages/core/runtime-view/src/core/index.ts",
      "apps/mcp-server/src/app.ts",
      "apps/vscode/src/host/extension.ts",
      "docs/vscode/camunda8.md",
      // The CLI, whose cluster suite runs in its own scope (ci-scopes.cli-camunda8.test.mjs).
      `${CLI}/test/integration/camunda8.it.test.ts`,
      `${CLI}/src/cli/program.ts`,
      `${CLI}/package.json`,
    ]) {
      assert.ok(existsSync(path.join(repoRoot, file)), file)
      assert.ok(!inScope(file), file)
    }
  })

  it("adds to every other rule a file matches: the transport runs both engine matrices", () => {
    for (const file of [
      "packages/core/http/src/http.ts",
      "packages/connectors/engine/engine-core/src/model/root-causes.ts",
      `${CONNECTOR}/src/lib/engine/engine-runtime.ts`,
    ]) {
      const read = scopes(file)
      assert.ok(read.includes("camunda8") && read.includes("mcp-engines"), file)
    }
  })

  it("leaves the Camunda 7 legs off for c8-core, which only the Camunda 8 legs run", () => {
    for (const file of [
      "packages/connectors/c8/c8-core/src/c8-runtime.ts",
      "packages/connectors/c8/c8-core/world/order.bpmn",
    ]) {
      assert.ok(inScope(file), file)
      assert.ok(!scopes(file).includes("mcp-engines"), file)
    }
  })
})
