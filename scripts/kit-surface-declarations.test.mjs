// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { EVERY_NAME } from "./kit-surface.mjs"
import { buildConfigsOf, emitDeclarations } from "./kit-surface-declarations.mjs"
import { readKitSurface } from "./kit-surface-reader.mjs"

/**
 * The kit surface's reader over a package's sources (scripts/kit-surface-declarations.mjs): what
 * its build would write now, never what a last build left in dist/. The planted package builds
 * with two tsc runs, as widget-shell does, and its dist/ holds a stale build.
 */

const dirs = /** @type {string[]} */ ([])
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
})

const COMPILER = {
  module: "ESNext",
  moduleResolution: "bundler",
  target: "ES2022",
  strict: true,
  declaration: true,
  skipLibCheck: true,
  types: [],
  outDir: "dist",
  rootDir: "src",
}

/** The planted package's files, by path. */
const FILES = {
  "package.json": JSON.stringify({
    name: "@fixture/source-kit",
    scripts: { build: "tsc && tsc -p tsconfig.view.json --noEmit false && node bundle.mjs" },
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./view": { types: "./dist/view/index.d.ts", import: "./dist/view/index.js" },
    },
  }),
  "tsconfig.json": JSON.stringify({
    compilerOptions: COMPILER,
    include: ["src"],
    exclude: ["src/view"],
  }),
  "tsconfig.view.json": JSON.stringify({
    extends: "./tsconfig.json",
    compilerOptions: { noEmit: true },
    include: ["src/view", "src/shared.ts"],
    exclude: [],
  }),
  "src/index.ts": [
    'export { type Shared, shared } from "./shared.js"',
    "export interface PanelProps { readonly title: string }",
    "export function Panel({ title }: PanelProps) {",
    '  return title.length > 3 ? "long" : title.length',
    "}",
  ].join("\n"),
  "src/shared.ts": "export interface Shared { readonly id: string }\nexport const shared = 1",
  "src/view/index.ts": 'export { shared as viewShared } from "../shared.js"',
  "dist/index.d.ts": "export declare const Stale: number;",
  // Every entry's: the reader reads them all for the types a signature names.
  "dist/view/index.d.ts": "export declare const StaleView: number;",
}

/** The planted package in a directory of its own. */
function plant() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-surface-source-"))
  dirs.push(dir)
  for (const [rel, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), `${text}\n`)
  }
  return dir
}

const LIST = { "@fixture/source-kit": { ".": EVERY_NAME, "./view": EVERY_NAME } }

describe("the kit surface read from a package's sources", () => {
  const dir = plant()
  const read = readKitSurface(dir, { surface: LIST, fromSource: true })

  it("reads what the sources declare now, never the stale build in dist/", () => {
    const root = read.surface.entries["@fixture/source-kit"] ?? {}
    assert.deepEqual(Object.keys(root), ["Panel", "PanelProps", "Shared", "shared"])
    assert.deepEqual(root.Panel, {
      declared: 'function Panel(__0: PanelProps): "long" | number',
    })
    const rootOnly = { "@fixture/source-kit": { ".": EVERY_NAME } }
    const stale = readKitSurface(dir, { surface: rootOnly, fromSource: false })
    assert.deepEqual(Object.keys(stale.surface.entries["@fixture/source-kit"] ?? {}), ["Stale"])
  })

  it("emits with every tsc run of the build, each with its config", () => {
    const view = read.surface.entries["@fixture/source-kit/view"] ?? {}
    assert.deepEqual(view, { viewShared: { declared: "const shared = 1" } })
    const written = emitDeclarations(dir, JSON.parse(FILES["package.json"]))
    const files = [...written.keys()].map((file) => path.relative(dir, file).split(path.sep))
    assert.deepEqual(files.map((parts) => parts.join("/")).toSorted(), [
      "dist/index.d.ts",
      "dist/shared.d.ts",
      "dist/view/index.d.ts",
    ])
    assert.equal(fs.readFileSync(path.join(dir, "dist/index.d.ts"), "utf8").includes("Stale"), true)
  })

  it("names an entry its build writes no declaration for", () => {
    const manifest = JSON.parse(FILES["package.json"])
    manifest.exports["./gone"] = { types: "./dist/gone.d.ts" }
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(manifest))
    const surface = { "@fixture/source-kit": { "./gone": EVERY_NAME } }
    assert.throws(
      () => readKitSurface(dir, { surface, fromSource: true }),
      /dist\/gone\.d\.ts: the package's build writes no such file/,
    )
  })
})

describe("the configs a build hands to tsc", () => {
  it("are each tsc run's -p or --project, else tsconfig.json, in their order", () => {
    const build = (/** @type {string} */ script) => buildConfigsOf({ scripts: { build: script } })
    assert.deepEqual(build("tsc"), ["tsconfig.json"])
    assert.deepEqual(build("tsc && tsc -p tsconfig.widgets.json --noEmit false && node x.mjs"), [
      "tsconfig.json",
      "tsconfig.widgets.json",
    ])
    assert.deepEqual(build("node gen.mjs && tsc --project tsconfig.build.json"), [
      "tsconfig.build.json",
    ])
  })

  it("refuse a build that runs no tsc, since its declarations cannot be emitted", () => {
    assert.throws(
      () => buildConfigsOf({ name: "@fixture/bundled", scripts: { build: "vite build" } }),
      /the build of @fixture\/bundled runs no tsc/,
    )
    assert.throws(() => buildConfigsOf({ name: "@fixture/none" }), /runs no tsc/)
  })
})
