// @ts-check
/**
 * The reader of the kit surface (K1 of #768, scripts/kit-surface.mjs): every name of a package's
 * kit entries with its declared type, read from the package's built declarations (the `types` of
 * its exports) by the TypeScript compiler, for the golden its test/kit-surface.test.ts holds.
 *
 * A name's `declared` text is its declarations as dist/ declares them, printed without comments,
 * `export` or `declare`, on one line: a destructured parameter reads `__<index>` (its pattern is
 * the implementation's), a type the emitter wrote as `import("./x.js").T` reads `T`, so neither a
 * file of the build nor a path of the machine reaches the golden, and a union lists its members in
 * code-unit order, since the emitter's order follows the program's files. A name another package
 * declares reads as the re-export it is. `deprecated` holds the text of a `@deprecated` tag on its
 * declaration or on the export that names it. With `fromSource` the declarations are the ones the
 * package's build would write now (scripts/kit-surface-declarations.mjs), never a last build's.
 *
 * `reached` holds the package's own declarations the kit's types name that no kit name is (a props
 * type no entry exports, say), with their declared text, so a change to one shows in the golden
 * too; an entry the kit lists in part must list every name of it those types name (`unlisted`).
 */
/**
 * Its declarations, which the TypeScript of each package's golden test reads: knip resolves their
 * imports of this module to it, never to the declaration file, and sees them used through this
 * namespace; scripts/kit-surface-reader.test.mjs holds the declarations to the module's exports.
 * @import * as Declarations from "./kit-surface-reader.d.mts"
 */
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"
import { EVERY_NAME, KIT_SURFACE, KIT_SURFACE_GOLDEN } from "./kit-surface.mjs"
import { emitDeclarations, hostOver } from "./kit-surface-declarations.mjs"

export { KIT_SURFACE_GOLDEN }

const COMMENT =
  "The kit surface (K1 of #768): every name a customer's page builds on, with its declared type from the built declarations (scripts/kit-surface.mjs lists the entries, scripts/kit-surface-reader.mjs reads them). Written by the package's golden:update, never by hand; lint:ratchets lets a name leave only after a release whose golden marks it deprecated."

const COMPILER_OPTIONS = {
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX,
  noEmit: true,
  skipLibCheck: true,
  types: [],
}

const printer = ts.createPrinter({ removeComments: true, omitTrailingSemicolon: true })

/** Code-unit order, the same on every machine. @param {string} a @param {string} b */
const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** The name of the package a file belongs to: the nearest package.json with a name. */
function packageNameOf(file, cache = new Map()) {
  let dir = path.dirname(file)
  const seen = []
  while (!cache.has(dir)) {
    seen.push(dir)
    const manifest = path.join(dir, "package.json")
    const name = fs.existsSync(manifest)
      ? JSON.parse(fs.readFileSync(manifest, "utf8")).name
      : undefined
    const up = path.dirname(dir)
    if (typeof name === "string" || up === dir) cache.set(dir, typeof name === "string" ? name : "")
    else dir = up
  }
  for (const each of seen) cache.set(each, cache.get(dir))
  return cache.get(dir)
}

/**
 * A declaration's node with what the golden leaves out taken out (the module header says what).
 * @param {ts.TransformationContext} context
 */
const normalize = (context) => {
  /** @param {ts.Node} node @returns {ts.Node} */
  const visit = (node) =>
    renamedPattern(node, visit) ??
    bareImportType(node, visit) ??
    sortedUnion(node, visit) ??
    ts.visitEachChild(withoutLeftOut(node), visit, context)
  return (/** @type {ts.Node} */ node) => ts.visitNode(node, visit)
}

/**
 * A destructured parameter as `__<index>`: its pattern is the implementation's, not its type.
 * @param {ts.Node} node
 * @param {(node: ts.Node) => ts.Node} visit
 */
function renamedPattern(node, visit) {
  if (!ts.isParameter(node) || ts.isIdentifier(node.name)) return undefined
  const index = /** @type {ts.SignatureDeclaration} */ (node.parent).parameters.indexOf(node)
  const type = node.type && /** @type {ts.TypeNode} */ (ts.visitNode(node.type, visit))
  const { modifiers, dotDotDotToken, questionToken } = node
  const name = ts.factory.createIdentifier(`__${index}`)
  return ts.factory.updateParameterDeclaration(
    node,
    modifiers,
    dotDotDotToken,
    name,
    questionToken,
    type,
    undefined,
  )
}

