import { act } from "@testing-library/react"
import { vi } from "vitest"
import type { ViewComponent, ViewMap } from "@miragon/pulse-widget-shell/widgets"
import { WORLD_SCREENS } from "@miragon/pulse-screens/testing"
import { startPage, type PageEnv } from "../src/start.js"

/**
 * The page as a browser starts it, over a fake of the server's routes under /app: its route, its
 * session, its frame and the view in it. Each test file calls `stopPage` after each test.
 */

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const SESSION = { name: "Alice Adams", csrf: "csrf-1", expiresAt: 0 }

/** The view the page shows: the start its tool answered with. */
const Greeting: ViewComponent<{ greeting: string }> = ({ data }) => (
  <p data-testid="view">{data.greeting}</p>
)
const VIEWS: ViewMap = { engine_open_cockpit: Greeting as ViewComponent }

export const viewResult = {
  content: [{ type: "text", text: "{}" }],
  structuredContent: { greeting: "Hi" },
}

/** The engine list the navigation reads, as `engine_list_engines` answers it: one engine. */
export const engineList = (
  structuredContent: unknown = { engines: [{ id: "prod", environment: "default", dialect: "c7" }] },
) => ({
  result: { content: [{ type: "text", text: "{}" }], structuredContent },
})

/** The engine screen's feed, `engine_screen_processes_data`. */
export const ENGINE_SCREEN_FEED = "engine_screen_processes_data"

/**
 * The engine screen of `engine` as its feed answers it: the kit world's screen (WORLD_SCREENS of
 * @miragon/pulse-screens/testing) under the engine's name, with `webApp`.
 */
export const engineScreen = (
  engine: unknown,
  webApp: { url: string; vendor: string } | null = null,
) => ({
  result: {
    content: [{ type: "text", text: "{}" }],
    structuredContent: { ...WORLD_SCREENS.engine, engine, webApp },
  },
})

/** The process screen's feeds: a process in one version and a page of its instances. */
export const PROCESS_SCREEN_FEED = "engine_screen_process_data"
export const INSTANCES_FEED = "engine_screen_instances_data"

/**
 * A process screen's feeds as they answer: the kit world's pulse-order at its latest version
 * (WORLD_SCREENS.process) and every instance of a version (WORLD_SCREENS.instanceList), under the
 * engine's name; any other feed's name null.
 */
export const processFeeds = (name: string, engine: unknown) =>
  name === PROCESS_SCREEN_FEED
    ? {
        result: {
          content: [{ type: "text", text: "{}" }],
          structuredContent: { ...WORLD_SCREENS.process, engine, webApp: null },
        },
      }
    : name === INSTANCES_FEED
      ? {
          result: {
            content: [{ type: "text", text: "{}" }],
            structuredContent: { ...WORLD_SCREENS.instanceList, engine },
          },
        }
      : null

/**
 * The routes' answers, each given the CSRF token its request carried; a call's `undefined` is the
 * fallback's answer.
 */
export interface Server {
  session?: () => Response
  /**
   * A call, the page's signal of it, which aborts where the page left the call (a 499), and the
   * CSRF token it carried.
   */
  call?: (
    body: {
      name: string
      arguments?: Record<string, unknown>
    },
    signal?: AbortSignal,
    csrf?: string,
  ) => Response | Promise<Response> | undefined
  logout?: (csrf?: string) => Response | Promise<Response>
}

/** The path a request names. */
const pathOf = (input: RequestInfo | URL): string =>
  typeof input === "string" ? input : input instanceof URL ? input.pathname : input.url

/** The text of a request's body. */
export const bodyOf = (init: RequestInit | undefined): string =>
  typeof init?.body === "string" ? init.body : ""

/** An answer as the browser's fetch gives it: it fails with the signal's reason once that aborts. */
function abortable(answer: Promise<Response>, signal: AbortSignal | null | undefined) {
  if (!signal) return answer
  return new Promise<Response>((resolve, reject) => {
    signal.throwIfAborted()
    signal.addEventListener("abort", () => reject(signal.reason as Error), { once: true })
    void answer.then(resolve, reject)
  })
}

/** The CSRF token a request carried. */
const csrfOf = (init: RequestInit | undefined): string | undefined =>
  (init?.headers as Record<string, string> | undefined)?.["x-pulse-csrf"]

