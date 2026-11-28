import { isSecretHeader } from "@miragon/pulse-profile"
import { Hono } from "hono"
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { installRequestLog } from "./request-log.js"

/**
 * The trace's credential headers are the profile format's secret headers (isSecretHeader), plus
 * the web app's CSRF token: a gateway in front of the server forwards its own keys, which the
 * trace never shows, in a request or in a response.
 */

let log: MockInstance<(line: string) => void>

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

/** The trace of one request whose request and answer carry `headers`. */
async function traceOf(headers: Readonly<Record<string, string>>): Promise<string> {
  const app = new Hono()
  installRequestLog(app, "/mcp", "trace")
  app.all("/mcp", () =>
    Response.json({ jsonrpc: "2.0", id: 1, result: {} }, { headers: { ...headers } }),
  )
  await app.fetch(
    new Request("http://localhost/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    }),
  )
  await vi.waitFor(() => expect(log).toHaveBeenCalledOnce())
  return String(log.mock.calls[0][0])
}

const GATEWAY_KEYS = [
  "ocp-apim-subscription-key",
  "x-functions-key",
  "x-auth-token",
  "x-goog-api-key",
  "x-vault-token",
  "x-session-id",
  "x-jwt-assertion",
  "set-cookie",
]

describe("the request log at trace: secret headers", () => {
  it.each(GATEWAY_KEYS)("redacts %s in the request and in the answer", async (name) => {
    expect(isSecretHeader(name)).toBe(true)
    const trace = await traceOf({ [name]: "s3cret-value" })
    expect(trace.match(new RegExp(`"${name}": "\\[REDACTED\\]"`, "g"))).toHaveLength(2)
    expect(trace).not.toContain("s3cret-value")
  })

  it("shows a header that holds no secret, by the same rule", async () => {
    expect(isSecretHeader("x-tenant-id")).toBe(false)
    expect(await traceOf({ "x-tenant-id": "acme" })).toContain('"x-tenant-id": "acme"')
  })
})
