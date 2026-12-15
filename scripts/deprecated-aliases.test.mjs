// @ts-check
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import ts from "typescript"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * The names the engine module's entries keep as deprecated aliases for one release, such as
 * `./widgets`' words of a failed read under their old names (owner decision 2026-12-12: pulse-ui's
 * `ReadFailure` is the one name of a failed read). Each stays for a customer's code and says in
 * its `@deprecated` what to use instead and the release it leaves in; the repository's own code
 * names it nowhere but at its declaration, so its removal breaks nothing here. ESLint's
 * no-deprecated would hold that only where strictTypeChecked runs, and the trees that import
 * `./widgets` still use deprecated names of the kit's, so this reads the identifiers of every
 * source git tracks: a string or a comment that names an alias is no use of it.
 */

const ENGINE_MODULE = "packages/connectors/engine/engine-connector"
const ENTRIES = [`${ENGINE_MODULE}/src/index.ts`, `${ENGINE_MODULE}/src/widgets/index.ts`]
const SOURCE = /\.(?:[cm]?[jt]s|[jt]sx)$/

/** @param {string} file */
function scriptKind(file) {
  if (file.endsWith(".tsx")) return ts.ScriptKind.TSX
  if (file.endsWith(".jsx")) return ts.ScriptKind.JSX
  return /\.[cm]?ts$/.test(file) ? ts.ScriptKind.TS : ts.ScriptKind.JS
}

/** @param {string} file @param {string} text */
const parse = (file, text) =>
  ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file))

/** @param {ts.Statement} statement */
const isExported = (statement) =>
  ts.canHaveModifiers(statement) &&
  (ts.getModifiers(statement) ?? []).some(({ kind }) => kind === ts.SyntaxKind.ExportKeyword)

/** @param {ts.Statement} statement @returns {ts.Node[]} */
const namesOf = (statement) =>
  ts.isVariableStatement(statement)
    ? statement.declarationList.declarations.map(({ name }) => name)
    : [/** @type {{ name?: ts.Node }} */ (statement).name].filter((name) => name !== undefined)

/**
 * The declarations a source exports with a `@deprecated` tag, by name, with the tag's text.
 * @param {string} file
 * @param {string} text
 * @returns {Map<string, string>}
 */
function deprecatedExports(file, text) {
  const found = new Map()
  for (const statement of parse(file, text).statements) {
    const tag = ts.getJSDocDeprecatedTag(statement)
    if (tag === undefined || !isExported(statement)) continue
    const comment = (ts.getTextOfJSDocComment(tag.comment) ?? "").replace(/\s+/g, " ").trim()
    for (const name of namesOf(statement)) if (ts.isIdentifier(name)) found.set(name.text, comment)
  }
  return found
}

/** Whether an identifier is the name its own declaration gives a value or a type. */
const isOwnName = (/** @type {ts.Identifier} */ node) =>
  (ts.isVariableDeclaration(node.parent) ||
    ts.isFunctionDeclaration(node.parent) ||
    ts.isTypeAliasDeclaration(node.parent) ||
    ts.isInterfaceDeclaration(node.parent)) &&
  node.parent.name === node

/**
 * Each identifier of a source that names one of `names`, as `file:line name`; in an entry
 * (`declares`) but the name its declaration gives itself.
 * @param {string} file
 * @param {string} text
 * @param {ReadonlySet<string>} names
 * @param {boolean} declares
 */
function usesIn(file, text, names, declares) {
  const source = parse(file, text)
  /** @type {string[]} */
  const uses = []
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (ts.isIdentifier(node) && names.has(node.text) && !(declares && isOwnName(node))) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
      uses.push(`${file}:${line + 1} ${node.text}`)
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return uses
}

const read = (/** @type {string} */ file) => fs.readFileSync(path.join(REPO_ROOT, file), "utf8")

/** Every alias of the engine module's entries, by name, with the text of its tag. */
const aliases = new Map(ENTRIES.flatMap((entry) => [...deprecatedExports(entry, read(entry))]))

/** Every source git tracks or would add. */
const sources = () =>
  execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter((file) => SOURCE.test(file) && fs.existsSync(path.join(REPO_ROOT, file)))

describe("the engine module's deprecated aliases", () => {
  it("are the old words of a failed read, each naming what to use and the release it leaves in", () => {
    assert.deepEqual([...aliases.keys()].sort(), ["HealthFailure", "healthFailureOf"])
    for (const [name, text] of aliases) {
      assert.match(text, /^Use `\w+`/, name)
      assert.match(text, /Leaves `[./\w-]+` in \d+\.\d+\.\d+\.$/, name)
    }
  })

  it("are named by no source of the repository but at their declaration", () => {
    const names = new Set(aliases.keys())
    const uses = sources().flatMap((file) => {
      const text = read(file)
      if (![...names].some((name) => text.includes(name))) return []
      return usesIn(file, text, names, ENTRIES.includes(file))
    })
    assert.deepEqual(uses, [])
  })

  it("count an import, a call, a type and a re-export as a use, never a string or a comment", () => {
    const names = new Set(["healthFailureOf", "HealthFailure"])
    const planted = [
      'import { healthFailureOf, type HealthFailure } from "@miragon/pulse-engine-connector/widgets"',
      "// healthFailureOf reads the error",
      "const failure: HealthFailure | null = healthFailureOf(error)",
      'const entry = widgets["healthFailureOf"]',
      'export { healthFailureOf } from "./index.js"',
    ].join("\n")
    assert.deepEqual(usesIn("planted.ts", planted, names, false), [
      "planted.ts:1 healthFailureOf",
      "planted.ts:1 HealthFailure",
      "planted.ts:3 HealthFailure",
      "planted.ts:3 healthFailureOf",
      "planted.ts:5 healthFailureOf",
    ])
  })

  it("read an entry's own declaration of one as no use, and its tag as its text", () => {
    const names = new Set(["healthFailureOf"])
    const entry = [
      "/** @deprecated Use `readFailureOf`. Leaves `./widgets` in 9.9.9. */",
      "export const healthFailureOf = readFailureOf",
      "const own = healthFailureOf",
    ].join("\n")
    assert.deepEqual(usesIn("entry.ts", entry, names, true), ["entry.ts:3 healthFailureOf"])
    assert.deepEqual(
      [...deprecatedExports("entry.ts", entry)],
      [["healthFailureOf", "Use `readFailureOf`. Leaves `./widgets` in 9.9.9."]],
    )
  })
})
