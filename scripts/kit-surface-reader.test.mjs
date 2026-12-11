// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, describe, it } from "node:test"
import { EVERY_NAME } from "./kit-surface.mjs"
import {
  kitSurfaceDrift,
  readKitSurface,
  readUnexportedTypes,
  renderKitSurface,
} from "./kit-surface-reader.mjs"

/**
 * The reader of the kit surface over a planted package: its built declarations as tsc writes them,
 * an entry the kit holds whole and one it lists in part, a re-export of another package's name.
 */

const dirs = /** @type {string[]} */ ([])
after(() => {
  for (const dir of dirs) fs.rmSync(dir, { recursive: true, force: true })
})

/** The planted package's files, by path. */
const FILES = {
  "package.json": JSON.stringify({
    name: "@fixture/kit",
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./part": { types: "./dist/part.d.ts", import: "./dist/part.js" },
    },
  }),
  "dist/index.d.ts": [
    'export { Panel, type PanelProps } from "./panel.js";',
    'import { Panel } from "./panel.js";',
    "/** @deprecated Use `Panel`. */",
    "export declare const OldPanel: typeof Panel;",
    "/** @deprecated Use `Panel`",
    " * too. */",
    'export { Panel as OlderPanel } from "./panel.js";',
    'export { External } from "ext";',
    'export type Mixed = "b" | number | (() => "z" | "y") | "a";',
  ].join("\n"),
  "dist/panel.d.ts": [
    'import type { Hidden } from "./hidden.js";',
    "/** The panel. */",
    'export declare function Panel({ title, wide, }: PanelProps): import("./jsx.js").Element;',
    "export interface PanelProps {",
    "    /** Its title. */",
    "    title: string;",
    "    hidden?: Hidden;",
    "}",
  ].join("\n"),
  "dist/hidden.d.ts": [
    "interface Deeper { readonly depth: number }",
    "export interface Hidden { deep: Deeper }",
    "export {};",
  ].join("\n"),
  "dist/jsx.d.ts": "export interface Element { kind: string }",
  "dist/part.d.ts": [
    "export interface Options { a: number }",
    "export interface Listed { options: Options }",
    "export declare const leftOut: number;",
  ].join("\n"),
  "node_modules/ext/package.json": JSON.stringify({ name: "ext", types: "index.d.ts" }),
  "node_modules/ext/index.d.ts": "export declare class External { x: number }",
}

/** The planted package in a directory of its own. */
function plant() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-surface-"))
  dirs.push(dir)
  for (const [rel, text] of Object.entries(FILES)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), `${text}\n`)
  }
  return dir
}

const LIST = { "@fixture/kit": { ".": EVERY_NAME, "./part": ["Gone", "Listed"] } }

describe("the kit surface's reader", () => {
  const dir = plant()
  const read = readKitSurface(dir, { surface: LIST })
  const root = read.surface.entries["@fixture/kit"] ?? {}

  it("prints each declaration on one line, without comments, export or declare", () => {
    assert.deepEqual(root.PanelProps, {
      declared: "interface PanelProps { title: string; hidden?: Hidden; }",
    })
  })

  it("reads a destructured parameter as its index and a build file's type by its name", () => {
    assert.deepEqual(root.Panel, { declared: "function Panel(__0: PanelProps): Element" })
  })

  it("reads @deprecated on a declaration and on the export that names it", () => {
    assert.deepEqual(root.OldPanel, {
      declared: "const OldPanel: typeof Panel",
      deprecated: "Use `Panel`.",
    })
    assert.deepEqual(root.OlderPanel, {
      declared: "function Panel(__0: PanelProps): Element",
      deprecated: "Use `Panel` too.",
    })
  })

  it("lists a union's members in code-unit order, whatever order the emitter wrote", () => {
    assert.deepEqual(root.Mixed, {
      declared: 'type Mixed = "a" | "b" | (() => "y" | "z") | number',
    })
  })

  it("reads another package's name as the re-export it is", () => {
    assert.deepEqual(root.External, { declared: 'export { External } from "ext"' })
  })

  it("holds the package's own declarations the kit's types reach, transitively", () => {
    assert.deepEqual(read.surface.reached, {
      Deeper: { declared: "interface Deeper { readonly depth: number; }" },
      Element: { declared: "interface Element { kind: string; }" },
      Hidden: { declared: "interface Hidden { deep: Deeper; }" },
    })
  })

  it("holds a listed entry's listed names, and names what its list misses or lacks", () => {
    assert.deepEqual(Object.keys(read.surface.entries["@fixture/kit/part"] ?? {}), ["Listed"])
    assert.deepEqual(read.unlisted, ["@fixture/kit/part: Options (named by Listed)"])
    assert.deepEqual(read.missing, ["@fixture/kit/part: Gone"])
  })

  it("sorts every name and writes no path of the machine", () => {
    assert.deepEqual(Object.keys(root), [
      "External",
      "Mixed",
      "OldPanel",
      "OlderPanel",
      "Panel",
      "PanelProps",
    ])
    assert.equal(renderKitSurface(read.surface).includes(dir), false)
    assert.deepEqual(
      readKitSurface(dir, { surface: LIST }),
      read,
      "the same declarations read the same",
    )
  })

  it("refuses a package the list does not name, and one not built", () => {
    assert.throws(
      () => readKitSurface(dir, { surface: {} }),
      /the kit surface lists no entry of @fixture\/kit/,
    )
    fs.rmSync(path.join(dir, "dist/part.d.ts"))
    assert.throws(() => readKitSurface(dir, { surface: LIST }), /build the package first/)
  })
})

