/**
 * Raw argument list helpers that run before (or without) commander: global options given before
 * the command path, the addressed group for lazy registration, and the output format and verbosity
 * for errors that happen before the configuration is resolved.
 */

import { OUTPUT_FORMATS, type OutputFormat } from "../config/types.js"
import { GLOBAL_OPTIONS, type GlobalOptionSpec } from "./globals.js"

/** End of options: everything after it is a positional argument. */
const END_OF_OPTIONS = "--"

function isOptionToken(token: string): boolean {
  return token.startsWith("-")
}

function byLong(name: string): GlobalOptionSpec | undefined {
  return GLOBAL_OPTIONS.find((spec) => spec.long === name)
}

function byShort(letter: string): GlobalOptionSpec | undefined {
  return GLOBAL_OPTIONS.find((spec) => spec.short === letter)
}

/** Tokens a flag occupies: 1, or 2 with a separate value; 0 when the value is missing. */
function withValue(spec: GlobalOptionSpec | undefined, hasNext: boolean): number {
  if (spec === undefined) return 0
  if (spec.value === undefined) return 1
  return hasNext ? 2 : 0
}

function longOptionLength(token: string, hasNext: boolean): number {
  const [name = "", attached] = token.slice(2).split(/=(.*)/s)
  if (attached === undefined) return withValue(byLong(name), hasNext)
  return byLong(name)?.value === undefined ? 0 : 1
}

function shortOptionLength(token: string, hasNext: boolean): number {
  const spec = byShort(token.charAt(1))
  if (token.length === 2) return withValue(spec, hasNext)
  // `-ojson`: the value is attached to the letter
  return spec?.value === undefined ? 0 : 1
}

/** Number of tokens of the global option at `index` (`--url x`, `--url=x`, `-ojson`), or 0. */
export function globalOptionLength(argv: readonly string[], index: number): number {
  const token = argv[index] ?? ""
  const hasNext = index + 1 < argv.length
  if (token.startsWith("--")) return longOptionLength(token, hasNext)
  return /^-[A-Za-z]/.test(token) ? shortOptionLength(token, hasNext) : 0
}

/** Index of the first token at or after `start` that is not a global option or its value. */
function afterGlobalOptions(argv: readonly string[], start: number): number {
  let index = start
  for (let length = globalOptionLength(argv, index); length > 0;) {
    index += length
    length = globalOptionLength(argv, index)
  }
  return index
}

/** End index of the command path starting at `start`: a command and, for groups, a subcommand. */
function commandPathEnd(
  argv: readonly string[],
  start: number,
  hasSubcommands: (name: string) => boolean,
): number {
  const first = argv[start]
  if (first === undefined || isOptionToken(first)) return start
  const second = argv[start + 1]
  const nested = hasSubcommands(first) && second !== undefined && !isOptionToken(second)
  return nested ? start + 2 : start + 1
}

/**
 * Moves global options given before the command path behind it, so commander finds them on the
 * command that defines them: `-o json task list` → `task list -o json`.
 */
export function normalizeArgv(
  argv: readonly string[],
  hasSubcommands: (name: string) => boolean,
): string[] {
  const index = afterGlobalOptions(argv, 0)
  const pathEnd = commandPathEnd(argv, index, hasSubcommands)
  // without leading globals or without a command path this is the list unchanged
  return [...argv.slice(index, pathEnd), ...argv.slice(0, index), ...argv.slice(pathEnd)]
}

/** A global option with its value attached, as two words (`--profile dev`, `-o json`); else one. */
function detachedValue(token: string): string[] {
  if (token.startsWith("--")) {
    const [name = "", value] = token.slice(2).split(/=(.*)/s)
    const takesValue = value !== undefined && byLong(name)?.value !== undefined
    return takesValue ? [`--${name}`, value] : [token]
  }
  const spec = /^-[A-Za-z]./s.test(token) ? byShort(token.charAt(1)) : undefined
  return spec?.value === undefined ? [token] : [token.slice(0, 2), token.slice(2)]
}

/**
 * The words of a completion request as @bomb.sh/tab reads them: a global option's value attached
 * to it (`--profile=dev`, `-ojson`) is detached into a word of its own. tab knows `--profile` but
 * not `--profile=dev`, and takes the word after an option it does not know for its value, so it
 * lost the group of `pulse --profile=dev task cl<Tab>`. The last word, the one being completed,
 * stays as typed: tab completes the values after `--output=` itself.
 */
export function completionWords(words: readonly string[]): string[] {
  return [...words.slice(0, -1).flatMap(detachedValue), ...words.slice(-1)]
}

/**
 * The group named by a normalized argument list (`task list`, `help task`), if any. A completion
 * request (`complete -- --profile dev task cl`) names it after the global options typed before it.
 */
export function addressedCommand(args: readonly string[]): string | undefined {
  if (args[0] === "complete" && args[1] === "--") return args[afterGlobalOptions(args, 2)]
  return args[0] === "help" ? args[1] : args[0]
}

function options(argv: readonly string[]): readonly string[] {
  const end = argv.indexOf(END_OF_OPTIONS)
  return end < 0 ? argv : argv.slice(0, end)
}

/** The flags of an option as typed: `--output`, `-o`. */
interface OptionTokens {
  readonly long: string | undefined
  readonly short: string | undefined
}

/** The value of `--<long> v`, `--<long>=v`, `-<short> v` or `-<short>v` at `token`, if any. */
function optionValue(
  { long, short }: OptionTokens,
  token: string,
  next: string | undefined,
): string | undefined {
  if (token === long || token === short) return next
  if (long !== undefined && token.startsWith(`${long}=`)) return token.slice(long.length + 1)
  return short !== undefined && token.startsWith(short) && token.length > 2
    ? token.slice(2)
    : undefined
}

/**
 * The last value of a global option with a value (`output`, `config`, ...) in the argument list;
 * `shortOnly` ignores its long form.
 */
export function globalFromArgv(
  argv: readonly string[],
  name: string,
  shortOnly = false,
): string | undefined {
  const spec = byLong(name)
  if (spec?.value === undefined) return undefined
  const flags: OptionTokens = {
    long: shortOnly ? undefined : `--${spec.long}`,
    short: spec.short === undefined ? undefined : `-${spec.short}`,
  }
  const tokens = options(argv)
  let last: string | undefined
  tokens.forEach((token, index) => {
    last = optionValue(flags, token, tokens[index + 1]) ?? last
  })
  return last
}

/** `config set`, whose `--output` is a profile value: only `-o` chooses its output format. */
function isConfigSet(argv: readonly string[]): boolean {
  // only the first two words of the command path matter here
  const [command, subcommand] = normalizeArgv(argv, () => true)
  return command === "config" && subcommand === "set"
}

/** The last `--url`, but none for `config set`, whose `--url` is a value to store. */
export function urlFromArgv(argv: readonly string[]): string | undefined {
  return isConfigSet(argv) ? undefined : globalFromArgv(argv, "url")
}

/** The last `-o/--output` value of the argument list if it is a valid format. */
export function outputFromArgv(argv: readonly string[]): OutputFormat | undefined {
  const last = globalFromArgv(argv, "output", isConfigSet(argv))
  return OUTPUT_FORMATS.find((format) => format === last)
}

export function verboseRequested(argv: readonly string[]): boolean {
  return options(argv).includes("--verbose")
}
