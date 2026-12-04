// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { ESLint } from "eslint"
import picomatch from "picomatch"
import { STRICT_PACKAGES } from "../eslint.config.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * The budgets of every strict package (F95, #688), pinned against the REAL config: for each row of
 * STRICT_PACKAGES, probes of its shipped code and of its tests are asked for the effective setting
 * of every budget rule, and each must be an error at exactly what this file expects, so a budget
 * loosened, turned down to a warning, dropped or moved to another house in eslint.config.mjs turns
 * this red. The expected numbers live here, never read from the config: a table that loosened would
 * loosen its own test.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const eslint = new ESLint({ cwd: repoRoot })

const BUDGET_RULES = [
  "complexity",
  "max-depth",
  "max-params",
  "max-nested-callbacks",
  "max-lines",
  "max-lines-per-function",
  "max-statements",
  "pulse-backstop/complexity",
  "pulse-backstop/max-lines",
]

/** A line budget: comment lines skipped, unless `counted` (the editors' houses allow none). */
const lines = (max, counted = false) =>
  counted ? { max, skipBlankLines: true } : { max, skipBlankLines: true, skipComments: true }

/** Every budget rule off but the ones given. */
const only = (budgets) => ({
  ...Object.fromEntries(BUDGET_RULES.map((rule) => [rule, null])),
  ...budgets,
})

/** The domain budgets of shipped code. */
const domain = (counted = false) => ({
  complexity: 10,
  "max-depth": 3,
  "max-params": 4,
  "max-nested-callbacks": 3,
  "max-lines": lines(300, counted),
  "max-lines-per-function": lines(60, counted),
  "max-statements": 20,
})
/** The caps the growth packages had before (#688), which no baseline may suppress. */
const BACKSTOP = { "pulse-backstop/complexity": 15, "pulse-backstop/max-lines": lines(400) }
/** The editors' house rules: complexity, depth and parameters on every file, tests too. */
const EDITOR_HOUSE = { complexity: 10, "max-depth": 3, "max-params": 4 }

const SHIPPED = only(domain())
const GROWTH_SHIPPED = only({ ...domain(), ...BACKSTOP })
const EDITOR_SHIPPED = only(domain(true))
const CLI_TESTS = only({ ...EDITOR_HOUSE, "max-lines": lines(400) })
const GROWTH_TESTS = only({ complexity: 15, "max-lines": lines(400), ...BACKSTOP })
const TEST_TREE = only({ "max-lines": lines(400) })
const EDITOR_TESTS = only({ ...EDITOR_HOUSE, "max-lines": lines(400) })
const EDITOR_SUPPORT = only({ ...EDITOR_HOUSE, "max-lines": lines(300) })
const BLOCKS_TESTS = only({ complexity: 10, "max-lines": lines(300) })

/** A growth package: its src's shipped code, its colocated tests and test support, its test/. */
const growth = (dir) => ({
  house: "growth",
  probes: [
    [`${dir}/src/__probe__.ts`, GROWTH_SHIPPED],
    [`${dir}/src/deep/__probe__.tsx`, GROWTH_SHIPPED],
    [`${dir}/src/__probe__.test.tsx`, GROWTH_TESTS],
    [`${dir}/src/__probe__.test-support.ts`, GROWTH_TESTS],
    [`${dir}/src/test-support/__probe__.ts`, GROWTH_TESTS],
    [`${dir}/test/__probe__.test.ts`, TEST_TREE],
  ],
})
/** An editor-domain package: its src, its test files, its test support and its configs. */
const editorDomain = (dir) => ({
  house: "editor-domain",
  probes: [
    [`${dir}/src/__probe__.ts`, EDITOR_SHIPPED],
    [`${dir}/src/__probe__.mts`, EDITOR_SHIPPED],
    [`${dir}/src/deep/__probe__.tsx`, EDITOR_SHIPPED],
    [`${dir}/test/__probe__.test.ts`, EDITOR_TESTS],
    [`${dir}/test/support/__probe__.ts`, EDITOR_SUPPORT],
    [`${dir}/vitest.config.ts`, EDITOR_SUPPORT],
  ],
})

