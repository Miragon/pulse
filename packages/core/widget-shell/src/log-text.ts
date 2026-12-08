/**
 * The rules every line of the server's log holds a caller's text to, the request log's
 * (request-log.ts), the write audit line's (write-audit.ts) and the boot's (a module's failure,
 * `MCP_OAUTH_DEBUG`): one rule each, never a second set. No line starts with a caller's text: a
 * field of one line is cleaned (`sanitize`), a text of several lines breaks only at its own line
 * feeds (`logLines`) and each of its lines starts with the server's words.
 */
import { inspect } from "node:util"

/**
 * Control, format and line-separator characters: they would let a caller forge log lines (a line
 * feed, a carriage return, a next line, a line or paragraph separator) or reorder them on screen.
 */
const UNSAFE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu

/** The same characters but a line feed, the log's own line break in a text of several lines. */
const UNSAFE_BUT_LINE_FEED = /(?!\n)[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu

/** A caller's text on one line: each such character as `?`. */
export const sanitize = (value: string) => value.replace(UNSAFE, "?")

/** At most `max` characters, a cut one ending in `…`. */
export const cut = (value: string, max: number) =>
  value.length > max ? `${value.slice(0, max)}…` : value

/** Each UTF-16 unit of `found` as JSON escapes a character: a backslash, `u`, four hex digits. */
const escaped = (found: string): string => {
  let units = ""
  for (let at = 0; at < found.length; at += 1) {
    units += `\\u${found.charCodeAt(at).toString(16).padStart(4, "0")}`
  }
  return units
}

/**
 * The lines of a text of several lines (a JSON dump, a stack): it breaks at its line feeds only,
 * every other such character escaped as JSON escapes it, so a JSON text stays the JSON it was.
 * A caller's line feed inside a JSON string is escaped already; one elsewhere breaks a line the
 * caller of this function starts with its own words.
 */
export const logLines = (text: string): string[] =>
  text.replace(UNSAFE_BUT_LINE_FEED, escaped).split("\n")

/**
 * A failure as the log writes it after its head: as node shows it (its stack, its causes and
 * fields), every line after the first indented, as node indents a stack's frames, so a line that
 * starts without a space starts an entry of the server's.
 */
export const failureText = (error: unknown): string => logLines(inspect(error)).join("\n  ")
