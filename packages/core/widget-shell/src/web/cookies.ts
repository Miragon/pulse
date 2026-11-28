/**
 * The web app's cookies, all sealed (seal.ts), all `__Host-`: HttpOnly, Secure, SameSite=Lax,
 * Path=/ and no Domain, so no script reads them, no other host sets them and the identity
 * provider's redirect back still carries them. The session cookie holds the session in at most
 * three chunks of 3,800 bytes, under the header limits of browsers and proxies; a session that
 * needs more is a failure of its own, and chunks a shorter session no longer needs are cleared. A
 * login cookie holds one sign-in under way for ten minutes: its state, its PKCE verifier and where
 * it returns to, under a name of its own read off its state, so sign-ins in several tabs keep a
 * cookie each, at most {@link MAX_LOGINS} within {@link COOKIE_BYTES} beside the browser's other
 * cookies, and each callback opens and clears its own, and, beyond the bound, the oldest of the
 * others. The ended cookie names the session the browser signed out, until that session's own
 * expiry, so a session cookie that comes back for it (a call under way at the sign-out, on any
 * replica, sets it again) opens no session; a new sign-in leaves it, since it names only the old.
 * The sign-out cookie holds the ended session's ID token for two minutes, the hint the way on to
 * the provider's end of its session hands it.
 */
import { createHash } from "node:crypto"
import type { Refused, Sealer } from "./seal.js"

export const SESSION_COOKIE = "__Host-pulse-session"
/** What every login cookie's name starts with: `__Host-pulse-login.` and its key. */
export const LOGIN_COOKIE = "__Host-pulse-login"
export const ENDED_COOKIE = "__Host-pulse-ended"
export const SIGN_OUT_COOKIE = "__Host-pulse-signout"

/** The bytes of one chunk's value; with the name and the attributes a cookie stays under 4 KiB. */
export const SESSION_CHUNK_BYTES = 3800
/** The session's chunks, the first under the cookie's own name. */
const SESSION_CHUNKS = [SESSION_COOKIE, `${SESSION_COOKIE}.1`, `${SESSION_COOKIE}.2`] as const
/** How long a sign-in may take from the login route to the callback. */
export const LOGIN_SECONDS = 600
/** How many sign-ins a browser keeps under way at once, a login cookie each. */
export const MAX_LOGINS = 4
/**
 * The bytes of the `Cookie` header the login cookies may fill beside the browser's other cookies
 * (the session's three chunks, about 11.5 KB, the ended cookie, any other of the host): 14 KiB, so
 * the request line and the other headers keep 2 KiB of the 16 KiB Node accepts (Node counts the
 * request line too, and a long address's request line and Referer can fill that 2 KiB). The login
 * route keeps the newest login cookies beside the new one only while they fit, and so does the
 * callback beside the session it sets: from the next sign-in or callback on, since sign-ins started
 * at once each see the cookies the browser held before any of them.
 */
export const COOKIE_BYTES = 14_336
/** How long the sign-out cookie holds the ID token hint for the way on to the provider. */
const SIGN_OUT_SECONDS = 120

const ATTRIBUTES = "Path=/; HttpOnly; Secure; SameSite=Lax"
/** What a sealed value consists of: base64url and the dots of compact serialization. */
const SEALED = /^[A-Za-z0-9._-]+$/

/** A request's cookies by name; a name sent twice keeps both values, so a reader can refuse it. */
export type CookieJar = ReadonlyMap<string, readonly string[]>

/** The cookies of a `Cookie` header (RFC 6265 §5.4), their values as sent, quotes taken off. */
export function parseCookies(header: string | null | undefined): CookieJar {
  const jar = new Map<string, string[]>()
  if (!header) return jar
  for (const pair of header.split(";")) {
    const at = pair.indexOf("=")
    if (at < 0) continue
    const name = pair.slice(0, at).trim()
    const value = pair
      .slice(at + 1)
      .trim()
      .replace(/^"(.*)"$/, "$1")
    jar.set(name, [...(jar.get(name) ?? []), value])
  }
  return jar
}

