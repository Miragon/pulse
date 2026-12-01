/**
 * How the recorder's client, the recorder and the dev server keep a credential's value out of
 * what they write (scripts/credentials.ts): a line (one they print, an error's message, a
 * refusal's detail) and an answer, which the live page reads and a recording keeps. A value of
 * {@link SEARCHED_LENGTH} characters or more counts wherever it stands, as it is and as JSON writes
 * it: in a line, in an answer's strings and keys, and as a number of an answer that is it. A
 * shorter one, a tenant's id or name say, would turn up by chance in numbers, dates and names, so
 * it counts only whole: in a line as a word of its own (no letter, digit, `_` or `-` beside it), in
 * an answer where a string is that value. An answer is read as the page reads it, a string that
 * holds JSON (a tool's text) as that JSON, and keeps its shape: the page reads a masked answer as
 * it came, a string that held a credential now `[<its variable>]`, and an answer that holds none
 * is the very one that came.
 */

/** The shortest value looked for inside a text; a shorter one counts only whole. */
export const SEARCHED_LENGTH = 8

/** A credential's value and the variable that sets it. */
export interface CredentialValue {
  readonly variable: string
  readonly value: string
}

/** Where an answer holds a credential's value: its variable, and the path of the string. */
export interface HeldValue {
  readonly variable: string
  /** As `structuredContent.items[3].tenant`; inside a string that holds JSON, the path goes on. */
  readonly path: string
}

/** How a credential's value is kept out of a line and an answer. */
export interface CredentialMask {
  /** `line` with each value it holds written `[<its variable>]`. */
  readonly mask: (line: string) => string
  /** `answer` with each value it holds written `[<its variable>]`, as it came otherwise. */
  readonly maskAnswer: <T>(answer: T) => T
  /** Where `answer` holds a value, in the order it reads, as {@link maskAnswer} finds it. */
  readonly heldIn: (answer: unknown) => HeldValue[]
}

/** A character a word goes on with: a value beside one is part of another word. */
const WORD = String.raw`[\p{L}\p{N}_-]`

/** `text` as a regular expression that matches it literally. */
const literal = (text: string) => text.replace(/[\\^$.*+?()[\]{}|/]/g, String.raw`\$&`)

/** The forms a value takes in a text: as it is, and inside a JSON string. */
const formsOf = (value: string) => [...new Set([value, JSON.stringify(value).slice(1, -1)])]

/** One expression of `patterns`, the first to match at a place winning; none without one. */
const anyOf = (patterns: readonly string[]) =>
  patterns.length === 0 ? null : new RegExp(patterns.join("|"), "gu")

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

/** The JSON a string holds, an object or an array as a tool's text sends one; else undefined. */
function jsonIn(text: string): unknown {
  if (!/^\s*[[{]/.test(text)) return undefined
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

/** The mask of `values`, each value found as {@link CredentialMask} says. */
export function credentialMask(values: readonly CredentialValue[]): CredentialMask {
  // The longest form first, so a value that holds another is masked whole.
  const forms = values
    .flatMap(({ variable, value }) =>
      formsOf(value).map((form) => ({ variable, form, whole: value.length < SEARCHED_LENGTH })),
    )
    .sort((a, b) => b.form.length - a.form.length)
  const variableOf = new Map<string, string>()
  for (const { variable, form } of forms) {
    if (!variableOf.has(form)) variableOf.set(form, variable)
  }
  const inLines = anyOf(
    forms.map(({ form, whole }) =>
      whole ? `(?<!${WORD})${literal(form)}(?!${WORD})` : literal(form),
    ),
  )
  const inStrings = anyOf(forms.filter(({ whole }) => !whole).map(({ form }) => literal(form)))
  // A shorter value counts in an answer where a string is it; a longer one where a number is it.
  const wholeStrings = new Map<string, string>()
  const wholeNumbers = new Map<string, string>()
  for (const { variable, value } of values) {
    const whole = value.length < SEARCHED_LENGTH ? wholeStrings : wholeNumbers
    if (!whole.has(value)) whole.set(value, variable)
  }
  /** The variable whose value, in one of its forms, is `found`. */
  const variableFor = (found: string) => variableOf.get(found) ?? "a credential"
  const masked = (variable: string) => `[${variable}]`

  const mask = (line: string) =>
    inLines === null ? line : line.replace(inLines, (found) => masked(variableFor(found)))

  /** `text` at `path`, each longer value it holds masked and added to `held`. */
  function searched(text: string, path: string, held: HeldValue[]): string {
    if (inStrings === null) return text
    return text.replace(inStrings, (found) => {
      const variable = variableFor(found)
      held.push({ variable, path })
      return masked(variable)
    })
  }

  /** `text`, a string of an answer at `path`, masked, each value it held added to `held`. */
  function maskedString(text: string, path: string, held: HeldValue[]): string {
    const whole = wholeStrings.get(text)
    if (whole !== undefined) {
      held.push({ variable: whole, path })
      return masked(whole)
    }
    const json = jsonIn(text)
    if (json !== undefined) {
      const before = held.length
      const inside = maskedValue(json, path, held)
      if (held.length > before) return JSON.stringify(inside)
      // JSON.parse can lose part of the text (a duplicate key, an integer beyond 2^53), so a
      // longer value is still searched for in the text as the server wrote it.
    }
    return searched(text, path, held)
  }

  /** `value` at `path` with its strings masked, each value it held added to `held`. */
  function maskedValue(value: unknown, path: string, held: HeldValue[]): unknown {
    if (typeof value === "string") return maskedString(value, path, held)
    if (typeof value === "number") {
      const variable = wholeNumbers.get(String(value))
      if (variable === undefined) return value
      held.push({ variable, path })
      return masked(variable)
    }
    if (Array.isArray(value)) {
      return value.map((item, index) => maskedValue(item, `${path}[${String(index)}]`, held))
    }
    if (!isRecord(value)) return value
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        const at = path === "" ? key : `${path}.${key}`
        return [searched(key, at, held), maskedValue(item, at, held)]
      }),
    )
  }

  const maskAnswer = <T>(answer: T): T => {
    const held: HeldValue[] = []
    const shown = maskedValue(answer, "", held)
    return held.length > 0 ? (shown as T) : answer
  }
  const heldIn = (answer: unknown) => {
    const held: HeldValue[] = []
    maskedValue(answer, "", held)
    return held
  }
  return { mask, maskAnswer, heldIn }
}
