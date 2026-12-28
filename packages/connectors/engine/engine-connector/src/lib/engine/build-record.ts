// The widgets' program knows no Node types, and its tests boot the server.
/// <reference types="node" />

/**
 * What the answer under way stands on: the record a floor or a view (floor.ts), or a cache beside
 * the floors (`createHeldCache` of per-engine.ts), opens around the build it runs, on which every
 * read inside notes itself, however deep, without being handed it (asynchronous context). It tells
 * the two facts a kept answer hangs on: when its oldest read was sent, and whether a part of it is
 * missing. On it note
 *
 * - every answer a floor gave the build, read now, joined, kept by a call long over or peeked at:
 *   its own age and its own gap, and every read of a floor that failed (`asks`, `took`);
 * - every read of the engine contract through the call's runtime (`partOf` of runtime-parts.ts), as
 *   it fails (`waitsOn`), and the counts another part of the call read that it may take (`shares`);
 * - every enrichment the build does without (`enrichment` of floor.ts), as its read fails
 *   (`waitsOn`), and a part its builder names as missing that no read tells of (`misses`);
 * - every request as it leaves for an engine (`sends`, `SERVER_PLATFORM` of credentials.ts), so a
 *   read through the engine's client alone counts for the time an answer shows (`asOld`).
 *
 * The outermost of the builds under way holds the runtime they all read an engine through
 * (`runtimeBy`), so they share it without handing it on, and only as long as it runs: a build only
 * reads, so a call that writes between two builds reads anew after it.
 *
 * A read notes on the build that asked for it: one begun in an outer build and awaited in an inner
 * one says nothing to the inner.
 */

import { AsyncLocalStorage } from "node:async_hooks"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { isMissingResource } from "../core-adapter/engine-port.js"
import { cancellationOf } from "./runtime-errors.js"

/** What a build answered, when its oldest read was sent, and whether every part of it was read. */
export interface Built<T> {
  readonly value: T
  /** Epoch milliseconds, the build's own start where it stands on nothing older. */
  readonly at: number
  readonly whole: boolean
}

/** The failures a floor keeps, each an answer as any other, as old as the epoch milliseconds say. */
const keptFailures = new WeakMap<object, number>()

/**
 * Writes the stack of `error` and of its causes out: until then each holds, by the frames of its
 * stack, the runtime that threw it.
 */
function letGoOfFrames(error: unknown): void {
  for (let failure = error; failure instanceof Error; failure = failure.cause) void failure.stack
}

/** What a build reads through that may hand it older counts: when the oldest of them was sent. */
interface CountsShared {
  sharedSince(): number
}

/**
 * The names an answer gives, at its top, the time it was read at. The Throughput's `readAt`
 * (data/activity-throughput.ts) is none of them: its builder takes it before its first read.
 */
const TIMES = ["asOf", "fetchedAt"] as const
export type TimeName = (typeof TIMES)[number]

/** The milliseconds of a time an answer names, a `Date` or its ISO string; NaN of anything else. */
const millisOf = (named: unknown): number =>
  named instanceof Date ? named.getTime() : typeof named === "string" ? Date.parse(named) : NaN

/** Each answer whose time was moved back (`asOld`), as it was moved and to when. */
const movedBack = new WeakMap<object, { readonly since: number; readonly answer: unknown }>()

