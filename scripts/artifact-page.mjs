// @ts-check
import path from "node:path"
import ts from "typescript"

/**
 * What a Claude artifact on Pulse declares about itself
 * (templates/claude-artifact/src/page.config.ts), read for scripts/artifact-tools.mjs and its
 * tests: its variant, each variant's tools, and its key (PAGE_KEY), which names its recording,
 * fixtures/<PAGE_KEY>.json. The key was PROCESS_KEY before the template generalised it beyond a
 * process (#768, slice 7): a copy that still declares it sets a value nothing reads, so the
 * template's recorder and tests refuse it, and this guard holds the template itself to the new
 * name, to a recording its key names and to each recording named by its page (`page`, or
 * `process` in one made before the keys), so scripts/test-template.sh, which sets PAGE_KEY by its
 * string literal, finds the recording it records.
 */

const TEMPLATE = "templates/claude-artifact"
export const TOOLS_FILE = `${TEMPLATE}/src/page.config.ts`
export const FIXTURES = `${TEMPLATE}/fixtures`

/** The names page.config.ts declared before, each with the name that took its place. */
export const RETIRED_CONFIG_NAMES = { PROCESS_KEY: "PAGE_KEY" }

/** An initializer without its `as const` and `satisfies`. */
function bare(init) {
  let node = init
  while (node && (ts.isAsExpression(node) || ts.isSatisfiesExpression(node))) node = node.expression
  return node
}

/** The string entries of an array literal, a non-string one named as it is written. */
const entriesOf = (array) =>
  array.elements.map((element) =>
    ts.isStringLiteralLike(element) ? element.text : `<not a string literal: ${element.getText()}>`,
  )

/** A property's key as written, its quotes dropped. */
const keyOf = (property) => property.name.getText().replace(/^["']|["']$/g, "")

/** Each key of an object literal with its string literal value. */
const serversOf = (init) =>
  Object.fromEntries(
    init.properties.flatMap((property) => {
      if (!ts.isPropertyAssignment(property)) return []
      const value = bare(property.initializer)
      return value && ts.isStringLiteralLike(value) ? [[keyOf(property), value.text]] : []
    }),
  )

/**
 * One entry of CONNECTORS as declared: its `name` and `server` where each is a string literal, its
 * `tools` where they are an array literal (the page's own names CONNECTOR_NAME and PAGE_TOOLS, so
 * neither is read).
 * @returns {{ name?: string, server?: string, tools?: string[] }}
 */
function connectorOf(init) {
  if (!init || !ts.isObjectLiteralExpression(init)) return {}
  const fields = new Map(
    init.properties.flatMap((property) =>
      ts.isPropertyAssignment(property) ? [[keyOf(property), bare(property.initializer)]] : [],
    ),
  )
  const text = (key) => {
    const value = fields.get(key)
    return value && ts.isStringLiteralLike(value) ? { [key]: value.text } : {}
  }
  const tools = fields.get("tools")
  return {
    ...text("name"),
    ...text("server"),
    ...(tools && ts.isArrayLiteralExpression(tools) ? { tools: entriesOf(tools) } : {}),
  }
}

/** Each key of an object literal with its connector entry (connectorOf). */
const connectorsOf = (init) =>
  Object.fromEntries(
    init.properties.flatMap((property) =>
      ts.isPropertyAssignment(property)
        ? [[keyOf(property), connectorOf(bare(property.initializer))]]
        : [],
    ),
  )

/** Each key of an object literal with the string entries of its array literal. */
const variantsOf = (init) =>
  Object.fromEntries(
    init.properties.flatMap((property) => {
      if (!ts.isPropertyAssignment(property)) return []
      const array = bare(property.initializer)
      return array && ts.isArrayLiteralExpression(array)
        ? [[keyOf(property), entriesOf(array)]]
        : []
    }),
  )

/**
 * What `source` (page.config.ts) declares: `variant`, VARIANT's string literal; `variants`, each
 * key of the object literal VARIANT_TOOLS with the string entries of its array literal; `servers`,
 * each key of the object literal VARIANT_SERVER with its string literal, whose server a variant
 * reads (`"pulse"` or `"own"`); `connectors`, each key of the object literal CONNECTORS with its
 * entry (connectorOf: the connectors the page reads, `page` its own); `pageKey`, PAGE_KEY's string
 * literal; each undefined without its declaration, so the caller names the file; and `retired`,
 * the names of RETIRED_CONFIG_NAMES it still declares.
 */
export function pageConfigOf(source, file = TOOLS_FILE) {
  /**
   * @type {{ variant?: string, pageKey?: string, variants?: Record<string, string[]>,
   *   servers?: Record<string, string>,
   *   connectors?: Record<string, { name?: string, server?: string, tools?: string[] }> }}
   */
  const config = {
    variant: undefined,
    variants: undefined,
    servers: undefined,
    connectors: undefined,
    pageKey: undefined,
  }
  const retired = []
  /** Reads one declaration's initializer by the name it declares. */
  const declared = (name, init) => {
    if (ts.isStringLiteralLike(init)) {
      if (name === "VARIANT") config.variant = init.text
      if (name === "PAGE_KEY") config.pageKey = init.text
    } else if (ts.isObjectLiteralExpression(init)) {
      if (name === "VARIANT_TOOLS") config.variants = variantsOf(init)
      if (name === "VARIANT_SERVER") config.servers = serversOf(init)
      if (name === "CONNECTORS") config.connectors = connectorsOf(init)
    }
  }
  const visit = (node) => {
    if (ts.isVariableDeclaration(node)) {
      const name = node.name.getText()
      const init = bare(node.initializer)
      if (init) declared(name, init)
      if (Object.hasOwn(RETIRED_CONFIG_NAMES, name)) retired.push(name)
    }
    ts.forEachChild(node, visit)
  }
  visit(ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true))
  return { ...config, retired }
}

/** The page's key and its recording: a retired name, no key, or no recording of its variant. */
function keyFindings({ pageKey, retired = [], variant }, recordings) {
  const findings = retired.map(
    (name) =>
      `${TOOLS_FILE} declares ${name}, which the template no longer reads: rename it to ` +
      RETIRED_CONFIG_NAMES[name],
  )
  if (pageKey === undefined || pageKey === "") {
    return [
      ...findings,
      `${TOOLS_FILE}: PAGE_KEY is no string literal, so no key names the page's recording`,
    ]
  }
  const own = recordings.find((each) => each.file === `${FIXTURES}/${pageKey}.json`)
  if (own === undefined) {
    findings.push(`${FIXTURES}/${pageKey}.json, the recording PAGE_KEY names, is missing`)
  } else if (own.variant !== variant) {
    findings.push(
      `${own.file}, the recording PAGE_KEY names, records the ${own.variant} page, and VARIANT ` +
        `is ${variant}`,
    )
  }
  return findings
}

/**
 * What is wrong with the page's key in `config` (pageConfigOf's) and with `recordings`
 * (`{ file, variant, page }[]`, recordingsOf's) against it, one line each: a retired name it still
 * declares, a PAGE_KEY that is no string literal or names no recording of the page's variant, and
 * a recording not named by its page.
 */
export function pageKeyFindings(config, recordings) {
  const findings = keyFindings(config, recordings)
  for (const { file, page } of recordings) {
    if (typeof page !== "string" || page === "") {
      findings.push(`${file}: names no page (page, or process in one made before the keys)`)
    } else if (path.posix.basename(file) !== `${page}.json`) {
      findings.push(
        `${file}: records the page ${page}, and a recording is named by its page: ${page}.json`,
      )
    }
  }
  return findings
}
