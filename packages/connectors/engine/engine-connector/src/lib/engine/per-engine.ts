import type { Client } from "@miragon/pulse-c7-client"
import { callerCacheKey } from "@miragon/pulse-widget-shell/server"
import { BuildRecord, type Built } from "./build-record.js"
import { intervalBefore, noteDrop } from "./calls-before-writes.js"
import type { ResolvedContractEngine } from "./resolve-engine.js"
import { cancellationOf } from "./runtime-errors.js"

/**
 * The engine client behind `client`: every call reaches its engine through a per-call view
 * (`withCallerSignal`, bound to the MCP request's signal) that shares the client's interceptors,
 * so what the module keeps per engine keys on them, not on the view, and the tools and the feeds
 * share it per configured engine. A stand-in client without interceptors keys on itself.
 */
export function engineClientKey(client: Client): object {
  const { interceptors } = client as Partial<Pick<Client, "interceptors">>
  return interceptors ?? client
}

/**
 * What the module keeps per configured engine keys on, for an engine a dialect-neutral read
 * resolved (`resolveRuntimeEngine`): a Camunda 7 engine's client (`engineClientKey`), else its
 * backend.
 */
export function runtimeEngineKey(
  engine: { readonly client: Client } | ResolvedContractEngine,
): object {
  return "client" in engine ? engineClientKey(engine.client) : engine.backend
}

/**
 * A read the caller that started it cancelled (its MCP request's signal), not the engine, on
 * either wire the server reads (`cancellationOf`).
 */
function isCancelled(error: unknown): boolean {
  return cancellationOf(error) !== undefined
}

interface CallerCacheOptions {
  /**
   * Entries per owner and CALLER (per engine client for a caller cache); past it the caller's least
   * recently used one goes, so one caller's reads never evict another's.
   */
  maxEntries: number
  /**
   * Callers kept per owner, counting only a caller that holds a kept answer (one whose reads
   * failed or were refused takes no place); past it the least recently active caller's entries go,
   * all of them. An owner keeps `maxEntries` × `maxCallers` answers at most. The calls that name no
   * caller and send no token (on a server without OAuth) share one caller, which keeps that whole
   * bound itself, so where they mix with calls that send one, an owner keeps up to twice as many.
   */
  maxCallers: number
  /**
   * How long an entry answers, from the oldest read it stands on; default: for good. Past it an entry
   * takes no place once the cache keeps an answer: keeping one drops every caller's entries past
   * theirs, once a TTL at most (`dropExpired`), so as it keeps an answer a cache holds none read
   * more than about two TTLs before, bounds or none. Between its keeps only a call for an expired
   * answer drops it, or, with `dropOnWrite`, a write: an idle cache holds its last ones until it
   * keeps one again.
   */
  ttlMs?: number
  /** The clock the TTL reads (tests pass their own). */
  now?: () => number
}

/** Answers `id` from the cache, or from `read` (which reaches the engine through `client`). */
export interface CallerCache<T> {
  (client: Client, id: string, read: () => Promise<T>): Promise<T>
  /** This caller's kept answer of `id` while it answers, without reading (`HeldCache.peek`). */
  readonly peek: (client: Client, id: string) => T | undefined
}

export interface OwnerCacheOptions<T> extends CallerCacheOptions {
  /**
   * Whether a value that answered stays for the TTL; default: every one its build read whole
   * (`BuildRecord`), and never one it did not. A value it refuses answers the calls that shared its
   * read and goes then.
   */
  keep?: (value: T) => boolean
  /**
   * When a read the value holds was sent that its build's record cannot know: the time a range is
   * fixed at, a read of the engine apart from any floor. The TTL runs from it where it is older than
   * the oldest read the record knows. Default: none.
   */
  readAt?: (value: T) => number
  /**
   * Whether a write to its owner's engine drops every caller's entries of that owner
   * (`dropAfterWrite`), so the next read after it reads anew: a write that answered or may have
   * applied, never one the engine refused. Default: no.
   */
  dropOnWrite?: boolean
  /**
   * Whether a read still out answers every call that asks meanwhile, however long it is out: for one
   * that waits its engine's turn, which a call repeated meanwhile would queue for again. Once it
   * answered it ages as any other, from its turn where it took one (`createTurn`), so one that reads
   * longer than the TTL is not kept. Default: no, a read out longer than the TTL answers no further
   * call.
   */
  waitsTurn?: boolean
  /**
   * Whether an answer only identifies something (a definition's diagram, the process a key names):
   * what is built on it is no older for it, and a build that does without it where it fails misses a
   * part only if it says so (`optional`, `enrichment`). Its own TTL runs as any other's. A further
   * such floor is a decision (`ageless-floors.test.ts`). Default: no.
   */
  ageless?: boolean
  /**
   * Whether every caller shares the owner's entries, as one caller that keeps the owner's whole
   * bound (`maxEntries` × `maxCallers`): for an engine every caller reads through the server's one
   * client, a Camunda 8 cluster's (owner decision Q9 of #767), where each caller would read the
   * same answer again. Default: no, each caller keeps its own.
   */
  shared?: boolean
}

