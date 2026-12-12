import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import {
  createComposedServer,
  type ComposedServerOptions,
  type RunningServer,
} from "./composed-server.js"
import { moduleOf, OVER_SOCKETS, plain, rawRequest } from "./composed-server.test-support.js"
import { oauthCustomProvider } from "./oauth-providers.js"

// No line of the server's log starts with a caller's text (#942): what a route throws that is no
// error passes hono's handler and reaches the listener, and a verifier's bug the bearer gate; both
// write it by the log's failureText, as the app's handler writes a route's error.

const NAME = "failure-log-test"
const FORGED = `[${NAME}] forged entry`

let failed: MockInstance<(...data: unknown[]) => void>
const running: RunningServer[] = []

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
  failed = vi.spyOn(console, "error").mockImplementation(() => {})
})

afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.shutdown()))
  vi.restoreAllMocks()
})

const compose = (overrides: Partial<ComposedServerOptions> = {}) =>
  createComposedServer({
    info: { name: NAME, version: "0.0.0" },
    modules: [moduleOf({ name: "probe", register: (server) => plain(server, "probe_tool") })],
    bundle: { jsPath: "/nonexistent/mcp-app.js" },
    env: {},
    ...overrides,
  })

/** The one entry the server logged: its head, then its lines, each indented as a stack's frames. */
function loggedEntry(): { head: string; rest: string[] } {
  expect(failed).toHaveBeenCalledTimes(1)
  const args: unknown[] = failed.mock.calls[0] ?? []
  expect(args).toHaveLength(1)
  const [head = "", ...rest] = String(args[0]).split("\n")
  expect(rest.every((line) => line.startsWith("  "))).toBe(true)
  return { head, rest }
}

describe("createComposedServer: a failure on a request's way, in the log", () => {
  it(
    "writes what a route throws that is no error as one entry, answering 500",
    OVER_SOCKETS,
    async () => {
      const composed = await compose()
      // What a careless route throws: a string, which hono's handler passes on.
      const notAnError: unknown = `bad\n${FORGED}`
      composed.app.get("/throws", () => {
        throw notAnError
      })
      const server = await composed.listen({ port: 0, host: "127.0.0.1" })
      running.push(server)
      const answer = await rawRequest(server.port, { target: "/throws" })
      expect(answer.status).toBe(500)
      const { head, rest } = loggedEntry()
      expect(head).toBe(`[${NAME}] request failed: Error: bad`)
      expect(rest[0]).toBe(`  ${FORGED}`)
    },
  )

  it("writes a verifier's bug that quotes the token as one entry, answering 500", async () => {
    // A verifier that reads a token's payload as JSON: the parser quotes what the caller sent.
    const oauth = oauthCustomProvider({
      resource: "http://localhost/mcp",
      oauthMetadata: {
        issuer: "https://idp.example.test",
        authorization_endpoint: "https://idp.example.test/a",
        token_endpoint: "https://idp.example.test/t",
        response_types_supported: ["code"],
      },
      createTokenVerifier: () => ({
        verifyAccessToken: (token: string) =>
          Promise.resolve(JSON.parse(Buffer.from(token, "base64url").toString("utf8")) as never),
      }),
      mapAuthInfo: () => ({ user: { id: "u" }, payload: { sub: "u" }, permissions: [] }),
    })
    const composed = await compose({ oauth })
    const token = Buffer.from(`x\n${FORGED}`).toString("base64url")
    const answer = await composed.app.fetch(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: {
          host: "localhost",
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
      }),
    )
    expect(answer.status).toBe(500)
    const { head, rest } = loggedEntry()
    expect(head).toBe(`[${NAME}] token verification failed: SyntaxError: Unexpected token 'x', "x`)
    // The parser quotes the payload's start, its line feed raw: indented, never a line of its own.
    expect(rest[0]).toMatch(/^ {2}\[failure.* is not valid JSON$/)
  })
})