/** Every strict package, its house and what its probes keep: the list STRICT_PACKAGES must hold. */
const EXPECTED = {
  "apps/cli": {
    house: "cli",
    probes: [
      ["apps/cli/src/__probe__.ts", SHIPPED],
      ["apps/cli/scripts/__probe__.ts", SHIPPED],
      ["apps/cli/vitest.config.ts", SHIPPED],
      ["apps/cli/src/__probe__.test.ts", CLI_TESTS],
      ["apps/cli/test/support/__probe__.ts", CLI_TESTS],
    ],
  },
  "packages/connectors/c7/c7-core": {
    house: "cli",
    probes: [
      ["packages/connectors/c7/c7-core/src/__probe__.ts", SHIPPED],
      ["packages/connectors/c7/c7-core/src/testing/__probe__.ts", SHIPPED],
      ["packages/connectors/c7/c7-core/src/__probe__.test.ts", CLI_TESTS],
    ],
  },
  "packages/core/profile": {
    house: "cli",
    probes: [
      ["packages/core/profile/src/__probe__.ts", SHIPPED],
      ["packages/core/profile/test/__probe__.test.ts", CLI_TESTS],
    ],
  },
  "packages/core/http": {
    house: "cli",
    probes: [
      ["packages/core/http/src/__probe__.ts", SHIPPED],
      ["packages/core/http/src/testing/loopback/__probe__.ts", SHIPPED],
      ["packages/core/http/test/__probe__.ts", CLI_TESTS],
    ],
  },
  "packages/connectors/engine/engine-connector": growth(
    "packages/connectors/engine/engine-connector",
  ),
  "packages/core/widget-shell": growth("packages/core/widget-shell"),
  "packages/core/ui": growth("packages/core/ui"),
  "apps/web": growth("apps/web"),
  "packages/core/blocks": {
    house: "blocks",
    probes: [
      ["packages/core/blocks/src/__probe__.ts", SHIPPED],
      ["packages/core/blocks/src/board/__probe__.tsx", SHIPPED],
      // Its tests keep what they had: complexity 10 and 300 lines.
      ["packages/core/blocks/src/__probe__.test.tsx", BLOCKS_TESTS],
      ["packages/core/blocks/src/test-support/__probe__.ts", BLOCKS_TESTS],
    ],
  },
  "apps/vscode": {
    house: "editor",
    probes: [
      ["apps/vscode/src/host/__probe__.ts", EDITOR_SHIPPED],
      ["apps/vscode/sandbox/__probe__.mjs", EDITOR_SHIPPED],
      ["apps/vscode/test/smoke/__probe__.cjs", EDITOR_SHIPPED],
      ["apps/vscode/test/host/__probe__.test.ts", EDITOR_TESTS],
    ],
  },
  "apps/orca": {
    house: "editor",
    probes: [
      ["apps/orca/src/worker/__probe__.ts", EDITOR_SHIPPED],
      ["apps/orca/scripts/__probe__.mjs", EDITOR_SHIPPED],
      ["apps/orca/test/__probe__.test.ts", EDITOR_TESTS],
    ],
  },
  "packages/core/runtime-view": {
    house: "editor",
    probes: [
      ["packages/core/runtime-view/src/core/__probe__.ts", EDITOR_SHIPPED],
      ["packages/core/runtime-view/src/webview/__probe__.tsx", EDITOR_SHIPPED],
      ["packages/core/runtime-view/dev/__probe__.ts", EDITOR_SHIPPED],
      ["packages/core/runtime-view/test/webview/harness.tsx", EDITOR_SHIPPED],
      ["packages/core/runtime-view/test/core/__probe__.test.ts", EDITOR_TESTS],
      ["packages/core/runtime-view/test/webview/__probe__.test.tsx", EDITOR_TESTS],
    ],
  },
  "packages/connectors/*/*-adapter": {
    house: "editor",
    probes: [
      ["packages/connectors/c7/c7-adapter/src/__probe__.ts", EDITOR_SHIPPED],
      ["packages/connectors/billing/billing-adapter/src/__probe__.ts", EDITOR_SHIPPED],
      ["packages/connectors/c8/c8-adapter/test/__probe__.test.ts", EDITOR_TESTS],
    ],
  },
  "packages/connectors/engine/engine-core": editorDomain("packages/connectors/engine/engine-core"),
  "packages/core/board": editorDomain("packages/core/board"),
  "packages/core/migration-plan": editorDomain("packages/core/migration-plan"),
  "packages/core/screens": editorDomain("packages/core/screens"),
  "packages/connectors/c8/c8-core": editorDomain("packages/connectors/c8/c8-core"),
  scripts: {
    house: "scripts",
    probes: [
      ["scripts/__probe__.mjs", SHIPPED],
      [".dependency-cruiser.cjs", SHIPPED],
      ["scripts/__probe__.test.mjs", only({ complexity: 15, "max-lines": lines(400) })],
    ],
  },
}

