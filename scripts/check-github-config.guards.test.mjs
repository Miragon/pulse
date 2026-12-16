// @ts-check
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import ts from "typescript"
import { parse } from "yaml"
import {
  ALWAYS_ON_GUARDS,
  alwaysOnTests,
  checkAlwaysOnGuards,
} from "./check-github-config-guards.mjs"
import { CI_WORKFLOW } from "./check-github-config.mjs"
import { scopesFor } from "./ci-scopes.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * checkAlwaysOnGuards over the repository's ci.yml, and the plants that leave a guard over the
 * Markdown to the TypeScript job alone: its file dropped from the always-on step, the step or a
 * step its if asks after (the Node 24 setup, the install) put into a scope or allowed to fail, or
 * its job run only on success. And ALWAYS_ON_GUARDS against the guards that read Markdown
 * (MARKDOWN_READERS): each that reads a file outside the TypeScript scope is in the list, and no
 * guard of the list reads its files in a describe callback, while a suite is built
 * (buildTimeCalls).
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const CI = readFileSync(path.join(ROOT, CI_WORKFLOW), "utf8")
const TABLES = "scripts/markdown-tables.test.mjs"
const PACKAGES = readWorkspace(ROOT)

const ARTIFACT_TEXTS = [
  "apps/mcp-server/skills/pulse-artifact/SKILL.md",
  "docs/mcp/claude-artifacts.md",
  "templates/claude-artifact/README.md",
]
const C8_ADAPTER_README = "packages/connectors/c8/c8-adapter/README.md"

/**
 * The repository's guards (scripts/*.test.mjs) that read Markdown or ask whether a file of it
 * exists, each with Markdown files it reads; one that reads every tracked Markdown file names the
 * root's agent file. Left out: check-package-scripts.test.mjs, whose case over the
 * repository's files is the check `pnpm lint:package-scripts` runs on every pull request, and the
 * guards that read every tracked file but judge only code (root-incident-rule, trace-secrets) or
 * only paths (check-package-naming). This test asks that each file of the rows exists, so its own
 * row in MARKDOWN_READERS names them all.
 */
const READERS = {
  "scripts/docs-refs.test.mjs": ["CLAUDE.md", "templates/composed-server/README.md"],
  "scripts/old-names.test.mjs": ["CLAUDE.md"],
  "scripts/camunda8-scope.test.mjs": ["CLAUDE.md"],
  "scripts/camunda8-scope.writes.test.mjs": ["CLAUDE.md", "docs/mcp/camunda8.md"],
  "scripts/verification-claims.test.mjs": ["CLAUDE.md"],
  "scripts/markdown-tables.test.mjs": ["CLAUDE.md"],
  "scripts/docs-sidebar.test.mjs": ["docs/kit/charts.md", "docs/mcp/boards.md"],
  "scripts/engine-core-admission.test.mjs": ["packages/connectors/engine/engine-core/README.md"],
  "scripts/ci-scopes.camunda8.test.mjs": [C8_ADAPTER_README, "docs/vscode/camunda8.md"],
  "scripts/ci-scopes.cli-camunda8.test.mjs": ["apps/cli/README.md"],
  "scripts/ci-scopes.vscode-camunda7.test.mjs": [
    "apps/vscode/README.md",
    "docs/vscode/installation.md",
  ],
  "scripts/ci-scopes.vscode-camunda8.test.mjs": [
    "apps/vscode/README.md",
    C8_ADAPTER_README,
    "docs/vscode/camunda8.md",
  ],
  "scripts/check-github-config.test.mjs": ARTIFACT_TEXTS,
  "scripts/check-github-config.build-free.test.mjs": ARTIFACT_TEXTS,
  "scripts/error-path-goldens.test.mjs": [
    "apps/mcp-server/test/__golden__/error-paths/README.md",
    "apps/mcp-server/test/__golden__/error-paths-c8/README.md",
    "apps/cli/test/__golden__/error-paths/README.md",
    "packages/connectors/c7/c7-adapter/test/__golden__/error-paths/README.md",
    "packages/connectors/c8/c8-adapter/test/__golden__/error-paths/README.md",
  ],
  "scripts/local-env.test.mjs": ["docs/mcp/developer.md"],
}
const MARKDOWN_READERS = {
  ...READERS,
  "scripts/check-github-config.guards.test.mjs": [...new Set(Object.values(READERS).flat())],
}