/**
 * `import("./x.js").T` as `T`: the file the emitter named is the build's, not the type's.
 * @param {ts.Node} node
 * @param {(node: ts.Node) => ts.Node} visit
 */
function bareImportType(node, visit) {
  if (!ts.isImportTypeNode(node) || node.qualifier === undefined || node.isTypeOf) return undefined
  const { argument } = node
  const relative =
    ts.isLiteralTypeNode(argument) &&
    ts.isStringLiteral(argument.literal) &&
    /^\.\.?\//.test(argument.literal.text)
  if (!relative) return undefined
  const args = node.typeArguments?.map(
    (arg) => /** @type {ts.TypeNode} */ (ts.visitNode(arg, visit)),
  )
  return ts.factory.createTypeReferenceNode(node.qualifier, args)
}

/**
 * A union with its members in code-unit order of their text: the emitter writes an inferred union
 * in the order the checker met its members, which follows the program's files, not the type.
 * @param {ts.Node} node
 * @param {(node: ts.Node) => ts.Node} visit
 */
function sortedUnion(node, visit) {
  if (!ts.isUnionTypeNode(node)) return undefined
  const source = node.getSourceFile()
  const members = node.types.map((type) => {
    const visited = /** @type {ts.TypeNode} */ (ts.visitNode(type, visit))
    return { visited, text: printer.printNode(ts.EmitHint.Unspecified, visited, source) }
  })
  const sorted = members.sort((a, b) => byCode(a.text, b.text)).map(({ visited }) => visited)
  return ts.factory.updateUnionTypeNode(node, ts.factory.createNodeArray(sorted))
}

const LEFT_OUT = new Set([
  ts.SyntaxKind.ExportKeyword,
  ts.SyntaxKind.DeclareKeyword,
  ts.SyntaxKind.DefaultKeyword,
])

/** A node without `export`, `declare` and `default`. @param {ts.Node} node */
function withoutLeftOut(node) {
  if (!ts.canHaveModifiers(node) || !node.modifiers?.some((m) => LEFT_OUT.has(m.kind))) return node
  const kept = node.modifiers.filter((m) => ts.isModifier(m) && !LEFT_OUT.has(m.kind))
  return ts.factory.replaceModifiers(node, /** @type {ts.Modifier[]} */ (kept))
}

/** A declaration as the golden reads it: one line, the module header says what is left out. */
function declarationText(declaration) {
  const [node] = ts.transform(declaration, [normalize]).transformed
  const text = printer.printNode(ts.EmitHint.Unspecified, node, declaration.getSourceFile())
  const line = text.replace(/\n\s*/g, " ")
  if (!ts.isVariableDeclaration(declaration)) return line
  const flags = declaration.parent.flags
  return `${flags & ts.NodeFlags.Const ? "const" : flags & ts.NodeFlags.Let ? "let" : "var"} ${line}`
}

/** The `@deprecated` text on a node, undefined without the tag. @param {ts.Node} node */
function deprecatedText(node) {
  const tag =
    ts.getJSDocDeprecatedTag(node) ??
    (ts.isExportSpecifier(node) ? ts.getJSDocDeprecatedTag(node.parent.parent) : undefined)
  if (tag === undefined) return undefined
  return (ts.getTextOfJSDocComment(tag.comment) ?? "").replace(/\s+/g, " ").trim()
}

/** The symbol an export names, its alias chain followed, and the deprecation on the way. */
function resolveExport(checker, symbol) {
  let current = symbol
  let deprecated
  for (;;) {
    for (const declaration of current.declarations ?? []) deprecated ??= deprecatedText(declaration)
    if (!(current.flags & ts.SymbolFlags.Alias)) return { target: current, deprecated }
    current = checker.getImmediateAliasedSymbol(current) ?? checker.getAliasedSymbol(current)
  }
}

/** The symbols the type nodes under `node` name, aliases followed. */
function namedSymbols(checker, node) {
  const found = new Set()
  /** @param {ts.Node} child */
  const visit = (child) => {
    const name = referencedName(child)
    let symbol = name && checker.getSymbolAtLocation(ts.isQualifiedName(name) ? name.right : name)
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol)
    if (symbol && !(symbol.flags & ts.SymbolFlags.TypeParameter)) found.add(symbol)
    ts.forEachChild(child, visit)
  }
  ts.forEachChild(node, visit)
  return found
}

