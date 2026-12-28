/**
 * How this module reads an engine: a `floor` keeps an expensive answer 30 s, a `view` builds one and
 * keeps it nowhere, and an `enrichment` is the one way to do without a read that failed. Each is
 * defined once, at module level, by how it reads: `read` gets the engine, its runtime and its
 * arguments, and nothing of the call that asks. What it learned of the answer (`BuildRecord`) holds
 * for every one of them, and no author states it:
 *
 * - an answer is as old as the oldest read it stands on, one another floor kept among them: a floor
 *   lets it go 30 s after that read, and the time it names at its top is that read's (`asOld`);
 * - an answer that misses a part is kept for no one: a part is missing where an enrichment, a read
 *   of the contract or another floor failed or was still out as the answer was built, whoever caught
 *   the failure; a missing resource is an answer, and the caller's own cancellation fails the build;
 * - a write on the engine drops it for every caller, unless its floor says `outlivesWrites`.
 *
 * A floor keeps per configured engine and per CALLER (`callerCacheKey`: a renewed token reads anew,
 * under passthrough auth the engine decides per token what a caller may read), a Camunda 8 cluster's
 * for every caller alike, since they all read it through the server's one client (owner decision Q9
 * of #767). The calls that ask while a read is out share it.
 */

import type { Client } from "@miragon/pulse-c7-client"
import type { C7Runtime } from "@miragon/pulse-c7-core/runtime"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import { BuildRecord, type Built, type TimeName } from "./build-record.js"
import {
  answerOf,
  KEEPS_NO_FAILURE,
  type KeepsFailure,
  type Outcome,
  outcomeOf,
} from "./kept-failures.js"
import { createBuiltCache, type OwnerGate, runtimeEngineKey } from "./per-engine.js"
import type { RuntimeEngine } from "./resolve-engine.js"
import { cancellationOf } from "./runtime-errors.js"
import { partOf } from "./runtime-parts.js"

/** How long a floor keeps an answer, from the oldest read it stands on. */
const FLOOR_MS = 30_000

/** A Camunda 7 engine as a floor of its REST API reads it: anything that holds its client. */
export interface Camunda7 {
  readonly client: Client
}

type Engine = Camunda7 | RuntimeEngine

/** What a read of a floor or a view reads through. */
export interface Reading<On extends Engine = RuntimeEngine> {
  readonly engine: On
  /**
   * The engine's runtime, on a cluster a part of the one the whole feed or tool reads through, so it
   * shares what that read already. Each of its reads that fails leaves a part of the answer out,
   * whoever catches it. It is built as it is first asked for, so a read that refuses its arguments
   * before it names it builds none.
   */
  readonly runtime: [On] extends [Camunda7] ? C7Runtime : ProcessRuntime
  /**
   * When this read's own requests are sent. An answer that shows a time names it at its top, as
   * `asOf` or `fetchedAt`, which then moves back to the oldest read it stands on. A window counted
   * here ends at it; one over the rows of another floor ends at the time that floor's answer names.
   */
  readonly sentAt: Date
}

/** How an answer is read: all it may depend on is the engine and its `args`. */
export type Read<On extends Engine, Args, T> = (reading: Reading<On>, args: Args) => Promise<T>

type Asked<Args> = [undefined] extends [Args] ? [args?: Args] : [args: Args]

/** Asks for the answer of `args` on `engine`. */
export type View<On extends Engine, Args, T> = (engine: On, ...args: Asked<Args>) => Promise<T>

/** Asks for the answer of `args` on `engine`: the one kept, else one read now. */
export interface Floor<On extends Engine, Args, T> extends View<On, Args, T> {
  /** The answer kept for `args`, without reading and without waiting: none while it is out. */
  readonly peek: (engine: On, ...args: Asked<Args>) => T | undefined
}

/** What plain data is made of: what a key holds whole. */
type Data = Primitive | readonly Data[] | DataFields
type Primitive = string | number | boolean | null | undefined
interface DataFields {
  readonly [field: string]: Data
}

/** `T` with a function, which every class instance and Map has, and what no key holds left out. */
type Plain<T> = T extends Primitive
  ? T
  : T extends (...args: never) => unknown
    ? never
    : T extends object
      ? { [K in keyof T]: Plain<T[K]> }
      : never

