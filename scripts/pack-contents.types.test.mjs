// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { packFindings, sourceEntryFindings } from "./pack-contents.mjs"
import { REPO_ROOT } from "./source-scan.mjs"
import { isNpmPublished, readWorkspace } from "./workspace-packages.mjs"

/**
 * No published entry hands a consumer's type checker TypeScript source (pack-contents.mjs,
 * sourceEntryFindings): the engine module's `./widgets` pointed tsc at its src/widgets, so a
 * starter that switched on noUncheckedIndexedAccess failed 24 times inside the package and
 * skipLibCheck could not help (finding 5 of the starter audit, 2026-12-10). The entry keeps its
 * source for the bundlers and names its declarations ahead of it.
 */

const WIDGETS_SOURCE = "./src/widgets/index.ts"
const WIDGETS_TYPES = "./dist/widgets-types/widgets/index.d.ts"

/** The finding for `key` and its source `target`. */
const finding = (key, target) =>
  `exports ${key}: a type checker reads ${target}, TypeScript source, under the consumer's ` +
  `flags, which skipLibCheck cannot skip: emit its declarations and name them in a "types" ` +
  `condition ahead of it`

/** The findings of a manifest exporting `widgets` at ./widgets beside a built root. */
const withWidgets = (widgets) =>
  sourceEntryFindings({
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./widgets": widgets,
    },
  })

describe("pack-contents: no entry hands a type checker TypeScript source", () => {
  it("passes a source entry whose declarations a types condition names ahead of it", () => {
    assert.deepEqual(withWidgets({ types: WIDGETS_TYPES, default: WIDGETS_SOURCE }), [])
    assert.deepEqual(withWidgets({ types: WIDGETS_TYPES, import: "./src/widgets/index.tsx" }), [])
  })

  it("fails the source alone, a types condition behind it and one that names source", () => {
    assert.deepEqual(withWidgets(WIDGETS_SOURCE), [finding("./widgets", WIDGETS_SOURCE)])
    // TypeScript takes the first condition it knows: `default` before `types` reads the source.
    assert.deepEqual(withWidgets({ default: WIDGETS_SOURCE, types: WIDGETS_TYPES }), [
      finding("./widgets", WIDGETS_SOURCE),
    ])
    assert.deepEqual(withWidgets({ types: "./src/widgets/types.ts" }), [
      finding("./widgets", "./src/widgets/types.ts"),
    ])
  })

  it("reads nested conditions, fallbacks and every TypeScript extension", () => {
    const nested = { import: { types: "./dist/x.d.mts", default: "./src/x.mts" } }
    assert.deepEqual(withWidgets(nested), [])
    assert.deepEqual(withWidgets({ node: ["./src/a.cts", "./dist/a.cjs"] }), [
      finding("./widgets", "./src/a.cts"),
    ])
    for (const target of ["./src/a.tsx", "./src/a.mts", "./src/food.ts"]) {
      assert.deepEqual(withWidgets(target), [finding("./widgets", target)], target)
    }
  })

  it("passes declarations, built modules, stylesheets and JSON, whatever they are named", () => {
    for (const target of [
      "./dist/a.d.ts",
      "./dist/a.d.mts",
      "./dist/a.js",
      "./src/theme.css",
      "./schema/x.schema.json",
      "./scripts/build-options.mjs",
    ]) {
      assert.deepEqual(withWidgets(target), [], target)
    }
    assert.deepEqual(withWidgets(null), [])
  })

  it("reads a manifest without subpaths, and one without an exports map by types, then main", () => {
    assert.deepEqual(sourceEntryFindings({ exports: WIDGETS_SOURCE }), [
      finding(".", WIDGETS_SOURCE),
    ])
    assert.deepEqual(
      sourceEntryFindings({ exports: { types: WIDGETS_TYPES, import: "./a.ts" } }),
      [],
    )
    assert.deepEqual(sourceEntryFindings({ main: "./src/index.ts" }), [
      finding(".", "./src/index.ts"),
    ])
    assert.deepEqual(
      sourceEntryFindings({ main: "./src/index.ts", types: "./dist/index.d.ts" }),
      [],
    )
    assert.deepEqual(sourceEntryFindings({ bin: { x: "./dist/x.js" } }), [])
  })

  it("fails a packed tarball whose entry hands out source", () => {
    const files = { "src/widgets/index.ts": "export const views = {}" }
    const pack = (widgets) =>
      packFindings({
        manifest: { name: "@miragon/pulse-x-connector", exports: { "./widgets": widgets } },
        files: Object.keys(files),
        read: (file) => files[file],
      })
    assert.deepEqual(pack(WIDGETS_SOURCE), [finding("./widgets", WIDGETS_SOURCE)])
  })

  it("holds every package the workspace publishes to npm", () => {
    const findings = readWorkspace(REPO_ROOT)
      .filter(({ manifest }) => isNpmPublished(manifest))
      .flatMap(({ manifest }) => sourceEntryFindings(manifest).map((f) => `${manifest.name} ${f}`))
    assert.deepEqual(findings, [])
  })
})
