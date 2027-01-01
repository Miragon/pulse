/**
 * The view's data layer: TanStack Query over the view host's `callTool`. ONE client per view
 * document (`ViewRoot`), keys `[...key, args]`, so a write invalidates by key prefix (the engine module's
 * `WRITE_POLICY`) and every reader of that prefix refetches.
 */
import { useCallback, useState } from "react"
import {
  hashKey,
  QueryClient,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
} from "@tanstack/react-query"
import { decodeToolResult } from "../protocol/tool-result.js"
import { classifyError, isPermanentError } from "./describe-error.js"
import { refusePlanStep } from "./plan-not-run.js"
import { readCall, type ReadContext } from "./read-call.js"
import { useViewHost, type ViewHost } from "./view-host.js"
import { writeCall } from "./write-call.js"

export { useQueryClient, type QueryClient } from "@tanstack/react-query"

/** TanStack's default for a read: three retries after the first attempt, its backoff 1, 2, 4 s. */
const READ_RETRIES = 3
/**
 * A read of an engine that says it is down (502, 503) or takes no connection: one retry, after
 * TanStack's backoff of one second, rides out a blip, so the view says so within two seconds
 * instead of loading for eight (#576); Try again reads it anew.
 */
const UNREACHABLE_RETRIES = 1

/**
 * How often a failed read is retried: never a refusal no retry changes (`isPermanentError`), nor
 * an engine the server cannot read as it is set up (`misconfigured`), which no retry within
 * seconds fixes, so the view says so at once; its Try again stays, to read it once it is fixed.
 */
function retriesOf(error: unknown): number {
  if (isPermanentError(error)) return 0
  switch (classifyError(error).kind) {
    case "misconfigured":
      return 0
    case "unreachable":
      return UNREACHABLE_RETRIES
    default:
      return READ_RETRIES
  }
}

/**
 * Reads stay fresh for 30 s; TanStack's three retries ride out a transient failure, one an engine
 * that is down, none a misconfigured engine or a permanent refusal (`isPermanentError`), which the
 * view shows at once. Writes keep TanStack's default: none is retried.
 */
export function createViewQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => failureCount < retriesOf(error),
      },
    },
  })
}

/** TanStack's query options; the key and the fetcher come from the tool and its args. */
export type ToolQueryOptions<TData> = Omit<
  UseQueryOptions<TData, Error, TData>,
  "queryKey" | "queryFn"
>

/**
 * What a read waits before it sends its call: one microtask, after which a read whose signal
 * aborted meanwhile sends none. React's StrictMode mounts a view twice in one go in development,
 * and TanStack cancels the first mount's read at once, so only the read it keeps is sent.
 */
export async function beforeSend(signal: AbortSignal): Promise<void> {
  await Promise.resolve()
  signal.throwIfAborted()
}

/**
 * A read's fetcher: `tool` with `args`, its call aborted by TanStack's signal, so a read no reader
 * waits for any more (the reader moved on, a cancel) aborts its call, which TanStack then shows as
 * no failure and never retries; one whose last reader left holds its call one macrotask for a
 * reader of the same key (`readCall`).
 */
const readOf =
  <TData>(callTool: ViewHost["callTool"], tool: string, args: object) =>
  async (context: ReadContext): Promise<TData> => {
    await beforeSend(context.signal)
    const result = await readCall((options) => callTool(tool, args, options), context)
    return decodeToolResult<TData>(result)
  }

/**
 * Reads `tool` with `args`; the cache key is `[...key, args]`. An `isError` answer fails the query,
 * which the client's rule retries, never a refusal of the view's own (`ViewDataOptions.isRefusal`).
 */
export function useToolQuery<TData>(
  key: readonly unknown[],
  tool: string,
  args: object,
  options: ToolQueryOptions<TData> & Pick<ViewDataOptions<TData>, "isRefusal"> = {},
): UseQueryResult<TData, Error> {
  const { callTool } = useViewHost()
  const { isRefusal, ...query } = options
  return useQuery<TData, Error, TData>({
    ...useRetryUnless(isRefusal),
    ...query,
    queryKey: [...key, args],
    queryFn: readOf<TData>(callTool, tool, args),
  })
}

