import {
  readWebSession,
  WEB_CODES,
  WEB_CSRF_HEADER,
  WEB_PATHS,
  type WebSignOut,
} from "@miragon/pulse-widget-shell/widgets"

/** What a sign-out sends with and where it sends the browser. */
export interface SignOutEnv {
  readonly fetch: typeof fetch
  /** Leaves the page for `url` (the page's `location.assign`). */
  readonly assign: (url: string) => void
  /** The page's origin, against which the answer's next place is read. */
  readonly origin: string
}

/** The answer's next place, where it is a web address: never a script URL. */
function nextPlace(answer: Partial<WebSignOut>, origin: string): string | undefined {
  if (typeof answer.location !== "string") return undefined
  let url: URL
  try {
    url = new URL(answer.location, origin)
  } catch {
    return undefined
  }
  return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined
}

/** What the logout route answers: where to go, or the code of its refusal. */
type Answer = Partial<WebSignOut & { readonly code: string }>

/** The logout route's answer to a POST of the page with the CSRF token `csrf`, and its JSON. */
async function posted(csrf: string, env: SignOutEnv): Promise<[Response, Answer]> {
  const response = await env.fetch(WEB_PATHS.logout, {
    method: "POST",
    credentials: "same-origin",
    headers: { accept: "application/json", [WEB_CSRF_HEADER]: csrf },
  })
  return [response, (await response.json().catch(() => ({}))) as Answer]
}

/**
 * Signs out: a POST of the page with the session's CSRF token to the logout route, which ends the
 * session and names where the browser goes next (the identity provider's end of its session, else
 * the signed-out page), then there. A session that already ended signs out alike, so the provider's
 * session ends too; where a sign-in in another tab replaced the session, the page reads its token
 * and posts once more, since the sign-out ends whatever session the browser holds. Resolves false
 * where the sign-out did not go through, and the page stays.
 */
export async function signOut(csrf: string, env: SignOutEnv): Promise<boolean> {
  let response: Response
  let answer: Answer
  try {
    ;[response, answer] = await posted(csrf, env)
    if (answer.code === WEB_CODES.sessionChanged) {
      ;[response, answer] = await posted((await readWebSession(env))?.csrf ?? "", env)
    }
  } catch {
    return false
  }
  if (!response.ok) return false
  const next = nextPlace(answer, env.origin)
  if (next === undefined) return false
  env.assign(next)
  return true
}