/** The name a type node refers to, if it refers to one. @param {ts.Node} node */
function referencedName(node) {
  if (ts.isTypeReferenceNode(node)) return node.typeName
  if (ts.isTypeQueryNode(node)) return node.exprName
  if (ts.isImportTypeNode(node)) return node.qualifier
  if (ts.isExpressionWithTypeArguments(node)) {
    const { expression } = node
    if (ts.isIdentifier(expression)) return expression
    if (ts.isPropertyAccessExpression(expression)) return expression.name
  }
  return undefined
}

/**
 * The kit part of the package at `packageDir` as its golden holds it, read from its declarations
 * by what `surface` (KIT_SURFACE by default) lists for its name: the ones its build would write
 * now with `fromSource`, its dist/ on disk without.
 * Returns `{ surface, unlisted, missing }`: the golden's object, each `entry: name (named by …)`
 * an entry the kit lists in part exports and its kit names' types name without the list naming it,
 * and each listed name its entry lacks.
 * @param {string} packageDir
 * @param {{ surface?: Readonly<Record<string, Readonly<Record<string, string | readonly string[]>>>>, fromSource?: boolean }} [options]
 */
export function readKitSurface(packageDir, { surface = KIT_SURFACE, fromSource = false } = {}) {
  const manifest = JSON.parse(fs.readFileSync(path.join(packageDir, "package.json"), "utf8"))
  const part = surface[manifest.name]
  if (part === undefined) throw new Error(`the kit surface lists no entry of ${manifest.name}`)
  const dist = path.resolve(packageDir, "dist")
  const entries = Object.keys(part)
    .sort(byCode)
    .map((entry) => ({
      entry,
      file: path.resolve(packageDir, typesOf(manifest, entry)),
      listed: part[entry],
    }))
  const host = fromSource
    ? hostOver(COMPILER_OPTIONS, dist, emitDeclarations(packageDir, manifest))
    : undefined
  const program = ts.createProgram(
    entries.map(({ file }) => file),
    COMPILER_OPTIONS,
    host,
  )
  const checker = program.getTypeChecker()
  const context = { checker, own: manifest.name, packages: new Map(), dist, fromSource }
  const read = entries.map((entry) => readEntry(context, program, entry))
  const targets = new Set(read.flatMap(({ kept }) => kept.map(({ target }) => target)))
  const reach = reachFrom(
    context,
    [...targets].filter((symbol) => isOwn(context, symbol)),
    targets,
  )
  return {
    surface: {
      $comment: COMMENT,
      entries: Object.fromEntries(read.map(({ specifier, names }) => [specifier, names])),
      reached: reachedRecord(context, reach, read),
    },
    unlisted: unlistedOf(reach, read),
    missing: read.flatMap(({ specifier, missing }) =>
      missing.map((name) => `${specifier}: ${name}`),
    ),
  }
}

/** The declaration file of `entry` (its exports' `types`). */
function typesOf(manifest, entry) {
  const types = manifest.exports?.[entry]?.types
  if (typeof types !== "string") throw new Error(`${manifest.name} exports no types at ${entry}`)
  return types
}

/** One entry: its kit names with their record, the names it exports that the kit leaves out. */
function readEntry(context, program, { entry, file, listed }) {
  const { checker, own } = context
  const source = program.getSourceFile(file)
  if (source === undefined)
    throw new Error(
      `cannot read ${file}: ${context.fromSource ? "the package's build writes no such file" : "build the package first"}`,
    )
  const moduleSymbol = checker.getSymbolAtLocation(source)
  const exported = moduleSymbol === undefined ? [] : checker.getExportsOfModule(moduleSymbol)
  const all = exported.map((symbol) => ({ name: symbol.name, ...resolveExport(checker, symbol) }))
  const inKit =
    listed === EVERY_NAME ? () => true : (/** @type {string} */ name) => listed.includes(name)
  const kept = all.filter(({ name }) => inKit(name)).sort((a, b) => byCode(a.name, b.name))
  const names = Object.fromEntries(kept.map((each) => [each.name, nameRecord(context, each)]))
  const missing = listed === EVERY_NAME ? [] : listed.filter((name) => !Object.hasOwn(names, name))
  return {
    specifier: entry === "." ? own : `${own}${entry.slice(1)}`,
    names,
    kept,
    left: all.filter(({ name }) => !inKit(name)),
    missing: [...missing].sort(byCode),
  }
}