/** One read of {@link useToolQueries}: `tool` with `args`, cached under `[...key, args]`. */
export interface ToolRead {
  key: readonly unknown[]
  tool: string
  args: object
}

/**
 * Reads a list of the same kind at once (one engine's feed per engine, say), in the order given:
 * each entry is the {@link useToolQuery} of its read, under the same cache key, so a widget that
 * reads one of them alone shares its answer. `options` hold for every read (`staleTime`: the age
 * at which a read that mounts again reads anew, as the widget that reads one alone may set it).
 */
export function useToolQueries<TData>(
  reads: readonly ToolRead[],
  options: Pick<ToolQueryOptions<TData>, "staleTime"> = {},
): Array<UseQueryResult<TData, Error>> {
  const { callTool } = useViewHost()
  return useQueries({
    queries: reads.map(({ key, tool, args }) => ({
      ...options,
      queryKey: [...key, args],
      queryFn: readOf<TData>(callTool, tool, args),
    })),
  })
}

export interface ToolMutationOptions {
  /** Query key prefixes to invalidate after a successful call (active readers refetch). */
  invalidateKeys?: readonly (readonly unknown[])[]
}

/**
 * Calls `tool` as a write that never plans; on success it invalidates `invalidateKeys` before
 * resolving. Its call takes no signal: a write sent is never cancelled. A write's plan (W7 (c) of
 * #842) sent nothing, so it fails the call, worded by `describeError`, and the console names
 * `useConfirmedWrite`, which runs the plan: no `onSuccess`, nothing invalidated. Where the
 * person's chat app asked them within the call, their no and an ask it handed back fail the call
 * as that hook's first call does (`plan-not-run.ts`).
 */
export function useToolMutation<TData = unknown, TArgs extends object = Record<string, unknown>>(
  tool: string,
  options?: ToolMutationOptions,
): UseMutationResult<TData, Error, TArgs> {
  const { callTool } = useViewHost()
  const client = useQueryClient()
  const keys = options?.invalidateKeys
  return useMutation<TData, Error, TArgs>({
    mutationFn: async (args) => {
      const answer = await writeCall<TData>(callTool, tool, args)
      refusePlanStep(tool, answer)
      return answer
    },
    onSuccess: async () => {
      if (!keys) return
      await Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })))
    },
  })
}

export interface ViewDataOptions<T> {
  /** An extra gate next to `ready`. */
  enabled?: boolean
  placeholderData?: ToolQueryOptions<T>["placeholderData"]
  /**
   * A refusal no retry changes that the kit does not know (`isPermanentError`) but the view does:
   * a code its feed's server leads a text with for what is not there (the engine module's
   * instance an engine does not know). The read never retries it by itself.
   */
  isRefusal?: ((error: unknown) => boolean) | undefined
}

export interface ViewDataResult<T> {
  data: T | null
  /** No data yet and the feed is fetching: the first paint of a self-fetching widget. */
  loading: boolean
  error: Error | null
  /** A new read at once, also while a failed fetch waits on its retry backoff. */
  refetch: () => void
  failureCount: number
  /** Set from the first failed attempt, while the query still retries. */
  failureReason: Error | null
  isFetching: boolean
  /** `data` is the previous args' answer while the current args' fetch runs or failed. */
  isPlaceholderData: boolean
}

/**
 * One widget serves a standalone view and a self-fetching page. The show tool's data SEEDS the
 * feed's cache entry, and the query stays live once `ready`: a write's invalidation, a retry or a
 * refresh re-reads the feed. Embedded (no `initialData`) it fetches `tool` with `args` under `key`.
 * A remounted old payload never rolls a refetched answer back; a new delivery replaces it.
 */
