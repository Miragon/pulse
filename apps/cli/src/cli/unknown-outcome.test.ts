/**
 * Whether a failed request says that its write may have been applied, through `run()`: a gateway's
 * error page, an exception of the engine, a deadline and a broken connection, each on a write and
 * on a read.
 */

import { describe, expect, it } from "vitest"
import { errorOf } from "../../test/support/cli-operation.js"
import {
  BASE_URL,
  connectionRefused,
  connectionReset,
  engineError,
  fakeServer,
  gatewayTimeout,
  noAnswer,
} from "../../test/support/fake-fetch.js"
import { execute, fakeRuntime } from "../../test/support/fake-runtime.js"
import { run } from "./run.js"

type Answer = () => Response | Promise<Response>

const throwing = (error: () => Error) => (): Response => {
  throw error()
}
const FIRST =
  "Check the state before you send this write again, e.g. with `pulse job list`: it may have been applied."

async function failed(args: readonly string[], method: string, path: string, answer: Answer) {
  const server = fakeServer().on(method, path, answer)
  const timeout = ["--timeout", answer === noAnswer ? "20" : "5000"]
  const result = await execute(run, [...args, ...timeout], fakeRuntime({ fetch: server.fetch }))
  return { ...result, server }
}

const write = (answer: Answer, ...args: string[]) =>
  failed(["job", "execute", "j1", ...args], "POST", "/job/j1/execute", answer)
const read = (answer: Answer, ...args: string[]) =>
  failed(["job", "get", "j1", ...args], "GET", "/job/j1", answer)

describe("a write whose outcome is unknown", () => {
  it.each<[string, Answer, Record<string, unknown>]>([
    [
      "a gateway's 504 with HTML",
      gatewayTimeout,
      { code: "HTTP_SERVER_ERROR", exitCode: 7, message: "HTTP 504 Gateway Timeout", status: 504 },
    ],
    [
      "an empty 502",
      () => new Response(null, { status: 502 }),
      { code: "HTTP_SERVER_ERROR", exitCode: 7, message: "HTTP 502 Bad Gateway", status: 502 },
    ],
    [
      "the deadline",
      noAnswer,
      { code: "TIMEOUT", exitCode: 8, message: "Request timed out after 20 ms" },
    ],
    [
      "a connection that broke",
      throwing(connectionReset),
      {
        code: "NETWORK",
        exitCode: 8,
        message: `The connection to ${BASE_URL}/job/j1/execute broke before the answer came (ECONNRESET)`,
      },
    ],
  ])("says so for %s, once sent, and leads with what to do", async (_name, answer, expected) => {
    const { code, stdout, stderr, server } = await write(answer)
    const error = errorOf(stderr)
    expect(error).toMatchObject({ ...expected, mayHaveApplied: true })
    expect(code).toBe(expected.exitCode)
    expect(String(error.hint).startsWith(FIRST)).toBe(true)
    expect(String(error.hint)).not.toContain("retrying unchanged rarely helps")
    expect(String(error.hint)).not.toContain("Is the engine running?")
    expect(stdout).toBe("")
    expect(server.requests).toHaveLength(1)
  })

  it("names it in the text for people", async () => {
    const { stderr } = await write(gatewayTimeout, "-o", "table")
    expect(stderr).toMatch(
      /^Error: HTTP 504 Gateway Timeout\n {2}Outcome: unknown, the write may have been applied\n {2}Request: POST /,
    )
  })

  it("says so for a raw request too", async () => {
    const { stderr } = await failed(
      ["api", "POST", "/job/j1/execute"],
      "POST",
      "/job/j1/execute",
      gatewayTimeout,
    )
    expect(errorOf(stderr)).toMatchObject({ status: 504, mayHaveApplied: true })
  })

  it.each<[string, Answer]>([
    ["an exception of the engine", () => engineError(500, "ProcessEngineException", "boom")],
    ["a refused connection", throwing(connectionRefused)],
    ["a 403", () => new Response("", { status: 403 })],
  ])("is no question after %s", async (_name, answer) => {
    const { stderr } = await write(answer)
    expect(errorOf(stderr)).not.toHaveProperty("mayHaveApplied")
    expect(String(errorOf(stderr).hint)).not.toContain("may have been applied")
  })
})

describe("a read that fails the same way", () => {
  it.each<[string, Answer, string]>([
    ["a gateway's 504 with HTML", gatewayTimeout, "The engine could not process the request;"],
    [
      "an empty 502",
      () => new Response(null, { status: 502 }),
      "The engine could not process the request;",
    ],
    [
      "an exception of the engine",
      () => engineError(500, "ProcessEngineException", "boom"),
      "The engine could not process the request;",
    ],
    ["the deadline", noAnswer, "Increase the timeout with --timeout <ms>"],
    ["a connection that broke", throwing(connectionReset), "Is the engine running?"],
  ])("keeps its words for %s", async (_name, answer, hint) => {
    const { stderr } = await read(answer)
    const error = errorOf(stderr)
    expect(error).not.toHaveProperty("mayHaveApplied")
    expect(String(error.hint).startsWith(hint)).toBe(true)
    expect((await read(answer, "-o", "table")).stderr).not.toContain("Outcome:")
  })
})