/** A name's record: its declared text (or the re-export it is) and its deprecation. */
function nameRecord(context, { name, target, deprecated }) {
  const declarations = target.declarations ?? []
  const origin =
    declarations[0] && packageNameOf(declarations[0].getSourceFile().fileName, context.packages)
  const declared =
    origin === context.own
      ? declarations.map(declarationText).join("; ")
      : `export { ${target.name === name ? name : `${target.name} as ${name}`} } from "${origin}"`
  return deprecated === undefined ? { declared } : { declared, deprecated }
}

/**
 * The package's own symbols the kit's declarations name, transitively, that are no kit name, each
 * with the symbol that names it first.
 */
function reachFrom(context, start, targets) {
  const reached = new Map()
  const queue = [...start]
  while (queue.length > 0) {
    const symbol = /** @type {ts.Symbol} */ (queue.shift())
    const named = (symbol.declarations ?? []).flatMap((declaration) => [
      ...namedSymbols(context.checker, declaration),
    ])
    for (const next of named.filter((each) => !targets.has(each) && isOwn(context, each))) {
      if (reached.has(next)) continue
      reached.set(next, symbol)
      queue.push(next)
    }
  }
  return reached
}

/** Whether the package itself declares `symbol` (not a module, not another package). */
function isOwn(context, symbol) {
  const declaration = symbol.declarations?.[0]
  if (declaration === undefined || ts.isSourceFile(declaration)) return false
  return packageNameOf(declaration.getSourceFile().fileName, context.packages) === context.own
}

/** The reached declarations by name (with their module where two share one), sorted. */
function reachedRecord(context, reach, read) {
  const leftOut = new Set(read.flatMap(({ left }) => left.map(({ target }) => target)))
  const symbols = [...reach.keys()].filter((symbol) => !leftOut.has(symbol))
  const keyOf = (symbol) => {
    const shared = symbols.filter((other) => other.name === symbol.name).length > 1
    const file = symbol.declarations[0].getSourceFile().fileName
    const module = path
      .relative(context.dist, file)
      .split(path.sep)
      .join("/")
      .replace(/\.d\.ts$/, "")
    return shared ? `${symbol.name} (${module})` : symbol.name
  }
  const records = symbols.map((symbol) => [
    keyOf(symbol),
    { declared: symbol.declarations.map(declarationText).join("; ") },
  ])
  return Object.fromEntries(records.sort(([a], [b]) => byCode(a, b)))
}

/** Each name a partly listed entry exports and leaves out that the kit's types name, and who does. */
function unlistedOf(reach, read) {
  return read.flatMap(({ specifier, left }) =>
    left
      .filter(({ target }) => reach.has(target))
      .map(({ name, target }) => `${specifier}: ${name} (named by ${reach.get(target).name})`)
      .sort(byCode),
  )
}

/** The golden's text for `surface`: JSON, two spaces, as golden:update writes it. */
export const renderKitSurface = (surface) => `${JSON.stringify(surface, null, 2)}\n`

/**
 * What differs between a golden's text and the surface read now, by name: each name new, gone or
 * changed in its entry or among the reached, then a text the writer would not write.
 * @param {string} goldenText
 * @param {{ entries: Record<string, object>, reached: object }} surface
 * @returns {string[]}
 */
export function kitSurfaceDrift(goldenText, surface) {
  let golden
  try {
    golden = JSON.parse(goldenText)
  } catch {
    return ["the golden does not parse as JSON"]
  }
  const findings = [
    ...[...new Set([...Object.keys(golden.entries ?? {}), ...Object.keys(surface.entries)])]
      .sort(byCode)
      .flatMap((specifier) =>
        recordDrift(specifier, golden.entries?.[specifier] ?? {}, surface.entries[specifier] ?? {}),
      ),
    ...recordDrift("reached", golden.reached ?? {}, surface.reached),
  ]
  if (findings.length === 0 && goldenText !== renderKitSurface(surface))
    findings.push("the golden's text is not the one golden:update writes")
  return findings
}

/** `<group>: <name> is new | is gone | changed` for each name two records hold differently. */
function recordDrift(group, before, after) {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .sort(byCode)
    .flatMap((name) => {
      if (!Object.hasOwn(after, name)) return [`${group}: ${name} is gone`]
      if (!Object.hasOwn(before, name)) return [`${group}: ${name} is new`]
      return JSON.stringify(before[name]) === JSON.stringify(after[name])
        ? []
        : [`${group}: ${name} changed`]
    })
}
