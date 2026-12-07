import { expect } from "vitest"
import type { Answer, Sent } from "./replay.js"

/** The shapes the operator tasks read their answers in, and facts they name alike. */

export type Data = Record<string, unknown>

/** A list tool's page. */
export interface List {
  readonly items: Data[]
  readonly totalCount: number
  readonly hasMore: boolean
}

/** A screen or a board in its JSON form: what `engine_get_screen` and `engine_get_board` answer. */
export interface Form<T = Data> {
  readonly data: T
}

/** The one request of `operation` a step sent. */
export function sentOnce(sent: readonly Sent[], operation: string): Sent {
  const found = sent.filter((request) => request.operation === operation)
  expect(found.map((request) => request.operation)).toEqual([operation])
  return found[0]
}

/** A step's facts as a pattern its JSON answer matches. */
export const matching =
  (pattern: Data) =>
  ({ json }: Answer) => {
    expect(json).toMatchObject(pattern)
  }

/** A step's facts as texts its answer holds. */
export const saying =
  (...texts: string[]) =>
  ({ text }: Answer) => {
    for (const said of texts) expect(text).toContain(said)
  }
