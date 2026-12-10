// @ts-check
/**
 * The symbols of a package's declarations, for the kit surface's reader (K1 of #768,
 * scripts/kit-surface-reader.mjs): what an entry exports and what each export resolves to, what a
 * declaration names, whether the package itself declares a symbol, and, over every entry the
 * package exports, the types of its own a signature names that no entry exports (UNEXPORTED_TYPES
 * of scripts/kit-surface.mjs lists the ones that stay so).
 */
import fs from "node:fs"
import path from "node:path"
import ts from "typescript"

/** Code-unit order, the same on every machine. @param {string} a @param {string} b */
export const byCode = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

/** The name of the package a file belongs to: the nearest package.json with a name. */
export function packageNameOf(file, cache = new Map()) {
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

/** The `@deprecated` text on a node, undefined without the tag. @param {ts.Node} node */
function deprecatedText(node) {
  const tag =
    ts.getJSDocDeprecatedTag(node) ??
    (ts.isExportSpecifier(node) ? ts.getJSDocDeprecatedTag(node.parent.parent) : undefined)
  if (tag === undefined) return undefined
  return (ts.getTextOfJSDocComment(tag.comment) ?? "").replace(/\s+/g, " ").trim()
}

/** The symbol an export names, its alias chain followed, and the deprecation on the way. */
export function resolveExport(checker, symbol) {
  let current = symbol
  let deprecated
  for (;;) {
    for (const declaration of current.declarations ?? []) deprecated ??= deprecatedText(declaration)
    if (!(current.flags & ts.SymbolFlags.Alias)) return { target: current, deprecated }
    current = checker.getImmediateAliasedSymbol(current) ?? checker.getAliasedSymbol(current)
  }
}

/** The symbols the type nodes under `node` name, aliases followed. */
export function namedSymbols(checker, node) {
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

/** The entries of the package that declare types (its stylesheets declare none), sorted. */
export function typedEntriesOf(manifest) {
  const exports = manifest.exports ?? {}
  return Object.keys(exports)
    .filter((entry) => typeof exports[entry]?.types === "string")
    .sort(byCode)
}

/** The names an entry's declaration file exports. */
export function exportsOf(context, program, file) {
  const source = program.getSourceFile(file)
  if (source === undefined)
    throw new Error(
      `cannot read ${file}: ${context.fromSource ? "the package's build writes no such file" : "build the package first"}`,
    )
  const moduleSymbol = context.checker.getSymbolAtLocation(source)
  return moduleSymbol === undefined ? [] : context.checker.getExportsOfModule(moduleSymbol)
}

/** Whether the package itself declares `symbol` (not a module, not another package). */
export function isOwn(context, symbol) {
  const declaration = symbol.declarations?.[0]
  if (declaration === undefined || ts.isSourceFile(declaration)) return false
  return packageNameOf(declaration.getSourceFile().fileName, context.packages) === context.own
}

/** What a customer names as a type: an interface, a type alias, a class or an enum. */
const TYPE_FLAGS =
  ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias | ts.SymbolFlags.Class | ts.SymbolFlags.Enum

/**
 * What the entries `typed` export, by the symbol each export resolves to, with the
 * `<specifier>: <name>`s it is exported under.
 * @returns {Map<ts.Symbol, string[]>}
 */
function exportedBy(context, program, typed) {
  const { checker, own } = context
  const exported = new Map()
  for (const { entry, file } of typed) {
    const specifier = entry === "." ? own : `${own}${entry.slice(1)}`
    for (const symbol of exportsOf(context, program, file)) {
      const { target } = resolveExport(checker, symbol)
      exported.set(target, [...(exported.get(target) ?? []), `${specifier}: ${symbol.name}`])
    }
  }
  return exported
}

/**
 * The package's own types that the declaration of a name an entry exports names itself and that
 * no entry exports, by name, each with the `<specifier>: <name>`s whose declarations name it. The
 * first step only: a type that only such a type names is in no signature a customer can name, and
 * comes up once that type is exported.
 * @returns {Map<string, string[]>}
 */
export function unexportedTypesOf(context, program, typed) {
  const exported = exportedBy(context, program, typed)
  const unexported = (/** @type {ts.Symbol} */ symbol) =>
    !exported.has(symbol) && (symbol.flags & TYPE_FLAGS) !== 0 && isOwn(context, symbol)
  /** @type {Map<string, Set<string>>} */
  const named = new Map()
  for (const [target, names] of exported) {
    const declarations = target.declarations ?? []
    const types = declarations.flatMap((each) => [...namedSymbols(context.checker, each)])
    for (const symbol of types.filter(unexported)) {
      named.set(symbol.name, new Set([...(named.get(symbol.name) ?? []), ...names]))
    }
  }
  const sorted = [...named].sort(([a], [b]) => byCode(a, b))
  return new Map(sorted.map(([name, by]) => [name, [...by].sort(byCode)]))
}

/**
 * Each type of `found` that `listed` (the package's part of UNEXPORTED_TYPES) does not list, with
 * what to do, then each listed type that an entry exports now or no signature names any more.
 * @param {Map<string, string[]>} found
 * @param {Readonly<Record<string, string>>} listed
 * @returns {string[]}
 */
export function unexportedFindings(found, listed) {
  const named = [...found].filter(([name]) => !Object.hasOwn(listed, name))
  const gone = Object.keys(listed)
    .filter((name) => !found.has(name))
    .sort(byCode)
  return [
    ...named.map(
      ([name, by]) =>
        `${name} (named by ${by.join(", ")}): no entry exports it, so a customer reads it in a signature and can import it from nowhere. Export it from the entry whose declaration names it, or list it in UNEXPORTED_TYPES (scripts/kit-surface.mjs) with why a customer never needs its name`,
    ),
    ...gone.map(
      (name) =>
        `${name} is listed in UNEXPORTED_TYPES (scripts/kit-surface.mjs), but an entry exports it now or no signature names it: take it off the list`,
    ),
  ]
}
