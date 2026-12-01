/**
 * The message of whatever was thrown (an `Error`, a string, an `{ message }`), trimmed; null for
 * none and for anything else, whose string form ("[object Object]") says nothing.
 */
export function thrownText(error: unknown): string | null {
  if (typeof error === "string") return error.trim() || null
  if (typeof error !== "object" || error === null) return null
  const { message } = error as { readonly message?: unknown }
  return typeof message === "string" ? message.trim() || null : null
}
