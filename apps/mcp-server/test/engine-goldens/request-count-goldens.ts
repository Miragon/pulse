import fs from "node:fs"
import path from "node:path"
import { expect } from "vitest"
import { assertGolden, GOLDEN_DIR, UPDATE_COMMAND } from "../golden.js"

/**
 * What the request-count goldens share, Camunda 7's (request-counts.golden.test.ts) and Camunda 8's
 * (request-counts-c8.golden.test.ts): a call's requests counted per engine and operation, what its
 * world could not answer as asked, what a world answers that no call reached (Camunda 8's), and
 * the golden that holds the counts, written only by
 * `golden:update`, compared call by call, so a change names the call, the engine, the operation
 * and both numbers, and whole once every call has run.
 */

/** One request as a world recorded it: its operation, its answer's status, what it did not read. */
export interface CountedRequest {
  readonly engine: string
  readonly operation: string
  readonly status: number
  /** The parameters or fields it sent that the world's answer did not read. */
  readonly unread: readonly string[]
  /** What the world's answer looked for: each filter field, order or shape it answers (`unreached`). */
  readonly answerable?: readonly string[]
  /** Those of them the request asked by. */
  readonly asked?: readonly string[]
}

/** Requests per engine and operation, both sorted, and their total. */
export interface Counted {
  total: number
  requests: Record<string, Record<string, number>>
}

export function countedOf(sent: readonly CountedRequest[]): Counted {
  const requests: Record<string, Record<string, number>> = {}
  for (const { engine, operation } of sent) {
    const ofEngine = (requests[engine] ??= {})
    ofEngine[operation] = (ofEngine[operation] ?? 0) + 1
  }
  return { total: sent.length, requests }
}

/**
 * What the world could not answer as asked: a route it lacks, an answer of 400 or more where the
 * call was not meant to read a missing object (`missing`, the operations whose 404 it reads), a
 * parameter it ignored. A read that falls back where the world wrongly says "none" would pin its
 * fallback's requests in the golden.
 */
export function unanswered(sent: readonly CountedRequest[], missing: readonly string[] = []) {
  const problems = sent.flatMap(({ engine, operation, status, unread }) => {
    if (operation.startsWith("unanswered:")) return [`${engine} ${operation}`]
    return [
      ...(status >= 400 && !missing.includes(operation)
        ? [`${engine} ${operation} answered ${status}`]
        : []),
      ...(unread.length > 0 ? [`${engine} ${operation} ignores ${unread.join(", ")}`] : []),
    ]
  })
  return [...new Set(problems)].sort()
}

/**
 * What a world answers that no counted request reached: each of its `operations` no request sent,
 * and per operation each filter field, order or shape its answers looked for that none of its
 * requests asked by, as `<operation> <field>`. It sees only what the world answers and as finely as
 * the world names it: a read the world lacks fails the call where it is sent (`unanswered`) and is
 * unseen where no call sends it; fields named one by one leave their combinations unseen, where
 * the world names no shapes of them; it tells a field's values apart only where the world names
 * them (a tenant each), and not how many rows an answer held.
 */
export function unreached(operations: readonly string[], sent: readonly CountedRequest[]) {
  const reached = new Set(sent.map(({ operation }) => operation))
  const missed = operations.filter((operation) => !reached.has(operation))
  const shapes = new Map<string, { answerable: Set<string>; asked: Set<string> }>()
  for (const { operation, answerable = [], asked = [] } of sent) {
    const shape = shapes.get(operation) ?? { answerable: new Set(), asked: new Set() }
    answerable.forEach((name) => shape.answerable.add(name))
    asked.forEach((name) => shape.asked.add(name))
    shapes.set(operation, shape)
  }
  const unasked = [...shapes].flatMap(([operation, { answerable, asked }]) =>
    [...answerable].filter((name) => !asked.has(name)).map((name) => `${operation} ${name}`),
  )
  return [...missed, ...unasked].sort()
}

/** A request-count golden: each call's counts by its name, and Camunda 7's fleet of engines. */
export interface CountGolden {
  calls: Record<string, Counted>
  fleet?: Counted
}

/** The golden `name` as it is checked in, empty before its first update. */
export function readCountGolden(name: string): CountGolden {
  const file = path.join(GOLDEN_DIR, `${name}.json`)
  return fs.existsSync(file)
    ? (JSON.parse(fs.readFileSync(file, "utf8")) as CountGolden)
    : { calls: {} }
}

const updating = process.env.GOLDEN_UPDATE === "1"

/** Each difference of `actual` from the golden's `expected`, as `<engine> <operation>: a, was b`. */
export function differences(actual: Counted, expected: Counted | undefined): string[] {
  const engineIds = new Set([
    ...Object.keys(actual.requests),
    ...Object.keys(expected?.requests ?? {}),
  ])
  return [...engineIds].sort().flatMap((engine) => {
    const now = actual.requests[engine] ?? {}
    const before = expected?.requests[engine] ?? {}
    return [...new Set([...Object.keys(now), ...Object.keys(before)])]
      .sort()
      .filter((operation) => now[operation] !== before[operation])
      .map(
        (operation) =>
          `${engine} ${operation}: ${now[operation] ?? 0}, was ${before[operation] ?? 0}`,
      )
  })
}

/** Holds a call's counts to the golden's, unless the golden is being written. */
export function expectAsGolden(name: string, actual: Counted, expected: Counted | undefined) {
  if (updating) return
  const changed = differences(actual, expected)
  expect(
    changed,
    `${name} sends other requests than the golden holds (${UPDATE_COMMAND} if intended)`,
  ).toEqual([])
}

/** A request-count golden's file: its name, its `about`, its calls and Camunda 7's fleet. */
export interface CountGoldenFile {
  readonly name: string
  readonly about: string
  /** Each call's name: the golden holds a count of each, and of no other. */
  readonly calls: readonly string[]
  /** Whether it holds a fleet too. */
  readonly fleet?: true
}

/**
 * Holds the golden whole to what the run measured, from `afterAll`, so no order of the tests
 * changes it: `golden:update` writes it, any other run compares it, a call the golden holds and
 * the run no longer makes included. A run that measured less (`-t`, or a call that failed and
 * says so itself) holds nothing.
 */
export function holdCountGolden(file: CountGoldenFile, measured: CountGolden, dir = GOLDEN_DIR) {
  const complete =
    file.calls.every((call) => Object.hasOwn(measured.calls, call)) &&
    (file.fleet === undefined || measured.fleet !== undefined)
  if (complete) assertGolden(file.name, { about: file.about, ...measured }, dir)
}
