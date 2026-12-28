// The widgets' program knows no Node types, and its tests boot the server.
/// <reference types="node" />

/**
 * What the answer under way stands on: the record a floor opens around the build it runs
 * (`createHeldCache`, per-engine.ts), on which every read inside notes itself, however deep, without
 * being handed it (asynchronous context). It tells the two facts a kept answer hangs on: when its
 * oldest read was sent, and whether a part of it is missing. On it note
 *
 * - every answer a floor gave the build, read now, joined, kept by a call long over or peeked at:
 *   its own age and its own gap, and every read of a floor that failed (`asks`, `took`);
 * - every enrichment the build does without (`optional` of data/engine-reads.ts, `enrichment` of
 *   data/contract/enrichment.ts), as its read fails (`waitsOn`);
 * - a cluster's part of its call's runtime, for the counts another part read before (`shares`,
 *   `clusterPartOf` of runtime-parts.ts).
 *
 * A read notes on the build that asked for it: one begun in an outer build and awaited in an inner
 * one says nothing to the inner.
 */

import { AsyncLocalStorage } from "node:async_hooks"
import { isMissingResource } from "../core-adapter/engine-port.js"
import { cancellationOf } from "./runtime-errors.js"

/** What a build answered, when its oldest read was sent, and whether every part of it was read. */
export interface Built<T> {
  readonly value: T
  /** Epoch milliseconds, the build's own start where it stands on nothing older. */
  readonly at: number
  readonly whole: boolean
}

/** The failures a floor keeps, each an answer as any other. */
const keptFailures = new WeakSet<object>()

/** Whether a read that failed with `error` was answered: by a missing resource or a kept failure. */
function isAnswer(error: unknown): boolean {
  if (typeof error === "object" && error !== null && keptFailures.has(error)) return true
  return isMissingResource(error)
}

export class BuildRecord {
  static readonly #under = new AsyncLocalStorage<BuildRecord>()

  /** The build under way; none outside one. */
  static current(): BuildRecord | undefined {
    return BuildRecord.#under.getStore()
  }

  /**
   * Runs `build` on a record of its own, on the clock `now`, and says what it learned of the answer.
   * A build that swallowed its caller's cancellation, or failed over it in words of its own, fails
   * with it: its answer is hollow, and a call that joined it reads again itself. A read still out as
   * the build answers left a part out; it stays on its own floor, where another build may wait on it.
   */
  static async around<T>(build: () => Promise<T>, now: () => number): Promise<Built<T>> {
    const record = new BuildRecord(now)
    try {
      const value = await BuildRecord.#under.run(record, build)
      if (record.cancelled !== undefined) throw record.cancelled
      return { value, at: record.since(), whole: record.whole() }
    } catch (error: unknown) {
      throw record.cancelled ?? error
    } finally {
      // On Node 22 every promise the build made holds its record, a kept diagram's for good, and
      // through these the runtime of the whole call.
      record.sharedCounts.length = 0
    }
  }

  private began: number
  private oldest = Infinity
  private missed = false
  private answersFailure = false
  private cancelled: Error | undefined
  private readonly out = new Set<Promise<unknown>>()
  private readonly sharedCounts: (() => number)[] = []

  private constructor(private readonly now: () => number) {
    this.began = now()
  }

  /** The build waited until now and sent nothing before: its reading begins here. */
  begins(): void {
    this.began = this.now()
  }

  /**
   * The build asked a floor, whose answer's age and gap are the build's too. One that only
   * identifies something (`ageless`) gives it no age, and leaves it to the enrichment that shows
   * what it reads to say that it failed.
   */
  asks(read: Promise<Built<unknown>>, ageless: boolean): void {
    this.holds(
      read,
      (built) => {
        this.took(built, ageless)
      },
      (error) => {
        if (ageless) this.cancelledBy(error)
        else this.failed(error)
      },
    )
  }

  /** The build does without `read` where it fails, which leaves a part of its answer out. */
  waitsOn(read: Promise<unknown>): void {
    this.holds(
      read,
      () => undefined,
      (error) => {
        this.failed(error)
      },
    )
  }

  /** The build took a floor's answer, `ageless` where it only identifies something (`asks`). */
  took({ at, whole }: Built<unknown>, ageless: boolean): void {
    if (!ageless) this.oldest = Math.min(this.oldest, at)
    if (!whole) this.missed = true
  }

  /** The build reads through a runtime that may hand it older counts, sent at `since` the oldest. */
  shares(since: () => number): void {
    this.sharedCounts.push(since)
  }

  /** The build answers with `error`, a failure its floor keeps: that is the whole answer. */
  answersWith(error: unknown): void {
    if (typeof error === "object" && error !== null) keptFailures.add(error)
    this.answersFailure = true
  }

  /** Holds `read` as one still out until it settles, before the build itself sees what it gave. */
  private holds<T>(
    read: Promise<T>,
    answered: (value: T) => void,
    failed: (error: unknown) => void,
  ): void {
    this.out.add(read)
    read.then(
      (value) => {
        this.out.delete(read)
        answered(value)
      },
      (error: unknown) => {
        this.out.delete(read)
        failed(error)
      },
    )
  }

  /** A read failed: a gap, but for a cancellation, which fails the build, and an answer (`isAnswer`). */
  private failed(error: unknown): void {
    if (!this.cancelledBy(error) && !isAnswer(error)) this.missed = true
  }

  /** Whether `error` is the caller's cancellation, which the build then fails with. */
  private cancelledBy(error: unknown): boolean {
    const cancellation = cancellationOf(error)
    this.cancelled ??= cancellation
    return cancellation !== undefined
  }

  private since(): number {
    return Math.min(this.began, this.oldest, ...this.sharedCounts.map((since) => since()))
  }

  private whole(): boolean {
    return this.answersFailure || (!this.missed && this.out.size === 0)
  }
}