/** The server's routes the page reaches, each answered as `server` says; a call aborts as fetch. */
export function fakeFetch(server: Server) {
  return vi.fn<typeof fetch>((input, init) => {
    const path = pathOf(input)
    if (path === "/app/api/session")
      return Promise.resolve(server.session?.() ?? Response.json(SESSION))
    if (path === "/app/api/call") {
      const body = JSON.parse(bodyOf(init)) as { name: string; arguments?: { engine?: unknown } }
      const fallback =
        body.name === "engine_list_engines"
          ? engineList()
          : body.name === ENGINE_SCREEN_FEED
            ? engineScreen(body.arguments?.engine)
            : { result: viewResult }
      const signal = init?.signal ?? undefined
      return abortable(
        Promise.resolve(server.call?.(body, signal, csrfOf(init)) ?? Response.json(fallback)),
        signal,
      )
    }
    if (path === "/app/auth/logout") {
      return Promise.resolve(
        server.logout?.(csrfOf(init)) ?? Response.json({ location: "/app/signed-out" }),
      )
    }
    return Promise.reject(new Error(`No route ${path}`))
  })
}

let unmount: (() => void) | undefined

export async function settled(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

/** An entry the page wrote into the browser's history. */
interface HistoryWrite {
  entry: "push" | "replace"
  url: string
  state: unknown
}

/**
 * The browser's location and history as the page uses them, at `url` in an entry that keeps `kept`
 * (a reload's): the address the page writes moves the location, `back` sets it to an earlier entry
 * and tells the page, as Back does.
 */
function fakeBrowser(url: string, kept: unknown) {
  const { pathname, search, origin } = new URL(url, "http://localhost")
  const location = { pathname, search, origin }
  const writes: HistoryWrite[] = []
  const listeners = new Set<() => void>()
  let state = kept
  const moveTo = (to: string, data: unknown) => {
    const next = new URL(to, origin)
    location.pathname = next.pathname
    location.search = next.search
    state = data
  }
  const history = {
    get state() {
      return state
    },
    pushState: (data: unknown, _unused: string, to: string) => {
      writes.push({ entry: "push", url: to, state: data })
      moveTo(to, data)
    },
    replaceState: (data: unknown, _unused: string, to: string) => {
      writes.push({ entry: "replace", url: to, state: data })
      moveTo(to, data)
    },
  }
  const onPopState = (listener: () => void) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }
  /** Back or Forward to the entry at `to`, which kept `data`. */
  const back = async (to: string, data: unknown = null) => {
    moveTo(to, data)
    await act(async () => {
      for (const listener of listeners) listener()
    })
    await settled()
  }
  return { location, history, onPopState, writes, back, listeners }
}

/**
 * Starts the page at `url` over `server`, in a container unless `inRoot`, with `views` (default
 * the greeting), in an entry of the browser's history that keeps `state` (none: a new entry); its
 * hands recorded, and its browser's history.
 */
export async function start(
  url: string,
  server: Server = {},
  {
    inRoot = false,
    views = VIEWS,
    state = null,
  }: { inRoot?: boolean; views?: ViewMap; state?: unknown } = {},
) {
  const browser = fakeBrowser(url, state)
  const fetch = fakeFetch(server)
  const assign = vi.fn<(url: string) => void>()
  const reload = vi.fn<() => void>()
  const env: PageEnv = {
    views,
    location: browser.location,
    history: browser.history,
    onPopState: browser.onPopState,
    fetch,
    assign,
    reload,
  }
  const container = document.createElement("div")
  document.body.appendChild(container)
  await act(async () => {
    unmount = await startPage(inRoot ? env : { ...env, container })
  })
  await settled()
  return { fetch, assign, reload, browser }
}

/** Unmounts the page and puts the document back. */
export async function stopPage(): Promise<void> {
  await act(async () => unmount?.())
  unmount = undefined
  document.body.innerHTML = ""
  document.documentElement.lang = ""
  document.documentElement.removeAttribute("class")
  document.title = ""
}

/** The page's calls of `tool`, with their arguments. */
export function callsOf(fetch: ReturnType<typeof fakeFetch>, tool: string): unknown[] {
  return fetch.mock.calls
    .filter(([path]) => path === "/app/api/call")
    .map(([, init]) => JSON.parse(bodyOf(init)) as { name: string; arguments?: unknown })
    .filter((call) => call.name === tool)
    .map((call) => call.arguments)
}
