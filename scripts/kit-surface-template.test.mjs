// @ts-check
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import ts from "typescript"
import { EVERY_NAME, importFindings, KIT_OUTSIDE, KIT_SURFACE } from "./kit-surface.mjs"
import { REPO_ROOT } from "./source-scan.mjs"
import { readWorkspace } from "./workspace-packages.mjs"

/**
 * The kit surface's lists against what the kit packages export and what a customer's first page
 * imports (K1 of #768): every entry of pulse-ui and widget-shell is in the kit or named out with
 * its reason, and every name the Claude artifact template imports from them is held by a golden or
 * comes from an entry named out. A copy of the template is a customer's page, so a name it imports
 * that no golden holds could be renamed in a release that never marked it deprecated.
 */

const TEMPLATE = "templates/claude-artifact"
const CODE = /\.(?:[cm]?[jt]sx?)$/

/**
 * The names `node` takes from its module: "*" for a namespace, an `export *` or a dynamic import.
 * @param {ts.ImportDeclaration | ts.ExportDeclaration} node
 * @returns {string[] | "*"}
 */
function namesOf(node) {
  if (ts.isExportDeclaration(node)) {
    const clause = node.exportClause
    if (clause === undefined || ts.isNamespaceExport(clause)) return "*"
    return clause.elements.map((each) => (each.propertyName ?? each.name).text)
  }
  const clause = node.importClause
  if (clause === undefined) return []
  const named = clause.namedBindings
  if (named !== undefined && ts.isNamespaceImport(named)) return "*"
  return [
    ...(clause.name === undefined ? [] : ["default"]),
    ...(named?.elements.map((each) => (each.propertyName ?? each.name).text) ?? []),
  ]
}

/**
 * Every import of a module by name in `text`: declarations, re-exports, `import("x").T` types and
 * dynamic imports.
 * @param {string} file
 * @param {string} text
 */
function importsOf(file, text) {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  /** @type {{ file: string, specifier: string, names: string[] | "*" }[]} */
  const found = []
  /** @param {ts.Node} node */
  const visit = (node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier !== undefined &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      found.push({ file, specifier: node.moduleSpecifier.text, names: namesOf(node) })
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      const { literal } = node.argument
      const first = node.qualifier && ts.isIdentifier(node.qualifier) ? node.qualifier.text : "*"
      if (ts.isStringLiteral(literal)) found.push({ file, specifier: literal.text, names: [first] })
    }
    if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const [argument] = node.arguments
      if (argument && ts.isStringLiteral(argument))
        found.push({ file, specifier: argument.text, names: "*" })
    }
    ts.forEachChild(node, visit)
  }
  visit(source)
  return found
}

/** The template's code files, tracked or new, repo-relative. */
function templateFiles() {
  const listed = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", TEMPLATE],
    { cwd: REPO_ROOT, encoding: "utf8" },
  )
  return listed
    .split("\0")
    .filter((rel) => CODE.test(rel) && fs.existsSync(path.join(REPO_ROOT, rel)))
}

describe("the kit packages' entries", () => {
  const manifests = new Map(
    readWorkspace(REPO_ROOT).map(({ manifest }) => [manifest.name, manifest]),
  )

  it("are each in the kit surface or named out with a reason, never both whole", () => {
    for (const [name, part] of Object.entries(KIT_SURFACE)) {
      const exports = manifests.get(name)?.exports ?? {}
      const typed = Object.keys(exports).filter((entry) => exports[entry]?.types !== undefined)
      const outside = KIT_OUTSIDE[name] ?? {}
      for (const entry of typed) {
        const listed = part[entry]
        const reason = outside[entry]
        assert.ok(listed !== undefined || reason !== undefined, `${name} ${entry}: in or out?`)
        if (listed === EVERY_NAME) assert.equal(reason, undefined, `${name} ${entry} is whole`)
        else assert.ok(reason, `${name} ${entry}: say why the rest of it stays out`)
      }
      for (const entry of Object.keys(outside))
        assert.ok(typed.includes(entry), `${name} exports no types at ${entry}`)
    }
  })
})

describe("the names a Claude artifact imports from the kit packages", () => {
  it("are each held by a golden, or come from an entry named out", () => {
    const files = templateFiles()
    assert.ok(files.length > 10, `${TEMPLATE} has its code`)
    const imports = files.flatMap((rel) =>
      importsOf(rel, fs.readFileSync(path.join(REPO_ROOT, rel), "utf8")),
    )
    assert.ok(imports.some(({ specifier }) => specifier === "@miragon/pulse-widget-shell/widgets"))
    assert.deepEqual(importFindings(imports), [])
  })

  it("fail a name of an entry the kit lists in part, and an entry nobody decided", () => {
    const surface = { "@fixture/kit": { ".": EVERY_NAME, "./half": ["mount"] } }
    const outside = { "@fixture/kit": { "./half": "the chat's", "./words": "Pulse's" } }
    const at = (/** @type {string} */ specifier, /** @type {string[] | "*"} */ names) => ({
      file: "src/page.tsx",
      specifier,
      names,
    })
    const findings = importFindings(
      [
        at("@fixture/kit", ["Panel"]),
        at("@fixture/kit/half", ["mount", "chatOnly"]),
        at("@fixture/kit/half", "*"),
        at("@fixture/kit/words", ["TERMS"]),
        at("@fixture/kit/new", ["Fresh"]),
        at("@fixture/kit/theme.css", []),
        at("react", ["useState"]),
      ],
      surface,
      outside,
    )
    assert.deepEqual(findings, [
      "src/page.tsx: chatOnly from @fixture/kit/half: the kit lists this entry in part; list a page's name in KIT_SURFACE, or keep the page off the rest (the chat's)",
      "src/page.tsx: * from @fixture/kit/half: the kit lists this entry in part; list a page's name in KIT_SURFACE, or keep the page off the rest (the chat's)",
      "src/page.tsx: Fresh from @fixture/kit/new: the entry is in neither KIT_SURFACE nor KIT_OUTSIDE; decide which",
    ])
  })

  it("are read from every kind of import and re-export", () => {
    const text = [
      'import Default, { a as b, type C } from "m1"',
      'import * as all from "m2"',
      'import "m3.css"',
      'export { d } from "m4"',
      'export * from "m5"',
      'type T = import("m6").Named<string>',
      'const lazy = () => import("m7")',
    ].join("\n")
    assert.deepEqual(
      importsOf("x.ts", text).map(({ specifier, names }) => [specifier, names]),
      [
        ["m1", ["default", "a", "C"]],
        ["m2", "*"],
        ["m3.css", []],
        ["m4", ["d"]],
        ["m5", "*"],
        ["m6", ["Named"]],
        ["m7", "*"],
      ],
    )
  })
})
