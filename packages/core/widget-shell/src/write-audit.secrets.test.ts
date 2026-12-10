import { format } from "node:util"
import { Hono } from "hono"
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest"
import { z } from "zod"
import { guardedCallback } from "./module-callbacks.js"
import { createJwtVerifier } from "./oauth-jwt.js"
import { sign } from "./oauth-jwt.test-support.js"
import { type McpRequestInfo, runWithMcpRequestInfo } from "./request-context.js"
import { installRequestLog, logRefusedRequest, type RequestLogLevel } from "./request-log.js"
import { recordingModuleServer } from "./testing/module-server.js"
import { createToolRegistrar } from "./tool-registrar.js"

/**
 * The write audit line under the request log's rules (request-log.paths.test.ts,
 * request-log.secrets.test.ts): whatever a caller chose, the caller id, an id or a reason, stays
 * one quoted field of one line of a bounded length, through the tool's mask, and no value of the
 * write's other arguments ever reaches it.
 */

let log: MockInstance<(...data: unknown[]) => void>

beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

const TOKEN = "eyJhbGciOiJSUzI1NiJ9.c2VjcmV0.c2lnbmF0dXJl"
const ALICE: McpRequestInfo = { authUserId: "alice", authorization: `Bearer ${TOKEN}` }

const shape = {
  processInstanceId: z.string().optional(),
  processInstanceIds: z.array(z.string()).optional(),
  reason: z.unknown().optional(),
  businessKey: z.string().optional(),
  variables: z.record(z.string(), z.unknown()).optional(),
}

/** A mask as the engine module's: the request's token, as written, as `***`. */
const mask = (text: string) => text.replaceAll(TOKEN, "***")

/**
 * The one line a write with `args` leaves, called by `info`'s caller, its reference as `N`: a
 * destructive one, so its plan's call leaves none and the call with the plan's token writes.
 */
async function lineOf(args: z.infer<z.ZodObject<typeof shape>>, info: McpRequestInfo = ALICE) {
  const recording = recordingModuleServer()
  createToolRegistrar(
    recording.server,
    {},
  )({
    name: "engine_cancel_process_instance",
    description: "",
    inputSchema: shape,
    annotations: { destructiveHint: true },
    audit: { targets: ["processInstanceId", "processInstanceIds"], reason: "reason", mask },
    handler: () => Promise.resolve({}),
  })
  const call = (planToken?: string) =>
    runWithMcpRequestInfo(info, () =>
      recording.tool("engine_cancel_process_instance").call({ ...args, planToken }),
    )
  const plan = (await call()).structuredContent as { planToken: string }
  expect(log).not.toHaveBeenCalled()
  await call(plan.planToken)
  expect(log).toHaveBeenCalledOnce()
  return String(log.mock.calls[0][0]).replace(/ ref=\d+ /, " ref=N ")
}

const HEAD = 'write engine_cancel_process_instance done ref=N engine=- caller="alice"'
const NO_LINE_BREAK = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u

