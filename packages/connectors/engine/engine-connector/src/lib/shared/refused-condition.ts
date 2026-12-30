/**
 * Whether `error` is an instance list's refusal of its variable conditions (`REFUSED_CONDITION`,
 * whose code leads the server's text): no retry changes it. One rule for the chat's list and the web
 * app's, in a module without imports, since the `./widgets` entry ships its declaration.
 */
export function isRefusedCondition(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith("[REFUSED_CONDITION]")
}