const setCookie = (name: string, value: string, maxAgeSeconds: number): string =>
  `${name}=${value}; Max-Age=${maxAgeSeconds}; ${ATTRIBUTES}`

const cleared = (name: string): string => setCookie(name, "", 0)

/** The seconds from `now` until `expiresAt` (milliseconds since epoch), none once it passed. */
const secondsUntil = (expiresAt: number, now: number): number =>
  Math.max(0, Math.ceil((expiresAt - now) / 1000))

/** The one value of a cookie, or `undefined` when the request sends it not at all or twice. */
function onlyValue(jar: CookieJar, name: string): string | undefined {
  const values = jar.get(name)
  return values?.length === 1 ? values[0] : undefined
}

/**
 * The sealed session the request carries, its chunks joined in order; `undefined` without its
 * first chunk or when a chunk comes twice.
 */
export function sessionValue(jar: CookieJar): string | undefined {
  let sealed = ""
  for (const name of SESSION_CHUNKS) {
    if (!jar.has(name)) break
    const chunk = onlyValue(jar, name)
    if (chunk === undefined) return undefined
    sealed += chunk
  }
  return sealed === "" ? undefined : sealed
}

/** The session's cookies, or why there are none: a sealed session larger than three chunks. */
export type SessionCookies =
  | { readonly fits: true; readonly setCookies: readonly string[] }
  | { readonly fits: false; readonly bytes: number }

/**
 * The `Set-Cookie` values of a sealed session that expires at `expiresAt` (milliseconds since
 * epoch): its chunks, then a clearing of each chunk `carried` holds that the session no longer
 * fills.
 */
export function sessionCookies(
  sealed: string,
  expiresAt: number,
  carried: CookieJar,
  now = Date.now(),
): SessionCookies {
  if (!SEALED.test(sealed)) throw new TypeError("A session cookie holds a sealed value only")
  if (sealed.length > SESSION_CHUNK_BYTES * SESSION_CHUNKS.length) {
    return { fits: false, bytes: sealed.length }
  }
  const maxAge = secondsUntil(expiresAt, now)
  const count = Math.ceil(sealed.length / SESSION_CHUNK_BYTES)
  const chunks = SESSION_CHUNKS.slice(0, count).map((name, index) =>
    setCookie(
      name,
      sealed.slice(index * SESSION_CHUNK_BYTES, (index + 1) * SESSION_CHUNK_BYTES),
      maxAge,
    ),
  )
  const stale = SESSION_CHUNKS.slice(count)
    .filter((name) => carried.has(name))
    .map(cleared)
  return { fits: true, setCookies: [...chunks, ...stale] }
}

/** Clears every chunk of the session, whichever the browser holds. */
export function clearedSession(): readonly string[] {
  return SESSION_CHUNKS.map(cleared)
}

/** A sign-in under way: the state and PKCE verifier its callback is checked with, and its target. */
export interface PendingLogin {
  readonly state: string
  readonly verifier: string
  readonly returnTo: string
}

const LOGIN_PREFIX = `${LOGIN_COOKIE}.`

/**
 * The name of the login cookie of the sign-in with `state`: the prefix and 22 characters of the
 * state's SHA-256 in base64url, so any state a callback names makes a cookie name, never a header.
 */
export const loginCookieName = (state: string): string =>
  `${LOGIN_PREFIX}${createHash("sha256").update(state).digest("base64url").slice(0, 22)}`

/** What a cookie adds to the `Cookie` header: its name, `=` and its value, and `; ` before the next. */
const bytesOf = (name: string, values: readonly string[]): number =>
  values.reduce((bytes, value) => bytes + name.length + value.length + 3, 0)

/** The bytes the cookies of `jar` other than its login cookies fill. */
const otherBytes = (jar: CookieJar): number =>
  [...jar]
    .filter(([name]) => !name.startsWith(LOGIN_PREFIX))
    .reduce((bytes, [name, values]) => bytes + bytesOf(name, values), 0)