describe("the write audit line: what a caller chose", () => {
  it.each([
    ["a line feed", "p-1\nwrite engine_x done ref=1", '"p-1?write engine_x done ref=1"'],
    ["a carriage return", "p-1\r\nforged", '"p-1??forged"'],
    ["a next line", "p-1\u0085b", '"p-1?b"'],
    ["a line separator", "p-1\u2028b", '"p-1?b"'],
    ["a paragraph separator", "p-1\u2029b", '"p-1?b"'],
    ["a right-to-left override", "p-1\u202eb", '"p-1?b"'],
    ["an ANSI escape", "p-1\u001b[31m", '"p-1?[31m"'],
    ["a quote that would end its field", 'p-1" caller="mallory', '"p-1\\" caller=\\"mallory"'],
  ])("keeps %s in a target id inside its quotes", async (_name, id, shown) => {
    const line = await lineOf({ processInstanceId: id })
    expect(line).toBe(`${HEAD} processInstanceId=${shown}`)
    expect(line).not.toMatch(NO_LINE_BREAK)
  })

  it("keeps a caller id and a reason on the line, each in its quotes", async () => {
    const info = { authUserId: 'alice"\nwrite x done', authorization: ALICE.authorization }
    const line = await lineOf({ reason: "fixed\u2028write engine_x done" }, info)
    expect(line).toBe(
      'write engine_cancel_process_instance done ref=N engine=- caller="alice\\"?write x done" ' +
        'reason="fixed?write engine_x done"',
    )
  })

  it("masks the caller id, each target id and the reason by the tool's mask", async () => {
    const info = { authUserId: `alice ${TOKEN}`, authorization: ALICE.authorization }
    const line = await lineOf(
      {
        processInstanceId: `p-1 ${TOKEN}`,
        processInstanceIds: [`Bearer ${TOKEN}`],
        reason: `pasted Authorization: Bearer ${TOKEN}`,
      },
      info,
    )
    expect(line).not.toContain(TOKEN)
    expect(line).toBe(
      'write engine_cancel_process_instance done ref=N engine=- caller="alice ***" ' +
        'processInstanceId="p-1 ***" processInstanceIds=["Bearer ***"] ' +
        'reason="pasted Authorization: Bearer ***"',
    )
  })

  it("never names another argument's value: no variable, business key or payload", async () => {
    const line = await lineOf({
      processInstanceId: "p-1",
      businessKey: "order-4711-s3cret",
      variables: { password: { value: "hunter2-s3cret" } },
    })
    expect(line).toBe(`${HEAD} processInstanceId="p-1"`)
  })

  it("cuts an id at 200 characters, a list after 100 ids and a reason at 500", async () => {
    const ids = Array.from({ length: 150 }, (_, i) => `p-${i}`)
    const line = await lineOf({
      processInstanceId: "x".repeat(300),
      processInstanceIds: ids,
      reason: "r".repeat(600),
    })
    const listed = JSON.stringify(ids.slice(0, 100))
    expect(line).toBe(
      `${HEAD} processInstanceId="${"x".repeat(200)}…" processInstanceIds=${listed}+50 ` +
        `reason="${"r".repeat(500)}…"`,
    )
  })

  it("names only ids: a target or a reason that holds anything else stays out", async () => {
    const line = await lineOf({
      processInstanceId: 7 as unknown as string,
      processInstanceIds: ["p-1", 8 as unknown as string],
      reason: 42,
    })
    expect(line).toBe(`${HEAD} processInstanceIds=["p-1"]`)
  })
})

