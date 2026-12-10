/**
 * Ambient request info for consumers WITHOUT a handler `ctx`: the per-caller caches
 * (`callerCacheKey`) and the engine passthrough-auth interceptor deep in a hey-api
 * chain. Without the middleware nothing is forwarded (passthrough fails with the engine's
 * 401) and every caller shares the "" cache partition, which is safe only because no
 * per-caller token reaches the engine. It also names the tool call under way
 * (`currentMcpCall`), on which what a call keeps for its own reads alone keys, and the reference
 * of a write under way (`currentOperationReference`). `/server` only: `node:async_hooks` must
 * never reach the widget bundle.
 */
import { AsyncLocalStorage } from "node:async_hooks"
import { createHash } from "node:crypto"
import { callerUserId } from "./caller.js"

export interface McpRequestInfo {
  authUserId?: string
  authorization?: string
}

/**
 * What the async work of a request reads: its caller's info, the tool call under way, and the
 * write it is, if it is one.
 */
interface McpScope {
  readonly info?: McpRequestInfo
  /** An object of its own per tool call; none outside one. */
  readonly call?: object
  /** The write's `operationReference` (write-audit.ts); none in a read. */
  readonly reference?: number
}

const storage = new AsyncLocalStorage<McpScope>()

export function getMcpRequestInfo(): McpRequestInfo | undefined {
  return storage.getStore()?.info
}

/**
 * The tool call under way: an object that stands for it alone, the same for all the work the
 * call started (what is still out when it answered included, which stays in it), another for
 * every other call, also of the same request; none outside a call. What a call keeps for its own
 * reads keys on it, so it serves no other call (c8-core's `CurrentCall`).
 */
export function currentMcpCall(): object | undefined {
  return storage.getStore()?.call
}

/** Runs `fn` as one tool call of its own, of the request under way: `mcp:tools/call`'s scope. */
export function runAsMcpCall<T>(fn: () => T): T {
  return storage.run({ ...storage.getStore(), call: {} }, fn)
}

/**
 * The `operationReference` the registrar minted for the write under way, the one its audit line
 * names: a cluster write that takes one sends it, so the cluster's records carry it too. None
 * outside a write.
 */
export function currentOperationReference(): number | undefined {
  return storage.getStore()?.reference
}

/** Runs `fn` as the write `reference` names, in the tool call under way. */
export function runAsWrite<T>(reference: number, fn: () => T): T {
  return storage.run({ ...storage.getStore(), reference }, fn)
}

/**
 * Hashed so no credential is kept. With passthrough auth the engine answers with each
 * caller's own permissions, so a cached answer must never serve another caller.
 */
export function callerCacheKey(): string {
  const info = getMcpRequestInfo()
  if (!info?.authUserId && !info?.authorization) return ""
  return createHash("sha256")
    .update(JSON.stringify([info.authUserId ?? null, info.authorization ?? null]))
    .digest("base64url")
}

/** The test seam: `fn` runs as one tool call (`currentMcpCall`) of the caller `info` names. */
export function runWithMcpRequestInfo<T>(info: McpRequestInfo, fn: () => T): T {
  return storage.run({ info, call: {} }, fn)
}

/** Structural, as the app's `mcp:*` hook hands it over. */
interface MiddlewareCtxLike {
  request?: { header(name: string): string | undefined }
  auth?: unknown
}

function deriveInfo(ctx: MiddlewareCtxLike): McpRequestInfo {
  const header = (name: string): string | undefined => {
    try {
      return ctx.request?.header(name)
    } catch {
      return undefined
    }
  }
  return {
    authUserId: callerUserId(ctx),
    authorization: header("Authorization") ?? header("authorization"),
  }
}

/** Structural so this module need not import the app. */
export interface McpMiddlewareHost {
  use(pattern: "mcp:*", fn: (ctx: unknown, next: () => Promise<void>) => Promise<void>): unknown
  use(
    pattern: "mcp:tools/call",
    fn: (ctx: unknown, next: () => Promise<unknown>) => Promise<unknown>,
  ): unknown
}

const installed = new WeakSet<McpMiddlewareHost>()

/**
 * Around every MCP request its caller's info, and around each tool call of it (a batch of the
 * 2025 protocol holds several) a call of its own (`currentMcpCall`).
 */
export function installMcpRequestContext(server: McpMiddlewareHost): void {
  if (installed.has(server)) return
  installed.add(server)
  server.use("mcp:*", (ctx, next) =>
    storage.run({ info: deriveInfo(ctx as MiddlewareCtxLike) }, next),
  )
  server.use("mcp:tools/call", (_ctx, next) => runAsMcpCall(next))
}