describe("a golden's drift", () => {
  const read = readKitSurface(plant(), { surface: LIST })
  const text = renderKitSurface(read.surface)
  const edited = (/** @type {(golden: any) => void} */ edit) => {
    const golden = JSON.parse(text)
    edit(golden)
    return `${JSON.stringify(golden, null, 2)}\n`
  }

  it("is none for the text golden:update writes", () => {
    assert.deepEqual(kitSurfaceDrift(text, read.surface), [])
  })

  it("names each name new, gone or changed, in its entry and among the reached", () => {
    const stale = edited((golden) => {
      delete golden.entries["@fixture/kit"].Panel
      golden.entries["@fixture/kit"].Retired = { declared: "const Retired: number" }
      golden.entries["@fixture/kit/part"].Listed.declared = "interface Listed { }"
      golden.entries["@fixture/kit"].OldPanel = { declared: "const OldPanel: typeof Panel" }
      golden.reached.Hidden.declared = "interface Hidden { }"
    })
    assert.deepEqual(kitSurfaceDrift(stale, read.surface), [
      "@fixture/kit: OldPanel changed",
      "@fixture/kit: Panel is new",
      "@fixture/kit: Retired is gone",
      "@fixture/kit/part: Listed changed",
      "reached: Hidden changed",
    ])
  })

  it("names a text the writer would not write, and one that does not parse", () => {
    const reformatted = JSON.stringify(read.surface, null, 4)
    assert.deepEqual(kitSurfaceDrift(reformatted, read.surface), [
      "the golden's text is not the one golden:update writes",
    ])
    assert.deepEqual(kitSurfaceDrift("{ nope", read.surface), ["the golden does not parse as JSON"])
  })
})

/**
 * A planted package whose signatures name types of its own: one exported by an entry the kit
 * leaves out, an interface and an alias no entry exports, one only those name, a value by `typeof`.
 */
const NAMING = {
  "package.json": JSON.stringify({
    name: "@fixture/types",
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./more": { types: "./dist/more.d.ts", import: "./dist/more.js" },
      "./style.css": "./src/style.css",
    },
  }),
  "dist/index.d.ts": [
    'import type { Shared } from "./more.js";',
    "interface Deeper { depth: number }",
    "interface Hidden { deep: Deeper }",
    'type Inlined = "x" | "y";',
    "declare function helper(): void;",
    "export declare function show(hidden: Hidden, shared: Shared, inlined: Inlined): void;",
    "export declare const run: typeof helper;",
    // As tsc writes it: without it, a declaration file exports every declaration in it.
    "export {};",
  ].join("\n"),
  "dist/more.d.ts": "export interface Shared { s: string }",
}

describe("the types a signature names that no entry exports", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-surface-"))
  dirs.push(dir)
  for (const [rel, text] of Object.entries(NAMING)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), `${text}\n`)
  }
  const surface = { "@fixture/types": { ".": EVERY_NAME } }
  const readWith = (/** @type {Record<string, string>} */ listed) =>
    readKitSurface(dir, { surface, unexportedTypes: { "@fixture/types": listed } }).unexported

  it("names each type a declaration names itself, read over every entry, not the kit's alone", () => {
    // `Shared` is exported by `./more`, which the kit leaves out; `Deeper` only `Hidden` names,
    // and `helper` is a value.
    const found = readWith({})
    assert.deepEqual(
      found.map((finding) => finding.replace(/: no entry exports it,.*/, "")),
      ["Hidden (named by @fixture/types: show)", "Inlined (named by @fixture/types: show)"],
    )
    assert.match(found[0] ?? "", /Export it from the entry whose declaration names it, or list it/)
  })

  it("passes a listed type, and names a listed one no signature names unexported", () => {
    const found = readWith({ Hidden: "a reason", Inlined: "a reason", Shared: "a reason" })
    assert.deepEqual(found, [
      "Shared is listed in UNEXPORTED_TYPES (scripts/kit-surface.mjs), but an entry exports it now or no signature names it: take it off the list",
    ])
  })

  it("reads them alone of a package the kit lists no entry of, as the kit's reader does", () => {
    // The engine module's way (scripts/unexported-types.test.mjs): no surface names its entries.
    const listed = { Hidden: "a reason", Shared: "a reason" }
    const alone = readUnexportedTypes(dir, { unexportedTypes: { "@fixture/types": listed } })
    assert.deepEqual(alone, readWith(listed))
    assert.match(alone[0] ?? "", /^Inlined \(named by @fixture\/types: show\): no entry exports/)
    assert.match(alone[1] ?? "", /^Shared is listed in UNEXPORTED_TYPES/)
  })
})

describe("kit-surface-reader.d.mts", () => {
  it("declares exactly the module's exports, which each package's golden test imports", async () => {
    const declarations = fs.readFileSync(
      new URL("./kit-surface-reader.d.mts", import.meta.url),
      "utf8",
    )
    const declared = [...declarations.matchAll(/^export declare (?:function|const) (\w+)/gm)].map(
      ([, name]) => name,
    )
    const module = await import("./kit-surface-reader.mjs")
    assert.deepEqual(declared.toSorted(), Object.keys(module).toSorted())
  })
})