/** The jar the browser sends once it took `setCookies`: each value set, each cleared cookie gone. */
export function jarAfter(jar: CookieJar, setCookies: readonly string[]): CookieJar {
  const after = new Map(jar)
  for (const setCookie of setCookies) {
    const [pair] = setCookie.split(";")
    const at = pair.indexOf("=")
    if (/; Max-Age=0;/.test(setCookie)) after.delete(pair.slice(0, at))
    else after.set(pair.slice(0, at), [pair.slice(at + 1)])
  }
  return after
}

/** A login cookie a request carries, the expiry it opens with (0 where it opens not), its bytes. */
interface CarriedLogin {
  readonly name: string
  readonly expiresAt: number
  readonly bytes: number
}

/** The login cookies `jar` carries other than `except`, each with the expiry it opens with. */
function carriedLogins(
  sealer: Sealer,
  jar: CookieJar,
  except: string | undefined,
  now: number,
): Promise<CarriedLogin[]> {
  const logins = [...jar].filter(([name]) => name.startsWith(LOGIN_PREFIX) && name !== except)
  return Promise.all(
    logins.map(async ([name, values]) => {
      // A cookie sent twice holds no one value, which opens as nothing sealed: it goes too.
      const opened = await sealer.open(name, onlyValue(jar, name) ?? "", now)
      return { name, expiresAt: opened.ok ? opened.expiresAt : 0, bytes: bytesOf(name, values) }
    }),
  )
}

/** Of the login cookies `held` that open, the newest while they are `count` at most within `room`. */
function newestWithin(held: readonly CarriedLogin[], count: number, room: number): CarriedLogin[] {
  const kept: CarriedLogin[] = []
  let bytes = 0
  const opening = held.filter((one) => one.expiresAt > 0)
  for (const one of opening.sort((first, second) => second.expiresAt - first.expiresAt)) {
    bytes += one.bytes
    if (kept.length === count || bytes > room) break
    kept.push(one)
  }
  return kept
}

/** The login cookie a route sets now, which the bound never clears: its name and its bytes. */
interface NewLogin {
  readonly name: string
  readonly bytes: number
}

/**
 * The clearings of the login cookies `jar` (the cookies the browser sends next) holds beyond what a
 * browser keeps beside `own`, the one a route sets now: each that no longer opens, and of the rest
 * the oldest beyond {@link MAX_LOGINS} with `own`, or beyond {@link COOKIE_BYTES} with `own` and
 * the jar's other cookies.
 */
export async function surplusLogins(
  sealer: Sealer,
  jar: CookieJar,
  now = Date.now(),
  own?: NewLogin,
): Promise<readonly string[]> {
  const held = await carriedLogins(sealer, jar, own?.name, now)
  const room = COOKIE_BYTES - otherBytes(jar) - (own?.bytes ?? 0)
  const kept = newestWithin(held, MAX_LOGINS - (own === undefined ? 0 : 1), room)
  return held.filter((one) => !kept.includes(one)).map((one) => cleared(one.name))
}

/**
 * The `Set-Cookie` values of a new sign-in: its login cookie, sealed for its own name for ten
 * minutes, then a clearing of each login cookie `carried` holds that no longer opens, and of the
 * oldest beyond the {@link MAX_LOGINS} or the {@link COOKIE_BYTES} the browser keeps with the new one
 * ({@link surplusLogins}).
 */
export async function loginCookies(
  sealer: Sealer,
  login: PendingLogin,
  carried: CookieJar,
  now = Date.now(),
): Promise<readonly string[]> {
  const { state, verifier, returnTo } = login
  const name = loginCookieName(state)
  const expiresAt = now + LOGIN_SECONDS * 1000
  const sealed = await sealer.seal(name, { state, verifier, returnTo }, expiresAt)
  const own = { name, bytes: bytesOf(name, [sealed]) }
  const dropped = await surplusLogins(sealer, carried, now, own)
  return [setCookie(name, sealed, LOGIN_SECONDS), ...dropped]
}

