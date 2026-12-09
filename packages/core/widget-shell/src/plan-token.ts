/**
 * The token of a write's plan (W7 (c) of #842): the first call of a destructive or bulk write
 * answers it with its plan, and only a second call that carries it writes (write-plan.ts). The
 * server holds no plan, since it is stateless and may run as replicas: the token itself says what it
 * confirms, signed with HMAC-SHA256.
 *
 *   v1.<payload>.<mac>, both base64url; the payload's JSON holds k, the signing key's id; t, the
 *   tool; a, the SHA-256 of its canonical arguments; e, the engine it goes to; c, the caller's tag
 *   (an HMAC of the OAuth user, never the id itself); x, its expiry in Unix seconds.
 *
 * The keys come from `MCP_PLAN_KEYS`: the first signs, every one verifies, so a key rotates as the
 * session keys do. Without it the server signs with a key of this process alone, and the boot warns
 * where a plan tool is registered: another replica, or this one after a restart, refuses its plans.
 * A token holds for five minutes: long enough to read a plan in a chat and confirm it, short enough
 * that no plan runs on an engine state minutes older than the one it showed. Being stateless, the
 * server cannot spend a token: within its five minutes it confirms its plan again.
 */
import { createHash, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto"
import { KEY_HINT, secretKeysOf } from "./secret-keys.js"

export const PLAN_KEYS_ENV_VAR = "MCP_PLAN_KEYS"

/** How long a plan's token confirms it. */
export const PLAN_LIFETIME_MINUTES = 5

const VERSION = "v1"
const SALT = "pulse write plan"
const KID_BYTES = 9
const CALLER_TAG_BYTES = 16

/** Why a token confirms no write: each refusal's code, which leads its text. */
export type PlanRefusal =
  | "PLAN_TOKEN_MALFORMED"
  | "PLAN_TOKEN_FORGED"
  | "PLAN_TOKEN_EXPIRED"
  | "PLAN_TOKEN_OTHER_PLAN"
  | "PLAN_TOKEN_OTHER_ENGINE"
  | "PLAN_TOKEN_OTHER_CALLER"

/** A token refused before anything was sent: `[code] text` to the model, `refused` in its audit line. */
export class PlanTokenError extends Error {
  constructor(
    readonly code: PlanRefusal,
    message: string,
  ) {
    super(message)
    this.name = "PlanTokenError"
  }
}

/** What a token binds: the tool, its arguments, the engine it goes to and the caller. */
export interface PlanBinding {
  readonly tool: string
  /** The arguments without the token and without the one that routes the call. */
  readonly arguments: Readonly<Record<string, unknown>>
  readonly engine: string | undefined
  /** The caller of the server's own OAuth (`callerUserId`); undefined without OAuth. */
  readonly caller: string | undefined
}

export interface PlanSigner {
  /** Whether its key is this process's own (`MCP_PLAN_KEYS` unset). */
  readonly ephemeral: boolean
  /** The tools whose plans it signs, as the registrar registers them: what the boot warns of. */
  readonly tools: Set<string>
  /** A token for `binding`, and when it expires (milliseconds since epoch). */
  sign(binding: PlanBinding, now?: number): { token: string; expiresAt: number }
  /** Throws a `PlanTokenError` unless `token` confirms `binding` at `now`. */
  verify(token: string, binding: PlanBinding, now?: number): void
}

interface PlanKey {
  readonly kid: string
  readonly key: Buffer
}

interface Payload {
  readonly k: string
  readonly t: string
  readonly a: string
  readonly e: string | null
  readonly c: string
  readonly x: number
}

const derive = (entry: Uint8Array, info: string, bytes: number) =>
  Buffer.from(hkdfSync("sha256", entry, SALT, info, bytes))

const planKeyOf = (entry: Uint8Array): PlanKey => ({
  kid: derive(entry, "key id", KID_BYTES).toString("base64url"),
  key: derive(entry, "HMAC-SHA256 key", 32),
})

const mac = (key: Buffer, text: string) => createHmac("sha256", key).update(text).digest()

/** JSON with every object's keys in code-unit order and no undefined member: one text per value. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item ?? null)).join(",")}]`
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  const members = Object.entries(value)
    .filter(([, member]) => member !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${members.map(([name, member]) => `${JSON.stringify(name)}:${canonicalJson(member)}`).join(",")}}`
}

const argumentsHash = (binding: PlanBinding) =>
  createHash("sha256").update(canonicalJson(binding.arguments)).digest("base64url")

const callerTag = (key: Buffer, caller: string | undefined) =>
  mac(key, `caller\0${caller ?? ""}`)
    .subarray(0, CALLER_TAG_BYTES)
    .toString("base64url")

const refuse = (code: PlanRefusal, text: string): never => {
  throw new PlanTokenError(code, text)
}

const AGAIN = "Call again without planToken for a new plan."

const isPayload = (value: unknown): value is Payload => {
  const p = value as Record<string, unknown> | null
  return (
    typeof p === "object" &&
    p !== null &&
    ["k", "t", "a", "c"].every((name) => typeof p[name] === "string") &&
    (typeof p.e === "string" || p.e === null) &&
    Number.isSafeInteger(p.x)
  )
}

/** The payload and signed text of `token`, or a refusal: it is no token of this format. */
function parse(token: string): { payload: Payload; signed: string; mac: string } {
  const [version, body, signature, ...rest] = token.split(".")
  let payload: unknown
  try {
    payload = JSON.parse(Buffer.from(body ?? "", "base64url").toString("utf8"))
  } catch {
    payload = undefined
  }
  if (version !== VERSION || signature === undefined || rest.length > 0 || !isPayload(payload)) {
    return refuse("PLAN_TOKEN_MALFORMED", `planToken is no plan token of this server. ${AGAIN}`)
  }
  return { payload, signed: `${version}.${body}`, mac: signature }
}

/** The key that signed a parsed token, or a refusal: no key of this server signed it so. */
function signingKey(keys: readonly PlanKey[], parsed: ReturnType<typeof parse>): Buffer {
  const found = keys.find(({ kid }) => kid === parsed.payload.k)
  const given = Buffer.from(parsed.mac, "base64url")
  const expected = found === undefined ? Buffer.alloc(0) : mac(found.key, parsed.signed)
  if (found !== undefined && given.length === expected.length && timingSafeEqual(given, expected)) {
    return found.key
  }
  return refuse(
    "PLAN_TOKEN_FORGED",
    "planToken does not carry this server's signature: it was altered, or signed with a key " +
      "this server does not hold (another replica without the same MCP_PLAN_KEYS, or this " +
      `server before a restart without them). ${AGAIN}`,
  )
}

/** Refuses a token whose time is up at `now`. */
function checkExpiry(payload: Payload, now: number): void {
  if (payload.x * 1000 > now) return
  const at = new Date(payload.x * 1000).toISOString()
  refuse(
    "PLAN_TOKEN_EXPIRED",
    `planToken expired at ${at}: a plan holds ${PLAN_LIFETIME_MINUTES} minutes. ${AGAIN}`,
  )
}

/** Refuses a token of another plan: another tool, or other arguments. */
function checkPlan(payload: Payload, binding: PlanBinding): void {
  if (payload.t === binding.tool && payload.a === argumentsHash(binding)) return
  const which = payload.t === binding.tool ? "with other arguments" : `of ${payload.t}`
  refuse(
    "PLAN_TOKEN_OTHER_PLAN",
    `planToken confirms a plan ${which}: it runs only the plan it came with. Call again with ` +
      "the arguments of that plan, or without planToken for a new plan.",
  )
}

/** Refuses a token that holds, but not for `binding` at `now`. */
function checkBinding(payload: Payload, key: Buffer, binding: PlanBinding, now: number): void {
  checkExpiry(payload, now)
  checkPlan(payload, binding)
  const engine = binding.engine ?? null
  if (payload.e !== engine) {
    refuse(
      "PLAN_TOKEN_OTHER_ENGINE",
      `planToken confirms a plan for engine "${payload.e ?? "-"}", and this call goes to ` +
        `"${engine ?? "-"}". ${AGAIN}`,
    )
  }
  if (payload.c !== callerTag(key, binding.caller)) {
    refuse(
      "PLAN_TOKEN_OTHER_CALLER",
      `planToken was made for another caller: a plan runs only for the caller it was made for. ${AGAIN}`,
    )
  }
}

/**
 * A signer over `entries`, in their order: the first signs, every one verifies. Without any, a
 * random key of this process alone (`ephemeral`).
 */
export function createPlanSigner(entries: readonly Uint8Array[] = []): PlanSigner {
  const ephemeral = entries.length === 0
  const keys = (ephemeral ? [randomBytes(32)] : entries).map(planKeyOf)
  const [signing] = keys
  return {
    ephemeral,
    tools: new Set(),
    sign(binding, now = Date.now()) {
      const expiresAt = (Math.floor(now / 1000) + PLAN_LIFETIME_MINUTES * 60) * 1000
      const payload: Payload = {
        k: signing.kid,
        t: binding.tool,
        a: argumentsHash(binding),
        e: binding.engine ?? null,
        c: callerTag(signing.key, binding.caller),
        x: expiresAt / 1000,
      }
      const signed = `${VERSION}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`
      return { token: `${signed}.${mac(signing.key, signed).toString("base64url")}`, expiresAt }
    },
    verify(token, binding, now = Date.now()) {
      const parsed = parse(token)
      checkBinding(parsed.payload, signingKey(keys, parsed), binding, now)
    },
  }
}

/** The signer of `MCP_PLAN_KEYS`; a key that cannot be one fails the boot, naming its position. */
export function planSignerFromEnv(env: NodeJS.ProcessEnv): PlanSigner {
  const raw = env[PLAN_KEYS_ENV_VAR]?.trim()
  return createPlanSigner(raw ? secretKeysOf(PLAN_KEYS_ENV_VAR, raw) : [])
}

/** What the boot warns of where a plan tool is registered and `MCP_PLAN_KEYS` is unset. */
export const EPHEMERAL_PLAN_KEY_WARNING =
  `${PLAN_KEYS_ENV_VAR} is unset, so the plans of the destructive and bulk writes are signed with ` +
  "a key of this process alone: another replica, or this one after a restart, refuses a plan " +
  `made before (PLAN_TOKEN_FORGED). Set ${PLAN_KEYS_ENV_VAR} on every replica to ${KEY_HINT}.`
