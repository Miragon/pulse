// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import { builtinModules } from "node:module"
import os from "node:os"
import path from "node:path"
import { afterEach, describe, it } from "node:test"
import { candidates, moduleSpecifiers, relativeSpecifiers } from "./pack-contents.mjs"
import { REPO_ROOT } from "./source-scan.mjs"
import { publishedLibraries } from "./workspace-packages.mjs"

/**
 * A published library's declarations import only what its manifest makes the consumer install,
 * as its shipped source does (published-imports.test.mjs reads src/). A declaration names a type
 * by the package that declares it, which the source need not import where the type is inferred
 * (a hook that returns widget-shell's `useToolQuery` names TanStack Query), and a consumer's type
 * checker finds an undeclared package only where an installer hoists it. What counts is what that
 * checker loads: the declarations each entry names (a `types` condition, a declaration beside a
 * JS target, the manifest's `types`) and those they import, never a shipped declaration no entry
 * reaches (the engine module's `./widgets` ships the declarations of its entry's whole source
 * graph, and a consumer's checker loads a few of them). Reads each library's built dist
 * (`pnpm build` runs first, as for the CLI's bundle there).
 */

const DECLARATION = /\.d\.[cm]?ts$/

/** The package a specifier names; undefined for a relative path and a Node built-in. */
function packageOf(spec) {
  if (spec.startsWith(".") || spec.startsWith("node:") || builtinModules.includes(spec)) {
    return undefined
  }
  return spec
    .split("/")
    .slice(0, spec.startsWith("@") ? 2 : 1)
    .join("/")
}

/** Every string target of an exports value, whatever its conditions. */
const targetsOf = (value) =>
  typeof value === "string"
    ? [value]
    : value === null || typeof value !== "object"
      ? []
      : Object.values(value).flatMap(targetsOf)

/**
 * The declarations a manifest's entries name, relative to the package: a target that is one, the
 * one beside a JS target (TypeScript's lookup without a `types` condition), the manifest's `types`.
 */
function entryDeclarations(manifest) {
  const targets = [...targetsOf(manifest.exports ?? {}), manifest.types, manifest.typings]
  const declarations = targets
    .filter((target) => typeof target === "string")
    .map((target) => target.replace(/\.([cm]?)js$/, ".d.$1ts"))
    .filter((target) => DECLARATION.test(target))
    .map((target) => path.posix.normalize(target))
  return [...new Set(declarations)].sort()
}

/** The declarations under `dir` a consumer's checker loads: the entries' and what they import. */
function reachedDeclarations(dir, manifest) {
  const exists = (file) => fs.existsSync(path.join(dir, file))
  const reached = new Set()
  const queue = entryDeclarations(manifest).filter(exists)
  for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
    if (reached.has(file)) continue
    reached.add(file)
    const text = fs.readFileSync(path.join(dir, file), "utf8")
    for (const spec of relativeSpecifiers(file, text)) {
      const next = candidates(file, spec).find(exists)
      if (next !== undefined) queue.push(next)
    }
  }
  return [...reached].sort()
}

/** Each `file: package` the declarations a consumer loads from `dir` import without declaring it. */
function undeclaredInDeclarations(dir, manifest) {
  const declared = new Set([
    manifest.name,
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
  ])
  const missing = entryDeclarations(manifest).filter((file) => !fs.existsSync(path.join(dir, file)))
  if (missing.length > 0) return missing.map((file) => `${file}: missing, run pnpm build first`)
  const found = reachedDeclarations(dir, manifest).flatMap((file) =>
    moduleSpecifiers(file, fs.readFileSync(path.join(dir, file), "utf8"))
      .map(packageOf)
      .filter((name) => name !== undefined && !declared.has(name))
      .map((name) => `${file}: ${name}`),
  )
  return [...new Set(found)].sort()
}

describe("published libraries declare what their declarations import", () => {
  const roots = []
  afterEach(() => {
    for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
  })

  /** A library directory from a { relPath: text } map. */
  function library(files) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "published-declarations-"))
    roots.push(root)
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
      fs.writeFileSync(path.join(root, rel), text)
    }
    return root
  }

  const MANIFEST = {
    name: "@miragon/pulse-x-connector",
    types: "dist/index.d.ts",
    exports: {
      ".": { types: "./dist/index.d.ts", import: "./dist/index.js" },
      "./widgets": { types: "./dist/widgets-types/widgets/index.d.ts", default: "./src/w.ts" },
      "./plain": "./dist/plain.js",
    },
    dependencies: { "@miragon/pulse-http": "workspace:*" },
    peerDependencies: { react: "^19.2.0", "@tanstack/react-query": "^5.103.2" },
  }

  const WIDGETS = {
    "dist/index.d.ts": "export {}",
    "dist/widgets-types/widgets/index.d.ts": 'export * from "./query.js"',
    "dist/widgets-types/widgets/query.d.ts": [
      'export declare const q: import("@tanstack/react-query").UseQueryResult<1>',
      'import type { Mock } from "@vitest/spy"',
    ].join("\n"),
    // Shipped, but no entry reaches it: a consumer's checker never loads it.
    "dist/widgets-types/widgets/health.d.ts": 'import type { X } from "undeclared-unreached"',
    "dist/plain.d.ts": 'export * from "./plain/index.js"',
  }

  it("passes its dependencies, its peers, itself, relative paths and Node built-ins", () => {
    const dir = library({
      "dist/index.d.ts": [
        'import type { Http } from "@miragon/pulse-http/oauth"',
        'export * from "./tools/index.js"',
        'import type { Server } from "node:http"',
        'import type { Readable } from "stream"',
        'export declare const a: import("react").ReactNode',
        'export declare const c: import("@miragon/pulse-x-connector/widgets").Views',
      ].join("\n"),
      "dist/tools/index.d.ts": 'export declare const b: import("react").ReactNode',
      "dist/widgets-types/widgets/index.d.ts": "export {}",
      "dist/plain.d.ts": "export {}",
    })
    assert.deepEqual(undeclaredInDeclarations(dir, MANIFEST), [])
  })

  it("fails an undeclared import of a declaration an entry reaches, never of one none reaches", () => {
    const dir = library({
      ...WIDGETS,
      "dist/plain/index.d.ts": 'export declare const p: import("undeclared-beside-js").P',
    })
    const { peerDependencies, ...withoutPeers } = MANIFEST
    assert.deepEqual(undeclaredInDeclarations(dir, { ...withoutPeers, peerDependencies: {} }), [
      "dist/plain/index.d.ts: undeclared-beside-js",
      "dist/widgets-types/widgets/query.d.ts: @tanstack/react-query",
      "dist/widgets-types/widgets/query.d.ts: @vitest/spy",
    ])
    assert.deepEqual(undeclaredInDeclarations(dir, { ...MANIFEST, peerDependencies }), [
      "dist/plain/index.d.ts: undeclared-beside-js",
      "dist/widgets-types/widgets/query.d.ts: @vitest/spy",
    ])
  })

  it("names the build a library without its entries' declarations needs", () => {
    assert.deepEqual(undeclaredInDeclarations(library({ "src/index.ts": "" }), MANIFEST), [
      "dist/index.d.ts: missing, run pnpm build first",
      "dist/plain.d.ts: missing, run pnpm build first",
      "dist/widgets-types/widgets/index.d.ts: missing, run pnpm build first",
    ])
  })

  for (const { dir, manifest } of publishedLibraries(REPO_ROOT)) {
    it(`${manifest.name}'s declarations import only what it declares`, () => {
      assert.deepEqual(undeclaredInDeclarations(path.join(REPO_ROOT, dir), manifest), [])
    })
  }
})