/** `answer` with the times `late` names moved back to `since`, their place and form kept. */
function movedTo(since: number, answer: object, late: readonly TimeName[]): object {
  const named = answer as Readonly<Record<string, unknown>>
  const oldest = new Date(since)
  const times = late.map((name) => [
    name,
    named[name] instanceof Date ? oldest : oldest.toISOString(),
  ])
  const moved = { ...answer, ...(Object.fromEntries(times) as object) }
  // An answer that is more than data keeps its methods.
  return Object.setPrototypeOf(moved, Object.getPrototypeOf(answer) as object | null) as object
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
  static async around<T>(
    build: (record: BuildRecord) => Promise<T>,
    now: () => number,
  ): Promise<Built<T>> {
    const record = new BuildRecord(now)
    try {
      const value = await BuildRecord.#under.run(record, build, record)
      if (record.cancelled !== undefined) throw record.cancelled
      return { value, at: record.since(), whole: record.whole() }
    } catch (error: unknown) {
      throw record.cancelled ?? error
    } finally {
      record.ends()
    }
  }

  /** When its reading began: at its start, or as its turn came (`begins`). */
  began: number
  /** Whether its reading began: one kept nowhere begins as it sends (`beginsLater`), else at once. */
  private begun = true
  private oldest = Infinity
  private missed = false
  private answersFailure = false
  private cancelled: Error | undefined
  private readonly out = new Set<Promise<unknown>>()
  private readonly counts = new Set<CountsShared>()
  private readonly outermost: BuildRecord
  private ended = false
  /** The outermost build's runtimes, by what tells their engines apart; none once it ended. */
  private runtimes: Map<object, ProcessRuntime> | undefined = new Map()

  private constructor(private readonly now: () => number) {
    this.began = now()
    this.outermost = BuildRecord.current()?.outermost ?? this
  }

  /**
   * The build ended: it lets go of what it holds of its call, and what outlives it hands it nothing
   * more. On Node 22 every promise the build made holds this record, a kept diagram's for good, and
   * through these the runtime of the whole call: a cancellation by the frames of its stack.
   */
  private ends(): void {
    this.ended = true
    this.counts.clear()
    this.runtimes = undefined
    this.cancelled = undefined
  }

  /**
   * The runtime every build under the outermost one reads the engine `key` stands for through, built
   * by `build` on the first ask. A read that outlives the outermost build builds one of its own.
   */
  runtimeBy(key: object, build: () => ProcessRuntime): ProcessRuntime {
    const { runtimes } = this.outermost
    const runtime = runtimes?.get(key) ?? build()
    runtimes?.set(key, runtime)
    return runtime
  }

  /** The build waited until now and sent nothing before: its reading begins here. */
  begins(): void {
    this.began = this.now()
    this.begun = true
  }

  /**
   * The build is kept nowhere, so its own start says nothing of its answer: its reading begins with
   * the first request it sends itself (`sends`), and where it only asks floors, it is as old as
   * these. A list that waited its turn in it is so as old as its turn, never as the call that asked.
   */
  beginsLater(): void {
    this.begun = false
  }

  /** The build sends the engine a request of its own (`SERVER_PLATFORM`). */
  sends(): void {
    if (!this.begun) this.begins()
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

  /**
   * The build misses a part none of its reads tells of: a board that is not final
   * (data/board-data.ts) or leaves a failed read out (data/board-reads.ts), a process screen that
   * names a part it did not read (data/screens/process-screen-data.ts).
   */
  misses(): void {
    this.missed = true
  }

  /** The build took a floor's answer, `ageless` where it only identifies something (`asks`). */
  took({ at, whole }: Built<unknown>, ageless: boolean): void {
    if (!ageless) this.oldest = Math.min(this.oldest, at)
    if (!whole) this.misses()
  }

  /** The build reads through `counts`, a part of the call's runtime that may hand it older ones. */
  shares(counts: CountsShared): void {
    if (!this.ended) this.counts.add(counts)
  }

  /**
   * The build answers with `error`, a failure its floor keeps: that is the whole answer, and what
   * does without it, however deep below, is as old as it.
   */
  answersWith(error: unknown): void {
    if (typeof error === "object" && error !== null) keptFailures.set(error, this.since())
    letGoOfFrames(error)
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

  /**
   * A read failed: a gap, but for a cancellation, which fails the build, and for an answer: a
   * missing resource, or a failure its floor keeps, as old as that floor's answer.
   */
  private failed(error: unknown): void {
    if (this.cancelledBy(error)) return
    const keptSince = keptFailures.get(error as object)
    if (keptSince !== undefined) this.oldest = Math.min(this.oldest, keptSince)
    else if (!isMissingResource(error)) this.misses()
  }

  /** Whether `error` is the caller's cancellation, which the build then fails with. */
  private cancelledBy(error: unknown): boolean {
    const cancellation = cancellationOf(error)
    if (!this.ended) this.cancelled ??= cancellation
    return cancellation !== undefined
  }

  /**
   * When the oldest read the build stands on so far was sent: at the latest as its reading began, or
   * where it reads nothing at all, as it started.
   */
  private since(): number {
    const asked = Math.min(this.oldest, ...[...this.counts].map((part) => part.sharedSince()))
    return this.begun || asked === Infinity ? Math.min(this.began, asked) : asked
  }

  /**
   * `answer` with the time it names at its top moved back to its oldest read where it names a later
   * one. Here alone a shown time is corrected, for every floor, view, feed and tool: whatever its
   * builder names, no answer looks younger than a read it stands on, a request the builder sent past
   * the engine contract among them (`sends`). One a floor keeps moves once, so every call it answers
   * gets the same.
   */
  asOld<T>(answer: T): T {
    if (typeof answer !== "object" || answer === null) return answer
    const since = this.since()
    const known = movedBack.get(answer)
    if (known?.since === since) return known.answer as T
    const named = answer as Readonly<Record<string, unknown>>
    const late = TIMES.filter((name) => millisOf(named[name]) > since)
    if (late.length === 0) return answer
    const moved = movedTo(since, answer, late)
    movedBack.set(answer, { since, answer: moved })
    return moved as T
  }

  private whole(): boolean {
    return this.answersFailure || (!this.missed && this.out.size === 0)
  }
}

/** The answer of `read` for the build that asks, which learns its age, unless `ageless`, and its gap. */
export function told<T, V>(
  read: Promise<Built<T>>,
  valueOf: (value: T) => V,
  ageless = false,
): Promise<V> {
  BuildRecord.current()?.asks(read, ageless)
  const answer = read.then(({ value }) => valueOf(value))
  // A build that failed before it waited on this read leaves its failure to nobody.
  answer.catch(() => undefined)
  return answer
}
