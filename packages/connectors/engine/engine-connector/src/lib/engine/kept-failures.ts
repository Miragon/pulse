/**
 * A floor that keeps a failure as it keeps an answer (owner decision Q1 of #941): a Camunda 8
 * cluster's list of processes past its cap of 10,000 rows fails again on every read until the
 * cluster holds fewer, each read sending its 20 pages of statistics anew, so the floors of that
 * list keep its failure for their TTL, and a call within it fails with it and sends nothing. The
 * floor keeps the read's outcome (`Outcome`, `createHeldCache` over it): an answer as before, a
 * failure `keepsFailure` keeps beside it, which holds its caller's place as an answer does, ages
 * from the oldest read it stands on as one does and goes as one goes (past the TTL, after a write
 * on its engine where the floor drops on one, with its caller). Any other failure (a network's, a
 * 5xx, a 401) is not kept, so the next call reads anew.
 */

import { BuildRecord } from "./build-record.js"
import type { OwnerCacheOptions } from "./per-engine.js"

/** What a read gave a floor: its answer, or a failure the floor keeps. */
export type Outcome<T> = { readonly answer: T } | { readonly failure: unknown }

/** Whether a floor keeps a read's failure. */
export type KeepsFailure = (error: unknown) => boolean

/** A floor keeps no failure unless it says so. */
export const KEEPS_NO_FAILURE: KeepsFailure = () => false

/**
 * The outcome of `read`: its answer, or its failure where `keepsFailure` keeps it; any other
 * failure fails the read, which its floor then keeps for no one. A kept one is all its build
 * answers, and no gap of a build that does without it (`BuildRecord.answersWith`).
 */
export async function outcomeOf<T>(
  read: () => Promise<T>,
  keepsFailure: KeepsFailure,
): Promise<Outcome<T>> {
  try {
    return { answer: await read() }
  } catch (error: unknown) {
    if (!keepsFailure(error)) throw error
    BuildRecord.current()?.answersWith(error)
    return { failure: error }
  }
}

/** The answer of `outcome`, or the failure it kept, thrown. */
export function answerOf<T>(outcome: Outcome<T>): T {
  if ("failure" in outcome) throw outcome.failure
  return outcome.answer
}

/**
 * A floor's options over outcomes, from `options` over answers: `keep` and `readAt` ask an answer
 * alone, and a kept failure stays, aging from the oldest read it stands on.
 */
export function outcomeOptions<T>({
  keep = () => true,
  readAt,
  ...options
}: OwnerCacheOptions<T>): OwnerCacheOptions<Outcome<T>> {
  return {
    ...options,
    keep: (outcome) => "failure" in outcome || keep(outcome.answer),
    ...(readAt === undefined
      ? {}
      : { readAt: (outcome) => ("failure" in outcome ? Infinity : readAt(outcome.answer)) }),
  }
}
