/**
 * The keys of a setting that holds the server's own secrets, `MCP_WEB_SESSION_KEYS` (the web app's
 * seal) and `MCP_PLAN_KEYS` (a write plan's token): comma-separated, each at least 32 random bytes
 * in base64url. A key that cannot be one fails the boot, named by its position, never by its value.
 */

/** A key holds at least this many random bytes: each derives a 256-bit key from it. */
const MIN_KEY_BYTES = 32

const BASE64URL = /^[A-Za-z0-9_-]+={0,2}$/

/** What to set, in every refusal of a key. */
export const KEY_HINT =
  "one or more keys of at least 32 random bytes in base64url, separated by commas " +
  "(node -e \"console.log(require('node:crypto').randomBytes(32).toString('base64url'))\" prints one)"

/** The keys of the setting `variable`, decoded, in their order. */
export function secretKeysOf(variable: string, raw: string): Uint8Array[] {
  const entries = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
  if (entries.length === 0) throw new Error(`${variable} holds no key. Set ${KEY_HINT}.`)
  return entries.map((entry, index) => {
    if (!BASE64URL.test(entry)) {
      throw new Error(
        `${variable}: key ${index + 1} is not base64url (A-Z, a-z, 0-9, - and _). Set ${KEY_HINT}.`,
      )
    }
    const key = new Uint8Array(Buffer.from(entry, "base64url"))
    if (key.length < MIN_KEY_BYTES) {
      throw new Error(
        `${variable}: key ${index + 1} holds ${key.length} bytes, fewer than ${MIN_KEY_BYTES}. Set ${KEY_HINT}.`,
      )
    }
    return key
  })
}