/** Answers `id` of `owner` from the cache, or from `read`. */
export interface OwnerCache<T> {
  (owner: object, id: string, read: () => Promise<T>): Promise<T>
  /** This caller's kept answer of `id` while it answers, without reading (`HeldCache.peek`). */
  readonly peek: (owner: object, id: string) => T | undefined
}

interface Entry<T> {
  read: Promise<Built<T>>
  at: number
}

/** An entry whose read answered and stays, with its answer. */
interface Kept<T> extends Entry<T> {
  readonly built: Built<T>
}

/**
 * One owner's entries: the reads still out, by caller and id, and each caller's kept answers by
 * id, least recently used first, its callers least recently active first. A caller enters the
 * kept ones with its first kept answer and leaves them with its last. `sweptAt` is when the kept
 * answers past their TTL were last dropped.
 */
interface OwnerEntries<T> {
  readonly out: Map<string, Entry<T>>
  readonly kept: Map<string, Map<string, Kept<T>>>
  sweptAt: number
  /** The number of the drop that made them (`noteDrop`); 0 before the first. */
  readonly since: number
  /** Whether a later drop took them off the cache: a read still out is then kept nowhere. */
  dropped: boolean
}

const noEntries = <T>(since: number): OwnerEntries<T> => ({
  out: new Map(),
  kept: new Map(),
  sweptAt: -Infinity,
  since,
  dropped: false,
})

/** What drops an owner's entries of each cache made with `dropOnWrite`, by the drop's number. */
const droppedOnWrite = new Set<(owner: object, drop: number) => void>()

/**
 * After a write to the engine `owner` stands for (an engine client's interceptors,
 * `engineClientKey`): every caller's entries of that owner in the caches made with `dropOnWrite`
 * go, so the views a write changed read anew. Every other cache keeps its entries. The tool calls
 * under way share what they read from then on among themselves alone (`intervalBefore`): it may
 * hold counts from before the write, which no caller told to check the state may get.
 */
export function dropAfterWrite(owner: object): void {
  const drop = noteDrop()
  for (const dropFrom of droppedOnWrite) dropFrom(owner, drop)
}

/** Sets `key` of `map` to `value` as its most recently used. */
function touch<K, V>(map: Map<K, V>, key: K, value: V): V {
  map.delete(key)
  map.set(key, value)
  return value
}

/** Drops the least recently used of `map` until it holds `max` at most. */
function trim(map: Map<unknown, unknown>, max: number): void {
  for (const oldest of map.keys()) {
    if (map.size <= max) break
    map.delete(oldest)
  }
}

/** One read of a held cache (`createHeldCache`): its answer, and how to take it off the cache. */
export interface HeldRead<T> {
  readonly read: Promise<T>
  /**
   * Takes the read this call waits on off the cache while it is still out (a call that joined a
   * kept answer takes that answer off): the next call reads anew and the read's answer is kept
   * nowhere, while the calls that share it still wait on it. For a read its caller gave up on while
   * it is out (a board's deadline cut it).
   */
  release(): void
}

/** Answers `id` of `owner` from the cache, or from `read`, with the handle that releases it. */
export interface HeldCache<T> {
  (owner: object, id: string, read: () => Promise<T>): HeldRead<T>
  /**
   * This caller's kept answer of `id` of `owner` while it answers, without reading and without
   * waiting: none while its read is out, failed or was refused, or once its TTL ran out.
   */
  readonly peek: (owner: object, id: string) => T | undefined
}