export function useViewData<T>(
  initialData: T | null | undefined,
  key: readonly unknown[],
  tool: string,
  args: object,
  ready: boolean,
  options: ViewDataOptions<T> = {},
): ViewDataResult<T> {
  const cacheKey = useStableKey([...key, args])
  useSeed(initialData, cacheKey)
  const query = useToolQuery<T>(key, tool, args, {
    placeholderData: options.placeholderData,
    enabled: ready && options.enabled !== false,
    isRefusal: options.isRefusal,
  })
  const data = query.data ?? initialData ?? null
  const refetch = useFreshRefetch(cacheKey, query.refetch)
  return {
    data,
    loading: !data && query.isEnabled && !query.isError,
    error: query.error,
    refetch,
    failureCount: query.failureCount,
    failureReason: query.failureReason,
    isFetching: query.isFetching,
    isPlaceholderData: query.isPlaceholderData,
  }
}

/**
 * The client's retry rule (`createViewQueryClient`'s, a test's none), narrowed by a refusal of the
 * view's own (`isRefusal`), which it never retries; read as TanStack reads it: a number that many
 * retries, `true` no end, none its three. Without `isRefusal` the client's rule stands as it is.
 */
function useRetryUnless(
  isRefusal: ((error: unknown) => boolean) | undefined,
): Pick<ToolQueryOptions<unknown>, "retry"> {
  const base = useQueryClient().getDefaultOptions().queries?.retry ?? READ_RETRIES
  if (isRefusal === undefined) return {}
  return {
    retry: (failureCount, error) =>
      !isRefusal(error) &&
      (typeof base === "function"
        ? base(failureCount, error)
        : base === true || (typeof base === "number" && failureCount < base)),
  }
}

/** `key`, kept by content: callers build `key`/`args` anew every render. */
export function useStableKey(key: unknown[]): unknown[] {
  const id = hashKey(key)
  const [stable, setStable] = useState({ id, key })
  if (stable.id !== id) setStable({ id, key })
  return stable.id === id ? stable.key : key
}

/** The content last seeded per key and client: an old payload must not win over a refetch. */
const lastSeeded = new WeakMap<QueryClient, Map<string, string>>()

function contentOf(value: unknown): string | undefined {
  try {
    return JSON.stringify(value)
  } catch {
    return undefined
  }
}

/** Written when the entry is empty, or when `seed` is content this client never seeded for the key. */
function seedToolQuery(client: QueryClient, queryKey: readonly unknown[], seed: unknown): boolean {
  const keyId = hashKey(queryKey)
  const seeded = lastSeeded.get(client) ?? new Map<string, string>()
  lastSeeded.set(client, seeded)
  const content = contentOf(seed)
  const delivered = content === undefined || seeded.get(keyId) !== content
  if (content !== undefined) seeded.set(keyId, content)
  if (!delivered && client.getQueryData(queryKey) !== undefined) return false
  client.setQueryData(queryKey, seed)
  return true
}

/**
 * Seeds in the render phase, before the query's observer reads the cache, as TanStack's own
 * `initialData` does. The last processed seed skips the content check while the same object
 * comes in render after render.
 */
function useSeed(seed: unknown, cacheKey: unknown[]): void {
  const client = useQueryClient()
  const keyId = hashKey(cacheKey)
  const [seen, setSeen] = useState<{ seed: unknown; keyId: string } | null>(null)
  if (seed == null || (seen?.seed === seed && seen.keyId === keyId)) return
  const written = seedToolQuery(client, cacheKey, seed)
  // Only a real change re-renders: an equal new object per render must not loop.
  if (written || seen?.keyId !== keyId) setSeen({ seed, keyId })
}

/**
 * TanStack restarts an in-flight fetch only over data; a key without data joins the running
 * retry chain and waits out its backoff. So cancel that chain first, then read.
 */
function useFreshRefetch(cacheKey: unknown[], refetchQuery: () => Promise<unknown>): () => void {
  const client = useQueryClient()
  return useCallback(() => {
    if (client.getQueryData(cacheKey) !== undefined) {
      void refetchQuery()
      return
    }
    void client.cancelQueries({ queryKey: cacheKey, exact: true }).then(() => refetchQuery())
  }, [client, cacheKey, refetchQuery])
}
