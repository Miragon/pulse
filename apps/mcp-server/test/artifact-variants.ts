/**
 * The variants of the Claude artifact template as its page config declares them
 * (templates/claude-artifact/src/page.config.ts), read from its text for artifact-plugin.test.ts:
 * each variant's tools (`VARIANT_TOOLS`) and whose server it reads (`VARIANT_SERVER`, `"pulse"` or
 * `"own"`). The object literals are read by their braces, so a nested object in them never cuts
 * one short, and a variant's tools are the string literals of the array literals in its value.
 */

/** A variant: its tools, and whose server it reads; Pulse's where the config names none. */
export interface TemplateVariant {
  readonly tools: readonly string[]
  readonly server: string
}

/** The text between the braces of the object literal `name` declares in `source`, nested kept. */
export function objectLiteralOf(source: string, name: string): string {
  const declared = new RegExp(String.raw`export const ${name}\b[^=]*=\s*\{`).exec(source)
  if (declared === null) throw new Error(`The page config declares no object literal ${name}`)
  const open = declared.index + declared[0].length - 1
  let depth = 0
  for (let at = open; at < source.length; at++) {
    if (source[at] === "{") depth++
    if (source[at] === "}" && --depth === 0) return source.slice(open + 1, at)
  }
  throw new Error(`The object literal ${name} never closes`)
}

/** Each top-level `key: value` of an object literal's text, its key unquoted. */
export function entriesOf(body: string): (readonly [key: string, value: string])[] {
  const entries: (readonly [string, string])[] = []
  let depth = 0
  let start = 0
  const close = (end: number) => {
    const entry = /^\s*["']?([\w-]+)["']?\s*:([\s\S]*)$/.exec(body.slice(start, end))
    if (entry !== null) entries.push([entry[1] ?? "", (entry[2] ?? "").trim()])
    start = end + 1
  }
  for (let at = 0; at < body.length; at++) {
    const char = body[at] ?? ""
    if ("[{(".includes(char)) depth++
    if ("]})".includes(char)) depth--
    if (char === "," && depth === 0) close(at)
  }
  close(body.length)
  return entries
}

/** The string literals inside the array literals of a value's text: a variant's tools. */
const toolsIn = (value: string) =>
  [...value.matchAll(/\[([^\]]*)\]/g)].flatMap(([, list = ""]) =>
    [...list.matchAll(/"([a-z0-9_]+)"/g)].map((match) => match[1] ?? ""),
  )

/** Each variant `source` (the page config) declares, by its name. */
export function variantsOf(source: string): ReadonlyMap<string, TemplateVariant> {
  const servers = new Map(
    entriesOf(objectLiteralOf(source, "VARIANT_SERVER")).map(([key, value]) => [
      key,
      value.replace(/^["']|["']$/g, ""),
    ]),
  )
  return new Map(
    entriesOf(objectLiteralOf(source, "VARIANT_TOOLS")).map(([key, value]) => [
      key,
      { tools: toolsIn(value), server: servers.get(key) ?? "pulse" },
    ]),
  )
}