/** Takes `entry` out of `slot` of `entries`, only while the slot still holds it. */
const releaseOf =
  <T>(entries: Map<string, Entry<T>>, slot: string, entry: Entry<T>) =>
  (): void => {
    if (entries.get(slot) === entry) entries.delete(slot)
  }

/**
 * A call that shares `hit`, a read another call started: when THAT call was cancelled, it reads
 * again through its own view (`again`), so only its own cancellation fails it. Its release takes
 * off whichever read it waits on.
 */
function joined<T>(
  hit: Entry<T>,
  release: () => void,
  again: () => HeldRead<Built<T>>,
): HeldRead<Built<T>> {
  let retried: HeldRead<Built<T>> | undefined
  return {
    read: hit.read.catch((error: unknown) => {
      if (!isCancelled(error)) throw error
      retried = again()
      return retried.read
    }),
    release: () => {
      release()
      retried?.release()
    },
  }
}

/** The entries `caches` keeps under `key`, made empty on its first read. */
function entriesOf<T>(caches: WeakMap<object, OwnerEntries<T>>, key: object): OwnerEntries<T> {
  const known = caches.get(key)
  if (known) return known
  const entries = noEntries<T>(0)
  caches.set(key, entries)
  return entries
}

/**
 * The entries of each owner the call under way reads: every call's, or where it began before a
 * write dropped them, those of the calls that began in its interval (`intervalBefore`). With
 * `dropOnWrite` such a write drops them (`dropAfterWrite`), what those calls read since an earlier
 * one too.
 */
function entriesPerCall<T>(dropOnWrite: boolean): (owner: object) => OwnerEntries<T> {
  const caches = new WeakMap<object, OwnerEntries<T>>()
  /** What the calls under way since before an owner's last drop read, by the interval they began in. */
  const before = new WeakMap<object, WeakMap<object, OwnerEntries<T>>>()
  if (dropOnWrite) {
    droppedOnWrite.add((owner, drop) => {
      entriesOf(caches, owner).dropped = true
      caches.set(owner, noEntries(drop))
      before.delete(owner)
    })
  }
  return (owner) => {
    const entries = entriesOf(caches, owner)
    const interval = intervalBefore(entries.since)
    if (interval === undefined) return entries
    const shared = before.get(owner) ?? new WeakMap<object, OwnerEntries<T>>()
    before.set(owner, shared)
    return entriesOf(shared, interval)
  }
}

/**
 * Takes `caller`'s kept answer of `id` out of `callers` while it is still `kept`, and the caller
 * with its last one.
 */
const forgetOf =
  <T>(callers: OwnerEntries<T>["kept"], caller: string, id: string, kept: Kept<T>) =>
  (): void => {
    const mine = callers.get(caller)
    if (mine?.get(id) !== kept) return
    mine.delete(id)
    if (mine.size === 0) callers.delete(caller)
  }

/** How a cache tells its answers past their TTL: its TTL, its clock and whether an entry answers. */
interface Expiry<T> {
  readonly ttlMs: number
  readonly now: () => number
  readonly answers: (entry: Entry<T>) => boolean
}

/**
 * Drops every caller's kept answers of `entries` past their TTL, and a caller left with none, once
 * a TTL at most, as an answer is kept (nothing else calls it): an answer past its TTL never answers
 * again, so at a keep that sweeps it gives up its place before the bound evicts a live one (an LRU
 * bound alone would evict a live answer before it; between two sweeps it still may), and a cache
 * without an entry bound (`maxEntries: Infinity`, a cluster's count of a process's jobs without
 * retries) holds, as it keeps an answer, only those read in about the two TTLs before; an idle one
 * holds its last answers until it keeps one again.
 */
function dropExpired<T>(entries: OwnerEntries<T>, { ttlMs, now, answers }: Expiry<T>): void {
  if (!Number.isFinite(ttlMs) || now() - entries.sweptAt < ttlMs) return
  entries.sweptAt = now()
  for (const [caller, mine] of entries.kept) {
    for (const [id, kept] of mine) if (!answers(kept)) mine.delete(id)
    if (mine.size === 0) entries.kept.delete(caller)
  }
}

/**
 * Keeps `kept` as `caller`'s most recently used answer of `id`, the caller as the most recently
 * active of `callers`, each within its bound: `entries` answers per caller, `max` callers.
 */