/** A login cookie that opened: the sign-in under way. */
interface OpenedLogin {
  readonly ok: true
  readonly login: PendingLogin
}

/**
 * The sign-in with `state` as its login cookie holds it; why that cookie does not open; or
 * `undefined` when the request sends no login cookie for that state, or two.
 */
export async function openLogin(
  sealer: Sealer,
  jar: CookieJar,
  state: string,
  now = Date.now(),
): Promise<OpenedLogin | Refused | undefined> {
  const name = loginCookieName(state)
  const sealed = onlyValue(jar, name)
  if (sealed === undefined) return undefined
  const opened = await sealer.open(name, sealed, now)
  // Only loginCookies seals a value for a login cookie's name, so an opened one is a PendingLogin.
  return opened.ok ? { ok: true, login: opened.value as PendingLogin } : opened
}

/**
 * Clears the login cookie of the sign-in with `state` once its callback has run, whatever came of
 * it, where the request carries it; no other sign-in's.
 */
export function clearedLogin(jar: CookieJar, state: string | null): readonly string[] {
  if (state === null) return []
  const name = loginCookieName(state)
  return jar.has(name) ? [cleared(name)] : []
}

/** What the sign-out cookie holds: the ended session's ID token, the provider's hint. */
interface SignOutValue {
  readonly hint: string
}

/** The sign-out cookie's `Set-Cookie` value: the ID token `hint` sealed for it for two minutes. */
export async function signOutCookie(
  sealer: Sealer,
  hint: string,
  now = Date.now(),
): Promise<string> {
  const value: SignOutValue = { hint }
  const sealed = await sealer.seal(SIGN_OUT_COOKIE, value, now + SIGN_OUT_SECONDS * 1000)
  return setCookie(SIGN_OUT_COOKIE, sealed, SIGN_OUT_SECONDS)
}

/**
 * The ID token hint the request's sign-out cookie holds; `undefined` without one that opens (none,
 * two, expired or not sealed for it).
 */
export async function signOutHint(
  sealer: Sealer,
  jar: CookieJar,
  now = Date.now(),
): Promise<string | undefined> {
  // None, or two, opens as nothing sealed.
  const opened = await sealer.open(SIGN_OUT_COOKIE, onlyValue(jar, SIGN_OUT_COOKIE) ?? "", now)
  // Only signOutCookie seals a value for this cookie's name, so an opened one is a SignOutValue.
  return opened.ok ? (opened.value as SignOutValue).hint : undefined
}

/** Clears the sign-out cookie where the request carries it. */
export const clearedSignOut = (jar: CookieJar): readonly string[] =>
  jar.has(SIGN_OUT_COOKIE) ? [cleared(SIGN_OUT_COOKIE)] : []

/** What the ended cookie holds: the id of the session the browser signed out. */
interface EndedValue {
  readonly id: string
}

/**
 * The ended cookie's `Set-Cookie` value: the session `id` sealed for this cookie until the
 * session's own expiry `expiresAt`, which it lasts as long as.
 */
export async function endedCookie(
  sealer: Sealer,
  id: string,
  expiresAt: number,
  now = Date.now(),
): Promise<string> {
  const value: EndedValue = { id }
  const sealed = await sealer.seal(ENDED_COOKIE, value, expiresAt)
  return setCookie(ENDED_COOKIE, sealed, secondsUntil(expiresAt, now))
}

/**
 * The id of the session the request's ended cookie names; `undefined` without one that opens (none,
 * two, expired or not sealed for it).
 */
export async function endedId(
  sealer: Sealer,
  jar: CookieJar,
  now = Date.now(),
): Promise<string | undefined> {
  const sealed = onlyValue(jar, ENDED_COOKIE)
  if (sealed === undefined) return undefined
  const opened = await sealer.open(ENDED_COOKIE, sealed, now)
  // Only endedCookie seals a value for this cookie's name, so an opened one is an EndedValue.
  return opened.ok ? (opened.value as EndedValue).id : undefined
}