/** Whether a change of `file` alone skips the TypeScript job. @param {string} file */
const outsideTypescript = (file) => !scopesFor([file], PACKAGES).has("typescript")

/** The errors of ci.yml changed by `edit`, one per line. @param {(ci: any) => void} edit */
const errorsOf = (edit) => {
  const ci = parse(CI)
  edit(ci)
  return checkAlwaysOnGuards(ci).join("\n")
}
/** The always-on step of the quality job. @param {any} ci */
const guardStep = (ci) =>
  ci.jobs.quality.steps.find((/** @type {any} */ step) =>
    String(step.name ?? "").startsWith("Repo-wide guards"),
  )

/** The calls node:test registers a suite with (SUITES), and a test or a hook (LATER). */
const SUITES = new Set(["describe", "suite"])
const LATER = new Set(["it", "test", "before", "after", "beforeEach", "afterEach"])
/** Calls that read nothing and throw on no file: a constant's entries, a Map, a Set. */
const PURE = new Set(["Object.entries", "Object.keys", "Object.values", "Map", "Set"])

/** The name a call is made by, `describe` for `describe.skip(…)` too. @param {ts.Expression} at */
const rootName = (at) =>
  ts.isPropertyAccessExpression(at) ? rootName(at.expression) : at.getText()

/** The callee of a call, its spaces dropped. @param {ts.CallExpression | ts.NewExpression} call */
const calleeOf = (call) => call.expression.getText().replace(/\s+/g, "")

/**
 * The calls of `text` (a guard, `file`) that run while a suite is built: in a describe callback,
 * outside its tests, its hooks and the functions it declares, each as `file:line: callee`. Node 22,
 * a local run on .nvmrc, prints a throw there as not ok and still exits 0, so a guard that reads a
 * file there passes it when the file is gone (CI runs the guards on Node 24, which fails); a throw
 * in a test, a hook or the module fails the run on either.
 * @param {string} file
 * @param {string} text
 * @returns {string[]}
 */
function buildTimeCalls(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS)
  /** @type {string[]} */
  const found = []
  /** @param {ts.CallExpression | ts.NewExpression} call */
  const record = (call) => {
    const callee = calleeOf(call)
    if (PURE.has(callee)) return
    const { line } = source.getLineAndCharacterOfPosition(call.getStart())
    found.push(`${file}:${line + 1}: ${callee.length > 60 ? `${callee.slice(0, 60)}…` : callee}`)
  }
  /** @param {ts.Node} node @param {boolean} building */
  const visit = (node, building) => {
    const call = ts.isCallExpression(node) || ts.isNewExpression(node) ? node : undefined
    const name = call && rootName(call.expression)
    if (ts.isFunctionLike(node)) {
      ts.forEachChild(node, (child) => visit(child, false))
    } else if (call && name && (SUITES.has(name) || LATER.has(name))) {
      for (const argument of call.arguments ?? []) {
        if (!ts.isFunctionLike(argument)) visit(argument, building)
        else if (SUITES.has(name)) ts.forEachChild(argument, (child) => visit(child, true))
      }
    } else {
      if (building && call) record(call)
      ts.forEachChild(node, (child) => visit(child, building))
    }
  }
  visit(source, false)
  return found
}