function keepAnswer<T>(
  callers: OwnerEntries<T>["kept"],
  { caller, id, kept }: { caller: string; id: string; kept: Kept<T> },
  { entries, max }: { entries: number; max: number },
): void {
  const mine = touch(callers, caller, callers.get(caller) ?? new Map<string, Kept<T>>())
  touch(mine, id, kept)
  trim(mine, caller === "" ? entries * max : entries)
  trim(callers, max)
}

/** A read as a cache runs it, on the record of its own build. */
type RecordedRead<T> = (record: BuildRecord) => Promise<T>

/** What a cache keeps: each answer as its build's record knows it (`BuildRecord`). */
export interface BuiltCache<T> {
  (owner: object, id: string, read: RecordedRead<T>): HeldRead<Built<T>>
  readonly peek: (owner: object, id: string) => Built<T> | undefined
}

/** The reads a floor (floor.ts) and `createHeldCache` keep, before a build that asks notes them. */
export function createBuiltCache<T>({
  maxEntries,
  maxCallers,
  ttlMs = Infinity,
  now = () => Date.now(),
  keep = () => true,
  readAt = () => Infinity,
  dropOnWrite = false,
  waitsTurn = false,
  shared = false,
}: OwnerCacheOptions<T>): BuiltCache<T> {
  const entriesNow = entriesPerCall<T>(dropOnWrite)
  const bounds = { entries: maxEntries, max: maxCallers }
  const answers = (entry: Entry<T> | undefined): entry is Entry<T> =>
    entry !== undefined && now() - entry.at < ttlMs
  const expiry: Expiry<T> = { ttlMs, now, answers }
  // The calls that name no caller share "" already, which keeps the owner's whole bound.
  const callerOf = shared ? () => "" : callerCacheKey
  // Async, so even a synchronous failure reaches the callers as a rejection.
  const buildOf = async (read: RecordedRead<T>): Promise<Built<T>> => {
    const built = await BuildRecord.around(async (record) => record.asOld(await read(record)), now)
    return { ...built, at: Math.min(built.at, readAt(built.value)) }
  }
  const held = (owner: object, id: string, read: RecordedRead<T>): HeldRead<Built<T>> => {
    const caller = callerOf()
    const entries = entriesNow(owner)
    const kept = entries.kept.get(caller)?.get(id)
    if (kept !== undefined) {
      const forget = forgetOf(entries.kept, caller, id, kept)
      if (answers(kept)) {
        keepAnswer(entries.kept, { caller, id, kept }, bounds)
        return joined(kept, forget, () => held(owner, id, read))
      }
      forget()
    }
    const slot = JSON.stringify([caller, id])
    const out = entries.out.get(slot)
    if (answers(out)) {
      return joined(out, releaseOf(entries.out, slot, out), () => held(owner, id, read))
    }
    const entry: Entry<T> = { at: waitsTurn ? Infinity : now(), read: buildOf(read) }
    entries.out.set(slot, entry)
    const release = releaseOf(entries.out, slot, entry)
    entry.read.then((built) => {
      const answer: Kept<T> = { read: entry.read, at: built.at, built }
      const stands = entries.out.get(slot) === entry && !entries.dropped && answers(answer)
      release()
      if (!stands || !built.whole || !keep(built.value)) return
      dropExpired(entries, expiry)
      keepAnswer(entries.kept, { caller, id, kept: answer }, bounds)
    }, release)
    return { read: entry.read, release }
  }
  const peek = (owner: object, id: string): Built<T> | undefined => {
    const kept = entriesNow(owner).kept.get(callerOf())?.get(id)
    return answers(kept) ? kept.built : undefined
  }
  return Object.assign(held, { peek })
}

/**
 * Reads kept per owner (an engine client's interceptors, a board, whatever the reads belong to)
 * and per CALLER: under passthrough auth the engine decides per token what a caller may read (with
 * `shared`, every caller as one, for an engine that answers every caller alike).
 * Each caller's entries have a bound of their own (`maxEntries`), and an owner keeps its
 * `maxCallers` most recently active callers, so one caller's reads never evict another's.
 * Concurrent calls share one read; a failed read is not kept, and neither is a value `keep`
 * refuses, nor a read its call released while it was out (`HeldRead.release`), and a caller whose
 * reads were none of them kept takes no caller's place. A shared read runs on the signal of the
 * call that started it: when THAT call is cancelled, the read is dropped and a joiner reads again
 * through its own view, so only its own cancellation fails it. With `dropOnWrite`, a write to the
 * owner's engine drops the owner's entries of every caller (`dropAfterWrite`): a read in flight
 * then answers its callers and is kept no longer, and the calls under way share their later reads
 * among themselves alone.
 *
 * Every read runs on a record of its own (`BuildRecord`), from which the cache learns two facts no
 * author states: an answer's TTL runs from the oldest read it stands on, another cache's answer
 * among them, and an answer that misses a part is kept for no one. Where such a read asks a cache in
 * its turn, that one's answer tells it its own age and gap, so both hold however deep reads build on
 * reads. `readAt` and `keep` state what a record cannot know: the older time counts, and an answer
 * stays where both keep it.
 */
