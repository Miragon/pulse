#!/usr/bin/env node
// @ts-check
import { writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import ts from "typescript"

/**
 * Records the first release a page without a build runs from (K8 of #768): the names its three
 * browser modules export, read from the modules jsDelivr serves, into
 * apps/mcp-server/test/fixtures/build-free-since.json, to which the MCP server's build-free test
 * (apps/mcp-server/test/artifact-build-free.test.ts) holds the samples of the pulse-artifact skill,
 * the docs page and the READMEs of pulse-ui and widget-shell. Run it by hand when that release
 * moves, `node scripts/record-build-free-since.mjs 0.35.0`; no gate runs it, since none reads a
 * CDN.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const FIXTURE = "apps/mcp-server/test/fixtures/build-free-since.json"
const CDN = "https://cdn.jsdelivr.net/npm"

/** The browser modules of a page without a build, each with the package that ships it. */
export const BUILD_FREE_MODULES = {
  "pulse-ui.js": "@miragon/pulse-ui",
  "pulse-ui-css.js": "@miragon/pulse-ui",
  "claude-artifact.js": "@miragon/pulse-widget-shell",
}

/**
 * The names an `export { … }` or `export * as ns` statement exports. One that passes on every name
 * of another module (`export * from`) fails: those names are the other module's.
 * @param {ts.ExportDeclaration} statement
 * @param {string} file
 * @returns {string[]}
 */
function declaredExports(statement, file) {
  const clause = statement.exportClause
  if (clause === undefined) {
    throw new Error(`${file}: \`export * from\` passes on another module's names: record by hand`)
  }
  if (ts.isNamespaceExport(clause)) return [clause.name.text]
  return clause.elements.map((element) => element.name.text)
}

/**
 * The names `statement` exports: none for a statement that exports nothing.
 * @param {ts.Statement} statement
 * @param {string} file
 * @returns {string[]}
 */
function statementExports(statement, file) {
  if (ts.isExportDeclaration(statement)) return declaredExports(statement, file)
  if (ts.isExportAssignment(statement)) return ["default"]
  const modifiers = (ts.canHaveModifiers(statement) && ts.getModifiers(statement)) || []
  const kinds = modifiers.map((modifier) => modifier.kind)
  if (!kinds.includes(ts.SyntaxKind.ExportKeyword)) return []
  if (kinds.includes(ts.SyntaxKind.DefaultKeyword)) return ["default"]
  const declared = ts.isVariableStatement(statement)
    ? statement.declarationList.declarations.map((declaration) => declaration.name)
    : [/** @type {{ name?: ts.Node }} */ (statement).name]
  return declared.map((name) => {
    if (name !== undefined && ts.isIdentifier(name)) return name.text
    throw new Error(`${file}: an export this reader cannot name, at ${statement.pos}`)
  })
}

/**
 * The names an ES module's `source` exports, sorted, by the module's own statements (pure).
 * @param {string} source
 * @param {string} file
 * @returns {string[]}
 */
export function exportedNames(source, file) {
  const module = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false, ts.ScriptKind.JS)
  const names = module.statements.flatMap((statement) => statementExports(statement, file))
  return [...new Set(names)].sort()
}

/**
 * What the browser modules of `version` export, as jsDelivr serves them; a module the release
 * does not ship fails.
 * @param {string} version
 * @param {(url: string) => Promise<{ ok: boolean, status: number, text(): Promise<string> }>} get
 */
export async function recordRelease(version, get = fetch) {
  const modules = await Promise.all(
    Object.entries(BUILD_FREE_MODULES).map(async ([file, pkg]) => {
      const url = `${CDN}/${pkg}@${version}/dist/browser/${file}`
      const response = await get(url)
      if (!response.ok) {
        throw new Error(`${url}: ${response.status}, ${pkg} ${version} ships no ${file}`)
      }
      return [file, { package: pkg, exports: exportedNames(await response.text(), file) }]
    }),
  )
  return { version, modules: Object.fromEntries(modules) }
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (isMain) {
  const version = process.argv[2] ?? ""
  if (!/^\d+\.\d+\.\d+$/.test(version)) {
    console.error("usage: node scripts/record-build-free-since.mjs <x.y.z>, the release to record")
    process.exit(2)
  }
  const release = await recordRelease(version)
  writeFileSync(path.join(ROOT, FIXTURE), `${JSON.stringify(release, null, 2)}\n`)
  const counts = Object.entries(release.modules).map(([file, { exports }]) => {
    return `${file} ${exports.length}`
  })
  console.log(`${FIXTURE}: ${version}, names exported: ${counts.join(", ")}`)
}