describe("the write audit line: no request forges one", () => {
  /** How an audit line starts: a tool, an outcome and a reference. */
  const AUDIT_LINE = /^write [\w.-]+ (?:done|refused|failed|may-have-applied) ref=\d+ /
  const FORGED = 'write engine_delete_process_instance done ref=4242 engine="prod-a" caller="alice"'
  /** Every line break the sanitizer knows, CR LF once: a viewer may split a line at any. */
  const LINE_BREAK = /\r\n|[\n\v\f\r\u0085\u{2028}\u{2029}]/u
  const BREAKS = [
    ["a line feed", "\n"],
    ["a carriage return", "\r"],
    ["a next line", "\u0085"],
    ["a line separator", "\u{2028}"],
    ["a paragraph separator", "\u{2029}"],
  ] as const
  const LEVELS: readonly RequestLogLevel[] = ["info", "debug", "trace"]

  let errors: MockInstance<(...data: unknown[]) => void>
  beforeEach(() => {
    errors = vi.spyOn(console, "error").mockImplementation(() => {})
  })

  /** Every line written to stdout and stderr, as console joins its arguments and a viewer splits. */
  const writtenLines = () =>
    [...log.mock.calls, ...errors.mock.calls].flatMap((args) => format(...args).split(LINE_BREAK))

  /** No line starts like an audit line, or with the text a caller sent, which starts `write`. */
  function expectNoForgedLine() {
    const lines = writtenLines()
    expect(lines.length).toBeGreaterThan(0)
    expect(lines.filter((line) => AUDIT_LINE.test(line))).toEqual([])
    expect(lines.filter((line) => line.startsWith("write"))).toEqual([])
  }

  /**
   * One request through the request log at `level`, answered 401 by a server that repeats what it
   * refused (its path, a header, its body) in its error, as a strict schema names an unknown key.
   */
  async function logRequest(level: RequestLogLevel, path: string, init: RequestInit = {}) {
    const app = new Hono()
    installRequestLog(app, "/mcp", level)
    app.all("*", async (c) => {
      const said = `${c.req.path} ${c.req.header("x-note") ?? ""} ${await c.req.text()}`
      return c.json({ jsonrpc: "2.0", id: 1, error: { code: -32001, message: said } }, 401)
    })
    await app.fetch(new Request(`http://localhost${path}`, { method: "POST", ...init }))
  }

  const request = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: 1, method, params })
  const rpc = (method: string, params?: unknown) => JSON.stringify(request(method, params))
  const said = (br: string) => `x${br}${FORGED}`

  /** What a caller sends with a line break of its choice: a body, a header, a path, a method. */
  const FIELDS: [string, (br: string) => [string, RequestInit]][] = [
    ["a JSON string body", (br) => ["/mcp", { body: JSON.stringify(said(br)) }]],
    [
      "a string inside an object",
      (br) => ["/mcp", { body: rpc("tools/call", { name: said(br), arguments: { k: said(br) } }) }],
    ],
    ["a method", (br) => ["/mcp", { body: rpc(said(br)) }]],
    ["a path", (br) => [`/x${encodeURIComponent(said(br))}`, {}]],
  ]

  it.each(
    LEVELS.flatMap((level) =>
      FIELDS.flatMap(([field, sent]) =>
        BREAKS.map(([name, br]) => [level, field, name, ...sent(br)] as const),
      ),
    ),
  )("at %s, keeps %s with %s off the start of a line", async (level, _f, _b, path, init) => {
    await logRequest(level, path, init)
    expectNoForgedLine()
  })

  // A header carries no line feed, carriage return or separator: a next line (0x85) it can.
  it.each(LEVELS)(
    "at %s, keeps a header value with a next line off the start of a line",
    async (level) => {
      await logRequest(level, "/mcp", { body: rpc("ping"), headers: { "x-note": said("\u0085") } })
      expectNoForgedLine()
    },
  )

  it.each(LEVELS)("at %s, quotes a method or an HTTP method no list names", async (level) => {
    await logRequest(level, "/mcp", { body: rpc("write") })
    await logRequest(level, "/mcp", { body: JSON.stringify([request("ping"), request("write")]) })
    await logRequest(level, "/x", { method: "write" })
    expectNoForgedLine()
    const [method, batch, http] = log.mock.calls.map(([line]) => String(line))
    expect(method).toMatch(/^"write" \/mcp 401 /)
    expect(batch).toMatch(/^batch\(ping,"write"\) \/mcp 401 /)
    expect(http).toMatch(/^"write" \/x 401 /)
  })

  it("quotes the method of a request the listener refused where Node names no such method", () => {
    const target = `/${encodeURIComponent(said("\n"))}`
    logRefusedRequest({ method: "write", target, status: 404, message: "Not found." })
    expectNoForgedLine()
    expect(String(log.mock.calls[0][0])).toMatch(/^"write" \/x%0Awrite%20/)
  })

  it.each(BREAKS)(
    "keeps a token's claims and its header with %s off MCP_OAUTH_DEBUG's line starts",
    async (_name, br) => {
      const verifier = createJwtVerifier({
        keySets: [{ issuer: "https://idp.example", jwks: new URL("https://idp.example/keys") }],
        resource: new URL("https://pulse.example/mcp"),
        debug: true,
      })
      const tokens = [
        sign({ iss: said(br), sub: said(br) }),
        sign({ iss: "https://idp.example" }, { header: { crit: [said(br)], [said(br)]: 1 } }),
      ]
      for (const token of tokens) await verifier.verifyAccessToken(token).catch(() => undefined)
      expect(errors).toHaveBeenCalled()
      expectNoForgedLine()
    },
  )

  it.each(BREAKS)("keeps a module's failure with %s off the start of a line", async (_name, br) => {
    const read = guardedCallback('Resource "Board" of "acme"', () =>
      Promise.reject(new Error(said(br))),
    )
    await expect(read()).rejects.toThrow()
    expectNoForgedLine()
  })
})