/** How a floor differs from the common one; each word names the floor it exists for. */
interface FloorWords<On extends Engine, Args, T> {
  /**
   * It keeps its 30 s through a write on the engine: what the engine says it is
   * (screens/engine-screen-data.ts), which no write changes, and the web app's lists and screens
   * whose numbers a page refreshes itself (screens/instance-list-data.ts).
   */
  readonly outlivesWrites?: true
  /**
   * It only identifies something, the process a list's key names (screens/listed-process.ts), so
   * what is built on it is no older for it. A further one is a decision (ageless-floors.test.ts).
   */
  readonly ageless?: true
  /**
   * A failure it keeps as an answer: a cluster's list of processes past its cap, which each read
   * would fail again after 20 pages (screens/engine-screen-data.ts, owner decision Q1 of #941).
   */
  readonly keepsFailure?: KeepsFailure
  /**
   * What identifies the answer, where `args` hold more: the incident scan's check on a miss
   * (cluster-incident-scan.ts). Arguments that are no plain data compile only with it.
   */
  readonly by?: (args: Args) => Data
  /**
   * Whether an answer another call read serves these `args`; one that does not is let go and read
   * anew: a process's numbers up to a now before the asked range begins (process-stats-floor.ts).
   */
  readonly serves?: (answer: T, args: Args) => boolean
  /**
   * The turn a read waits for, where it waits for one: reads that load the engine too much at once,
   * the instance lists by variable conditions (screens/instance-list-data.ts) and a process's
   * numbers. Its reading begins with its turn, and however long it waits, it answers every call that
   * asks meanwhile. A read never asks for its own turn again: it would wait for itself.
   */
  readonly turn?: (args: Args, engine: On) => OwnerGate | undefined
  /** How long it keeps an answer in place of 30 s: the hour of activity-throughput.ts. */
  readonly lasts?: number
  /**
   * Its bounds, per engine 8 answers a caller and 32 callers unless it says otherwise, a cluster's
   * callers sharing the product; past them the least recently used goes: a key's versions, however
   * many (element-counts.ts).
   */
  readonly holds?: { readonly answers?: number; readonly callers?: number }
}

/** A floor's words: none are needed where its `args` are plain data, else `by` is. */
type Words<On extends Engine, Args, T> = [Args] extends [Plain<Args>]
  ? [words?: FloorWords<On, Args, T>]
  : [words: FloorWords<On, Args, T> & Required<Pick<FloorWords<On, Args, T>, "by">>]

/** `T` with a time it names anywhere but in a list's rows left out. */
type Untimed<T> = unknown extends T
  ? T
  : T extends Primitive | Date | ((...args: never) => unknown) | readonly unknown[]
    ? T
    : { [K in keyof T]: K extends TimeName ? never : Untimed<T[K]> }

/** `T`, unless it names its time below its top alone, where it stays younger than its reads. */
type TimedAtTop<T> = [Extract<keyof T, TimeName>] extends [never] ? Untimed<T> : T

/** `args` as a key: its fields in one order, one left out and one undefined alike. */
function keyOf(args: Data): string {
  return JSON.stringify(args ?? null, (_, value: Data) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => (left < right ? -1 : 1)))
      : value,
  )
}

/** `runtime` telling `record` of each of its reads: that it was sent, and that it failed. */
function watched<R extends ProcessRuntime>(runtime: R, record: BuildRecord): R {
  return new Proxy(runtime, {
    get(target, name) {
      const member: unknown = Reflect.get(target, name, target)
      if (typeof member !== "function") return member
      return (...args: unknown[]): unknown => {
        const answer: unknown = Reflect.apply(member, target, args)
        if (!(answer instanceof Promise)) return answer
        record.sends()
        record.waitsOn(answer)
        return answer
      }
    },
  })
}

/** What a read of `engine` on `record` reads through; a read that takes no runtime builds none. */
function readingOf<On extends Engine>(engine: On, record: BuildRecord): Reading<On> {
  let runtime: ProcessRuntime | undefined
  const reading = {
    engine,
    sentAt: new Date(record.began),
    get runtime() {
      runtime ??= watched(partOf(engine), record)
      return runtime
    },
  }
  return reading as Reading<On>
}

