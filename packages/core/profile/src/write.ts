/**
 * How every Pulse surface writes a profile file: the CLI's `pulse config` and Pulse for VS Code's
 * Add Engine write the same text, so a file one of them wrote reads the same in the other and a
 * diff shows only what changed.
 */

import { ROOT_KEYS } from "./types.js"

/**
 * The text of a profile file from its root object: `$schema`, `defaultProfile` and `profiles` in
 * that order (each only when set), then the root keys the format does not know in their order,
 * indented by two spaces, with a final newline.
 */
export function profileFileText(root: Readonly<Record<string, unknown>>): string {
  const known: readonly string[] = ROOT_KEYS
  const keys = [
    ...ROOT_KEYS.filter((key) => root[key] !== undefined),
    ...Object.keys(root).filter((key) => !known.includes(key)),
  ]
  const ordered = Object.fromEntries(keys.map((key) => [key, root[key]]))
  return `${JSON.stringify(ordered, null, 2)}\n`
}
