import { vi } from "vitest"
import { createPageRouter, type RouterEnv } from "../src/router/router.js"
import { viewRouteOf } from "../src/router/routes.js"

/**
 * A browser's location and history as the router uses them, at `url` in an entry that keeps `kept`
 * (a reload's; none for a new entry).
 */
export function browserAt(url: string, kept: unknown = null) {
  const location = { pathname: "", search: "" }
  let state: unknown = null
  const moveTo = (to: string, data: unknown) => {
    const next = new URL(to, "http://localhost")
    location.pathname = next.pathname
    location.search = next.search
    state = data
  }
  moveTo(url, kept)
  let listener: (() => void) | undefined
  const unsubscribe = vi.fn()
  const push = vi.fn((data: unknown, _unused: string, to: string) => moveTo(to, data))
  const replace = vi.fn((data: unknown, _unused: string, to: string) => moveTo(to, data))
  const env: RouterEnv = {
    location,
    history: {
      get state() {
        return state
      },
      pushState: push,
      replaceState: replace,
    },
    onPopState: (next) => {
      listener = next
      return unsubscribe
    },
    reload: vi.fn(),
  }
  /** Back or Forward to the entry at `to`, which kept `data`. */
  const back = (to: string, data: unknown = null) => {
    moveTo(to, data)
    listener?.()
  }
  const here = () => `${location.pathname}${location.search}`
  return { env, here, back, unsubscribe, push, replace }
}

/** The router of a page opened at `url` in an entry that keeps `kept`, with its browser. */
export function routerAt(url: string, kept: unknown = null) {
  const browser = browserAt(url, kept)
  const router = createPageRouter(browser.env, viewRouteOf(browser.env.location))
  return { ...browser, router }
}