/** The answer of `read` for the build that asks, which learns its age, unless `ageless`, and its gap. */
function told<T, V>(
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

/** What `read` answers, kept nowhere, the time it names that of its oldest read. */
function viewed<T>(read: (record: BuildRecord) => Promise<T>): Promise<T> {
  const build = async (record: BuildRecord): Promise<T> => {
    record.beginsLater()
    return record.asOld(await read(record))
  }
  return told(BuildRecord.around(build, Date.now), (answer) => answer)
}

/**
 * An answer built anew for each call and kept nowhere, as old and as whole as what it stands on: a
 * screen over floors, a later page of a list whose first page stands on one (`floor` of the same
 * `read`).
 */
export function view<T, Args = undefined, On extends Engine = RuntimeEngine>(
  read: Read<On, Args, T & TimedAtTop<T>>,
): View<On, Args, T> {
  return (engine, ...[args]) => viewed<T>((record) => read(readingOf(engine, record), args as Args))
}

/**
 * What a feed or a tool answers: a view opened here for every one of them, so an answer whose own
 * builder opens none names no later a time than its oldest read either, and all it reads goes
 * through one runtime of an engine. The time `read` names is the one at its answer's top.
 */
export function edgeView<T>(read: () => Promise<T>): Promise<T> {
  return viewed(read)
}

/** An answer kept 30 s: what it is by its `args`, how it is read by `read`, the rest by `words`. */
export function floor<T, Args = undefined, On extends Engine = RuntimeEngine>(
  read: Read<On, Args, T & TimedAtTop<T>>,
  ...[words = {}]: Words<On, Args, T>
): Floor<On, Args, T> {
  const { ageless, keepsFailure = KEEPS_NO_FAILURE, serves = () => true, turn, holds } = words
  const by = words.by ?? ((args: Args) => args as Data)
  const options = {
    maxEntries: holds?.answers ?? 8,
    maxCallers: holds?.callers ?? 32,
    ttlMs: words.lasts ?? FLOOR_MS,
    dropOnWrite: words.outlivesWrites !== true,
    waitsTurn: turn !== undefined,
  }
  const perCaller = createBuiltCache<Outcome<T>>(options)
  const perEngine = createBuiltCache<Outcome<T>>({ ...options, shared: true })
  const cacheOf = (engine: On) => ("client" in engine ? perCaller : perEngine)

  const build = (engine: On, args: Args, record: BuildRecord): Promise<Outcome<T>> => {
    const answered = async () => record.asOld<T>(await read(readingOf(engine, record), args))
    const outcome = () => outcomeOf(answered, keepsFailure)
    const gate = turn?.(args, engine)
    if (gate === undefined) return outcome()
    return gate(runtimeEngineKey(engine), () => {
      record.begins()
      return outcome()
    })
  }
  /** The first answer that serves `args`: this call's own at the latest. */
  const serving = async (engine: On, args: Args): Promise<Built<Outcome<T>>> => {
    let own = false
    const held = cacheOf(engine)(runtimeEngineKey(engine), keyOf(by(args)), (record) => {
      own = true
      return build(engine, args, record)
    })
    const built = await held.read
    if (own || "failure" in built.value || serves(built.value.answer, args)) return built
    held.release()
    return serving(engine, args)
  }
  const ask: View<On, Args, T> = (engine, ...asked) => {
    const [args] = asked as [Args]
    return told(serving(engine, args), answerOf, ageless)
  }
  const peek: Floor<On, Args, T>["peek"] = (engine, ...asked) => {
    const [args] = asked as [Args]
    const built = cacheOf(engine).peek(runtimeEngineKey(engine), keyOf(by(args)))
    if (built === undefined || "failure" in built.value) return undefined
    if (!serves(built.value.answer, args)) return undefined
    BuildRecord.current()?.took(built, ageless === true)
    return built.value.answer
  }
  return Object.assign(ask, { peek })
}

/**
 * What an answer shows beside its numbers and does without where `read` failed: null then, rendered
 * "—", never a 0 (invariant 7). The answer misses that part, so no floor keeps it and the next call
 * reads it again; the caller's own cancellation fails the call.
 */
export async function enrichment<T>(read: Promise<T>): Promise<T | null> {
  BuildRecord.current()?.waitsOn(read)
  try {
    return await read
  } catch (error: unknown) {
    if (cancellationOf(error) !== undefined) throw error
    return null
  }
}