describe("checkAlwaysOnGuards: the guards over Markdown run on every pull request", () => {
  it("passes the repository's ci.yml, which runs every guard in its always-on step", () => {
    assert.deepEqual(checkAlwaysOnGuards(parse(CI)), [])
    assert.ok(ALWAYS_ON_GUARDS.every((guard) => alwaysOnTests(parse(CI)).has(guard)))
  })

  it("holds the guards to a change of Markdown that runs no scope (CLAUDE.md, a README)", () => {
    for (const file of ["CLAUDE.md", "templates/composed-server/README.md"]) {
      assert.deepEqual([...scopesFor([file], PACKAGES)], [], file)
    }
  })

  it("lists every guard that reads Markdown outside the TypeScript scope", () => {
    const left = Object.entries(MARKDOWN_READERS)
      .filter(([guard]) => !ALWAYS_ON_GUARDS.includes(guard))
      .flatMap(([guard, files]) =>
        files.filter(outsideTypescript).map((file) => `${guard}: ${file}`),
      )
    assert.deepEqual(left, [], "a change of only this Markdown skips the guard: list it")
  })

  it("knows why each always-on guard is listed, by files of the tree", () => {
    assert.deepEqual(
      ALWAYS_ON_GUARDS.filter((guard) => !Object.hasOwn(MARKDOWN_READERS, guard)),
      [],
    )
    for (const [guard, files] of Object.entries(MARKDOWN_READERS)) {
      for (const file of [guard, ...files]) assert.ok(existsSync(path.join(ROOT, file)), file)
    }
  })

  it("names a guard the always-on step drops", () => {
    const errors = errorsOf((ci) => {
      const step = guardStep(ci)
      step.run = step.run.replace(` ${TABLES}`, "")
    })
    assert.match(errors, /no step runs scripts\/markdown-tables\.test\.mjs on every pull request/)
    assert.doesNotMatch(errors, /docs-refs/)
  })

  it("counts no step in a scope, none that continues on an error, none of a job on success", () => {
    for (const edit of [
      (/** @type {any} */ ci) => (guardStep(ci).if = "needs.changes.outputs.typescript == 'true'"),
      (/** @type {any} */ ci) => (guardStep(ci)["continue-on-error"] = true),
      (/** @type {any} */ ci) => delete ci.jobs.quality.if,
    ]) {
      assert.match(errorsOf(edit), /no step runs scripts\/markdown-tables\.test\.mjs/)
    }
  })

  it("counts no step after one in a scope, one that continues on an error or one not there", () => {
    const scope = "needs.changes.outputs.typescript == 'true'"
    const scoped = "${{ !cancelled() && " + scope + " && steps.install.outcome == 'success' }}"
    /** @param {any} ci @param {string} id @returns {any} */
    const stepOf = (ci, id) => ci.jobs.quality.steps.find((/** @type {any} */ s) => s.id === id)
    assert.match(guardStep(parse(CI)).if, /steps\.node-24\.outcome == 'success'/)
    for (const edit of [
      (/** @type {any} */ ci) => (stepOf(ci, "node-24").if = scoped),
      (/** @type {any} */ ci) => (stepOf(ci, "node-24")["continue-on-error"] = true),
      (/** @type {any} */ ci) => (stepOf(ci, "install").if = scope),
      (/** @type {any} */ ci) => (stepOf(ci, "node-24").id = "node-next"),
    ]) {
      assert.match(errorsOf(edit), /no step runs scripts\/markdown-tables\.test\.mjs/)
    }
  })
})

describe("the always-on guards read nothing in a describe callback, while a suite is built", () => {
  it("call nothing in a describe callback but a Map, a Set or a constant's entries", () => {
    const found = ALWAYS_ON_GUARDS.flatMap((guard) =>
      buildTimeCalls(guard, readFileSync(path.join(ROOT, guard), "utf8")),
    )
    assert.deepEqual(found, [], "move each call into an it or a before hook of its describe")
  })

  it("finds a call in a describe callback and a nested one, none in a test, a hook or a function", () => {
    const text = [
      'const top = readFileSync("CLAUDE.md")',
      'describe("a", () => {',
      '  const text = readFileSync("README.md")',
      "  const pure = new Map(Object.entries({ a: 1 }))",
      "  const later = () => readFileSync(text)",
      "  before(() => readFileSync(later()))",
      '  describe.skip("b", () => {',
      "    for (const page of pages()) it(`reads ${page}`, () => readFileSync(page))",
      "  })",
      "})",
    ].join("\n")
    assert.deepEqual(buildTimeCalls("x.test.mjs", text), [
      "x.test.mjs:3: readFileSync",
      "x.test.mjs:8: pages",
    ])
  })
})
