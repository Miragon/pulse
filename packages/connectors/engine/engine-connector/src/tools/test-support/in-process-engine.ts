/**
 * A fake engine that answers in the test's own process: the production wiring (the transport, the
 * client, c7-core's reads) runs as it does against the loopback server of `startFakeEngine`, but
 * the transport's `fetch`, which it looks up per request, answers without a socket. For a test that
 * sends hundreds of requests to see what a floor keeps, where the loopback server's sockets cost
 * seconds on a loaded runner and no request's serialization is what the test is about; every other
 * test keeps the loopback server.
 */
import type {
  FakeEngine,
  FakeReply,
  FakeRoute,
  FakeRoutes,
  RecordedRequest,
} from "./fake-engine.js"

/** Never connected: the in-process fetch answers every request under it. */
const ORIGIN = "http://127.0.0.1:9"

function parseBody(raw: string, contentType: string | null): unknown {
  if (raw.length === 0) return undefined
  if (contentType?.startsWith("application/json")) return JSON.parse(raw)
  return raw
}

/** The reply as the loopback server sends it: 204 for none, else JSON unless a text is meant. */
function answer(reply: FakeReply | undefined): Response {
  if (!reply) return new Response(null, { status: 204 })
  const contentType = reply.contentType ?? "application/json"
  const headers = { "Content-Type": contentType }
  if (reply.body === undefined) return new Response(null, { status: reply.status ?? 200, headers })
  const text =
    typeof reply.body === "string" && contentType !== "application/json"
      ? reply.body
      : JSON.stringify(reply.body)
  return new Response(text, { status: reply.status ?? 200, headers })
}

/** The request as the loopback server records it: the path decoded, without `/engine-rest`. */
async function recorded(request: Request): Promise<RecordedRequest> {
  const url = new URL(request.url)
  return {
    method: request.method,
    path: decodeURIComponent(url.pathname).replace(/^\/engine-rest/, ""),
    query: Object.fromEntries(url.searchParams),
    headers: Object.fromEntries(request.headers),
    body: parseBody(await request.text(), request.headers.get("content-type")),
  }
}

/**
 * Answers the requests to its base URL by `routes` (`METHOD /path`), else `fallback` (default:
 * 204), recording each as `startFakeEngine` does; every other request goes to the `fetch` it
 * found. `close` gives that `fetch` back.
 */
export function startInProcessEngine(routes: FakeRoutes = {}, fallback?: FakeRoute): FakeEngine {
  const requests: RecordedRequest[] = []
  const outer = globalThis.fetch
  const engineFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init)
    if (!request.url.startsWith(`${ORIGIN}/`)) return outer(input, init)
    const record = await recorded(request)
    requests.push(record)
    const route = routes[`${record.method} ${record.path}`] ?? fallback
    return answer(await (typeof route === "function" ? route(record) : route))
  }
  globalThis.fetch = engineFetch
  return {
    baseUrl: `${ORIGIN}/engine-rest`,
    requests,
    close: () => {
      if (globalThis.fetch === engineFetch) globalThis.fetch = outer
      return Promise.resolve()
    },
  }
}
