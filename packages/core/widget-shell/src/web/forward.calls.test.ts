/**
 * A page's call reaches `/mcp` in-process (forward.ts) and runs there as a tool call of its own
 * (`currentMcpCall`), as any client's call does: the web app's screens and a page's reads key what
 * a call keeps for its own reads on it, as the chat's tools do.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { ComposableModule } from "../composition.js"
import { currentMcpCall, getMcpRequestInfo } from "../request-context.js"
import { type FakeOidc, startFakeOidc } from "../testing/oidc/index.js"
import { appOnly } from "../widget-tool-bindings.js"
import {
  bootWeb,
  Browser,
  ORIGIN,
  RESOURCE,
  sessionOf,
  SIGN_IN,
  signIn,
  webEnv,
} from "./sign-in.test-support.js"

let fake: FakeOidc

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => {})
  vi.spyOn(console, "warn").mockImplementation(() => {})
  vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fake.close()
})

/** Each call of the feed: the call it ran in and the caller's credential. */
const seen: { call: unknown; authorization: unknown }[] = []

const page: ComposableModule<object> = {
  name: "page",
  configFromEnv: () => ({}),
  knownEnvVars: [],
  createPlugin: () => ({
    name: "page",
    register: (server) => {
      server.registerTool(
        "page_rows_data",
        { annotations: { readOnlyHint: true }, ...appOnly },
        () => {
          seen.push({ call: currentMcpCall(), authorization: getMcpRequestInfo()?.authorization })
          return { content: [{ type: "text" as const, text: "{}" }], structuredContent: {} }
        },
      )
    },
  }),
}

describe("a page's call through the whole server", SIGN_IN, () => {
  it("runs in /mcp as a tool call of its own, as the signed-in user", async () => {
    fake = await startFakeOidc({ audience: RESOURCE })
    const browser = new Browser(await bootWeb(webEnv(fake), { modules: [page] }))
    await signIn(browser, fake)
    const csrf = String((await sessionOf(browser)).body.csrf)
    const call = () =>
      browser.fetch("/app/api/call", {
        method: "POST",
        headers: {
          origin: ORIGIN,
          "sec-fetch-site": "same-origin",
          "x-pulse-csrf": csrf,
          "content-type": "application/json",
        },
        body: JSON.stringify({ name: "page_rows_data", arguments: {} }),
      })

    const statuses = await Promise.all([call(), call()].map(async (sent) => (await sent).status))

    expect(statuses).toEqual([200, 200])
    const [first, second] = seen
    expect(first.call).toBeTypeOf("object")
    expect(second.call).toBeTypeOf("object")
    expect(first.call).not.toBe(second.call)
    const [access] = fake.issued.access
    expect(seen.map(({ authorization }) => authorization)).toEqual([
      `Bearer ${access}`,
      `Bearer ${access}`,
    ])
  })
})
