/**
 * A page's client of the web app's API (src/protocol/web.ts), which a Pulse server serves under
 * `/app` beside its sign-in: `readWebSession()` reads who is signed in and the session's CSRF
 * token, and `webToolCaller(session)` is the `callTool` a page hands `mountApp` (or `mountPage`),
 * each call a POST to `/app/api/call` that carries the token, which the server forwards to `/mcp`
 * with the session's bearer token. Only the page's own cookie travels with it, and no token ever reaches the page.
 */
import type { ToolResult } from "../protocol/tool-result.js"
import {
  WEB_CODES,
  WEB_CSRF_HEADER,
  WEB_PATHS,
  type WebCall,
  type WebCallAnswer,
  type WebCode,
  type WebRefusal,
  type WebSessionInfo,
} from "../protocol/web.js"
import type { ToolCaller } from "./browser-view-host.js"
import { otherConnectorRefusal } from "./other-connector.js"

export interface WebClientOptions {
  /** What the client sends with; default: the page's own `fetch`. */
  fetch?: typeof fetch
}

export interface WebToolCallerOptions extends WebClientOptions {
  /** Told when a call finds the session gone, so the page can offer to sign in again. */
  onSignedOut?: () => void
  /**
   * Told when a sign-in in another tab replaced the session with one the page cannot go on with
   * (another name than the page shows, or one that could not be read), or replaced it once more
   * before the call went again: a reload shows it.
   */
  onSessionChanged?: () => void
  /**
   * Told when a call went through on the token of the session read again after a sign-in in
   * another tab, so the page withdraws what it said of an ended or a changed session.
   */
  onSessionRenewed?: () => void
}

/**
 * A refusal of the web app's API, its status and, where a page acts on it, its code
 * (`signed_out`, `session_changed`, `WEB_NOT_FOR_PAGES`, `WEB_READ_ONLY`); its message is the
 * server's.
 */
export class WebApiError extends Error {
  readonly status: number
  readonly code: WebCode | undefined

  constructor(status: number, refusal: Partial<WebRefusal> | undefined) {
    super(refusal?.message ?? `The web app's API answered HTTP ${status}.`)
    this.name = "WebApiError"
    this.status = status
    this.code = refusal?.code
  }
}

const sender = (options: WebClientOptions): typeof fetch =>
  options.fetch ?? ((input, init) => fetch(input, init))

async function refusalOf(response: Response): Promise<WebApiError> {
  const body: unknown = await response.json().catch(() => undefined)
  const refusal = typeof body === "object" && body !== null ? (body as WebRefusal) : undefined
  return new WebApiError(response.status, refusal)
}

/** Whether the API refused a call for a CSRF token of another session (`session_changed`). */
const isChanged = async (response: Response): Promise<boolean> =>
  response.status === 403 && (await refusalOf(response.clone())).code === WEB_CODES.sessionChanged

/** Who is signed in, the CSRF token and when the session ends; `undefined` without a session. */
export async function readWebSession(
  options: WebClientOptions = {},
): Promise<WebSessionInfo | undefined> {
  const response = await sender(options)(WEB_PATHS.session, {
    credentials: "same-origin",
    headers: { accept: "application/json" },
  })
  if (response.status === 401) return undefined
  if (!response.ok) throw await refusalOf(response)
  return (await response.json()) as WebSessionInfo
}

/**
 * The page's caller of the server's tools over the session `readWebSession` read: it resolves with
 * the tool's result (an `isError` one too) and rejects with a {@link WebApiError} where the API
 * refuses the call, after telling `onSignedOut` when the session is gone. The web app reads one
 * server, its own: a call that names another connection is refused before anything is sent, so a
 * page never reads the wrong server unseen. A call's `refresh` changes nothing, since the API keeps
 * no answers of its own (the server's floors still hold); its `signal` aborts the request, which
 * frees the browser's connection at once, and the server cancels the tool's call (a 499).
 *
 * A sign-in in another tab replaces the browser's session, and the server refuses the earlier
 * token (`session_changed`): the caller reads the session again, once for every call that meets
 * the change, and goes on with its token where it names the person the page shows, each call sent
 * once more, and tells `onSessionRenewed` where it went through; else, or where that call is
 * refused so again, it tells `onSessionChanged` (or `onSignedOut` without a session) and rejects.
 */
export function webToolCaller(
  session: Pick<WebSessionInfo, "csrf" | "name">,
  options: WebToolCallerOptions = {},
): ToolCaller {
  const send = sender(options)
  let csrf = session.csrf
  let reading: Promise<WebSessionInfo | undefined | null> | undefined
  const post = (body: string, token: string, signal: AbortSignal | undefined) =>
    send(WEB_PATHS.call, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        [WEB_CSRF_HEADER]: token,
      },
      body,
      signal,
    })
  /** Whether a call sent with `sent` may go again with the token of the session held now. */
  const renewed = async (sent: string): Promise<boolean> => {
    if (sent !== csrf) return true
    reading ??= readWebSession(options)
      .catch(() => null)
      .finally(() => {
        reading = undefined
      })
    const now = await reading
    if (now?.name === session.name) csrf = now.csrf
    else if (now === undefined) options.onSignedOut?.()
    else options.onSessionChanged?.()
    return now?.name === session.name
  }
  /** The call's `body` sent once more with the renewed token, the page told how it went. */
  const resent = async (body: string, signal: AbortSignal | undefined): Promise<Response> => {
    const response = await post(body, csrf, signal)
    if (response.ok) options.onSessionRenewed?.()
    else if (await isChanged(response)) options.onSessionChanged?.()
    return response
  }
  /** The answer to a call's `body`, sent once more where the session changed and may go on. */
  const answerTo = async (body: string, signal: AbortSignal | undefined): Promise<Response> => {
    const sent = csrf
    const response = await post(body, sent, signal)
    if (!(await isChanged(response))) return response
    return (await renewed(sent)) ? resent(body, signal) : response
  }
  return async (name, args, callOptions): Promise<ToolResult> => {
    if (callOptions?.connector !== undefined) {
      throw otherConnectorRefusal(
        `The web app calls its own server only, not ${callOptions.connector}.`,
      )
    }
    const call: WebCall = { name, arguments: args }
    const response = await answerTo(JSON.stringify(call), callOptions?.signal)
    if (response.ok) return ((await response.json()) as WebCallAnswer).result
    const error = await refusalOf(response)
    if (error.code === WEB_CODES.signedOut) options.onSignedOut?.()
    throw error
  }
}