export function createHeldCache<T>(options: OwnerCacheOptions<T>): HeldCache<T> {
  const { ageless = false } = options
  const cached = createBuiltCache(options)
  const held = (owner: object, id: string, read: () => Promise<T>): HeldRead<T> => {
    const built = cached(owner, id, read)
    BuildRecord.current()?.asks(built.read, ageless)
    const answer = built.read.then(({ value }) => value)
    // A build that failed before it waited on this read leaves its failure to nobody.
    answer.catch(() => undefined)
    return {
      read: answer,
      release: () => {
        built.release()
      },
    }
  }
  const peek = (owner: object, id: string): T | undefined => {
    const built = cached.peek(owner, id)
    if (built === undefined) return undefined
    BuildRecord.current()?.took(built, ageless)
    return built.value
  }
  return Object.assign(held, { peek })
}

/** Reads kept per owner and per caller (`createHeldCache`, without the handle). */
export function createOwnerCache<T>(options: OwnerCacheOptions<T>): OwnerCache<T> {
  const held = createHeldCache(options)
  return Object.assign(
    (owner: object, id: string, read: () => Promise<T>) => held(owner, id, read).read,
    {
      peek: held.peek,
    },
  )
}

/** Reads kept per engine client and per caller (`createOwnerCache`, the client its owner). */
export function createCallerCache<T>(options: OwnerCacheOptions<T>): CallerCache<T> {
  const cached = createOwnerCache<T>(options)
  return Object.assign(
    (client: Client, id: string, read: () => Promise<T>) =>
      cached(engineClientKey(client), id, read),
    { peek: (client: Client, id: string) => cached.peek(engineClientKey(client), id) },
  )
}

/** A turn on the engine behind `client` for `read` (`createGate`). */
type Gate = <T>(client: Client, read: () => Promise<T>) => Promise<T>

/**
 * A turn on the configured engine `owner` stands for (`runtimeEngineKey`: a Camunda 7 engine's
 * client, a cluster's backend) for `read` (`createOwnerGate`).
 */
export type OwnerGate = <T>(owner: object, read: () => Promise<T>) => Promise<T>

/**
 * A gate of its own over the engines' owners: runs `read` once every earlier read through THIS
 * gate on the same owner has settled, one at a time per configured engine, whoever asks, while a
 * read through another gate never waits for it. For reads that load the engine's database; a
 * queued read whose caller has gone fails fast on its cancelled signal. A read never passes its
 * gate from inside its own turn: it would wait for itself.
 */
export function createOwnerGate(): OwnerGate {
  const turns = new WeakMap<object, Promise<void>>()
  return (owner, read) => {
    const turn = (turns.get(owner) ?? Promise.resolve()).then(read)
    turns.set(
      owner,
      turn.then(
        () => undefined,
        () => undefined,
      ),
    )
    return turn
  }
}

/** A gate of its own over Camunda 7 engines (`createOwnerGate`), each keyed on its client. */
export function createGate(): Gate {
  const gate = createOwnerGate()
  return (client, read) => gate(engineClientKey(client), read)
}

/**
 * A gate of its own (`createGate`) for whole reads of a cache made with `waitsTurn`, each of which
 * sends nothing before its turn: the read begins as its turn comes, so its answer is as old as its
 * reading and no older for its wait.
 */
export function createTurn(): Gate {
  const gate = createGate()
  return (client, read) =>
    gate(client, () => {
      BuildRecord.current()?.begins()
      return read()
    })
}

/**
 * The gate of the single reads that sort or sum the engine's history (`createGate`): the process
 * flow's Throughput statistics and a process's numbers' median and P90 ranks.
 */
export const oneAtATime: Gate = createGate()
