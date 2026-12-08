import { LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/server"
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import type { ComposableModule } from "../composition.js"
import { getMcpRequestInfo } from "../request-context.js"
import { startFakeOidc, FAKE_OIDC_USERS, type FakeOidc } from "../testing/oidc/index.js"
import { createToolRegistrar } from "../tool-registrar.js"
import { createToolsetVocabulary } from "../toolsets.js"
import {
  bootWeb,
  Browser,
  ORIGIN,
  RESOURCE,
  sessionOf,
  signIn,
  webEnv,
  SIGN_IN,
} from "./sign-in.test-support.js"

/**
 * The caller a write's audit line names (write-audit.ts) is the user of the token `/mcp` checked:
 * a page's call through the web app reaches `/mcp` with its session's token, so it names the user
 * a chat client of the same user names. The web app itself writes nothing, so no line comes of it.
 */

let fake: FakeOidc
let logged: MockInstance<(line: string) => void>

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  logged = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fake.close()
})

/** The caller each read of a page ran as, as the audit line reads it. */
const readers: (string | undefined)[] = []

/** A module of registrar tools: a read a view calls, and a write. */
const page: ComposableModule<object> = {
  name: "page",
  configFromEnv: () => ({}),
  knownEnvVars: [],
  toolsets: createToolsetVocabulary("page", ["read-only", "operations"], "read-only", {
    authenticatedDefault: "operations",
  }),
  createPlugin: () => ({
    name: "page",
    register: (server) => {
      const register = createToolRegistrar(server, {})
      register({
        name: "page_list",
        description: "",
        annotations: { readOnlyHint: true },
        forViews: true,
        handler: () => {
          readers.push(getMcpRequestInfo()?.authUserId)
          return Promise.resolve({ listed: true })
        },
      })
      register({
        name: "page_retry",
        description: "",
        annotations: { destructiveHint: false },
        handler: () => Promise.resolve({ retried: true }),
      })
    },
  }),
}

/** A page's call through the web app, as its browser sends it. */
async function pageCall(browser: Browser, name: string) {
  const csrf = String((await sessionOf(browser)).body.csrf)
  return browser.fetch("/app/api/call", {
    method: "POST",
    headers: {
      origin: ORIGIN,
      "sec-fetch-site": "same-origin",
      "x-pulse-csrf": csrf,
      "content-type": "application/json",
    },
    body: JSON.stringify({ name, arguments: {} }),
  })
}

/** A chat client's call of `/mcp` with `token`. */
const chatCall = (browser: Browser, token: string, name: string) =>
  browser.fetch("/mcp", {
    method: "POST",
    headers: {
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": LATEST_PROTOCOL_VERSION,
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name } }),
  })

const auditLines = () =>
  logged.mock.calls
    .map(([line]) => String(line))
    .filter((line) => line.startsWith("write "))
    .map((line) => line.replace(/ ref=\d+ /, " ref=N "))

describe("the caller of a write's audit line, through the web app and a chat", SIGN_IN, () => {
  it("names the user of a page's session as it names a chat client of the same user", async () => {
    readers.length = 0
    fake = await startFakeOidc({ audience: RESOURCE })
    const app = await bootWeb(webEnv(fake), { modules: [page] })
    const browser = new Browser(app)
    await signIn(browser, fake)
    expect((await pageCall(browser, "page_list")).status).toBe(200)
    const refused = await pageCall(browser, "page_retry")
    expect([refused.status, ((await refused.json()) as { code: string }).code]).toEqual([
      403,
      "WEB_READ_ONLY",
    ])
    expect(auditLines()).toEqual([])
    // A chat client of the same user holds a token of its own sign-in.
    await signIn(new Browser(app), fake)
    const [sessionToken, chatToken] = fake.issued.access
    expect(chatToken).not.toBe(sessionToken)
    expect((await chatCall(new Browser(app), chatToken, "page_retry")).status).toBe(200)
    const [user] = FAKE_OIDC_USERS
    expect(readers).toEqual([user.sub])
    expect(auditLines()).toEqual([
      `write page_retry done ref=N engine=- caller=${JSON.stringify(user.sub)}`,
    ])
  })
})