/**
 * The first option of each budget rule's effective setting at `rel` (its number or object), null
 * unless the rule is an error: a warning fails no package's lint (their lint scripts allow
 * warnings), so a budget turned down to one counts as dropped. ESLint gives the severity as a
 * number.
 */
async function budgetsAt(rel) {
  const config = await eslint.calculateConfigForFile(path.join(repoRoot, rel))
  return Object.fromEntries(
    BUDGET_RULES.map((rule) => {
      const setting = config?.rules?.[rule]
      const error = Array.isArray(setting) && setting[0] === 2
      return [rule, error ? (setting[1] ?? null) : null]
    }),
  )
}

describe("every strict package keeps its budgets (STRICT_PACKAGES of eslint.config.mjs)", () => {
  it("names exactly the packages this file pins, each in its house", () => {
    assert.deepEqual(
      Object.fromEntries(STRICT_PACKAGES.map(({ dir, house }) => [dir, house])),
      Object.fromEntries(Object.entries(EXPECTED).map(([dir, { house }]) => [dir, house])),
    )
  })

  for (const [dir, { probes }] of Object.entries(EXPECTED)) {
    it(`${dir}: every budget of its shipped code and its tests`, async () => {
      for (const [rel, expected] of probes) {
        assert.deepEqual(await budgetsAt(rel), expected, rel)
      }
    })
  }

  it("probes every glob of every row, so a glob a row gains is pinned too", () => {
    const unprobed = STRICT_PACKAGES.flatMap((row) => {
      const probes = EXPECTED[row.dir]?.probes.map(([rel]) => rel) ?? []
      return Object.entries(row)
        .filter(([, value]) => Array.isArray(value))
        .flatMap(([, globs]) => globs)
        .filter((glob) => !probes.some((rel) => picomatch(glob, { dot: true })(rel)))
        .map((glob) => `${row.dir}: ${glob}`)
    })
    assert.deepEqual(unprobed, [])
  })
})

describe("every test tree outside a src holds a test file to 400 lines (F96, F102)", () => {
  const trees = readWorkspace(repoRoot)
    .flatMap(({ dir }) => ["test", "test-host"].map((tree) => `${dir}/${tree}`))
    .filter((tree) => fs.existsSync(path.join(repoRoot, tree)))

  it("finds the server's host simulation and the editors' trees among them", () => {
    for (const tree of ["apps/mcp-server/test-host", "apps/vscode/test", "apps/web/test"])
      assert.ok(trees.includes(tree), tree)
  })

  for (const tree of trees) {
    it(`${tree}: at most 400 lines a file`, async () => {
      for (const rel of [`${tree}/__probe__.test.ts`, `${tree}/deep/__probe__.tsx`]) {
        const budget = (await budgetsAt(rel))["max-lines"]
        const max = typeof budget === "object" && budget !== null && "max" in budget && budget.max
        assert.ok(typeof max === "number" && max <= 400, `${rel}: ${JSON.stringify(budget)}`)
      }
    })
  }
})
