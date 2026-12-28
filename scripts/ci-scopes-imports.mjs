// @ts-check
/**
 * What a TypeScript file of the repository imports, as source files, for the scope tests of the
 * engine legs (ci-scopes.camunda8.test.mjs walks the suites by it, ci-scopes.imports.test.mjs the
 * shipped code a scope names).
 */
import { readFileSync } from "node:fs"
import path from "node:path"

/** @typedef {{ root: string, packages: { dir: string, manifest: any }[] }} Workspace */

/** The specifiers a file imports for their values: `import type` and `export type` stay out. */
function valueImports(/** @type {string} */ source) {
  /** @type {string[]} */
  const specifiers = []
  const statement = /^(?:import|export)\b([\s\S]*?)\bfrom\s+"([^"]+)"|^import\s+"([^"]+)"/gm
  for (const [, clause = "", from, bare] of source.matchAll(statement)) {
    if (bare !== undefined) specifiers.push(bare)
    else if (!/^\s*type\b/.test(clause)) specifiers.push(String(from))
  }
  return specifiers
}

/**
 * A workspace import's source file: its export's dist path mapped onto src.
 * @param {Workspace} workspace
 * @param {string} specifier
 */
function workspaceSource({ packages }, specifier) {
  const match = /^(@miragon\/pulse-[\w-]+)(\/.*)?$/.exec(specifier)
  const owner = match && packages.find(({ manifest }) => manifest.name === match[1])
  if (!owner || !match) return undefined
  const exported = owner.manifest.exports?.[`.${match[2] ?? ""}`]
  const target = typeof exported === "string" ? exported : exported?.import
  return path.join(owner.dir, target.replace(/^\.\/dist\//, "./src/").replace(/\.js$/, ".ts"))
}

/**
 * The source files `file` imports for their values, a workspace package by the entry it names.
 * @param {Workspace} workspace
 * @param {string} file
 * @returns {string[]}
 */
export function importedFiles(workspace, file) {
  const source = readFileSync(path.join(workspace.root, file), "utf8")
  return valueImports(source).flatMap((specifier) => {
    const target = specifier.startsWith(".")
      ? path.join(path.dirname(file), specifier).replace(/\.js$/, ".ts")
      : workspaceSource(workspace, specifier)
    return target === undefined ? [] : [target]
  })
}
