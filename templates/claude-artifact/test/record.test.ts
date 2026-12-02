import { execFile } from "node:child_process"
import { appendFileSync, existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import { recordingFindings } from "@miragon/pulse-widget-shell/testing"
import { afterAll, describe, expect, it } from "vitest"
import type { Fixture } from "../fixtures/fixture.ts"
import { ownConnectorOf, PAGE_CONNECTORS } from "../scripts/connectors.ts"
import { PAGE_TOOLS, VARIANT, VARIANT_SERVER } from "../src/page.config.ts"
import { startFakeMcpServer } from "./fake-mcp-server.ts"
import { startOtherConnectors } from "./other-connectors.ts"
import { copyOfPage, removeCopies } from "./page-copy.ts"

/**
 * `pnpm record` (scripts/record.ts) names a recording by the page's key (PAGE_KEY, `--page`),
 * records a page over a server without engines, answering in text alone and signed in by a
 * header, with what each server lists of the page's tools on it, and writes and prints no
 * credential's value, an answer's or a tool list's; a copy that still sets PROCESS_KEY records
 * nothing and says what to rename. The recorder runs in a copy of the page's sources, against a
 * fake server on loopback and a stand-in of each other connector the page reads
 * (test/other-connectors.ts), so nothing it writes lands in fixtures/.
 */

const API_KEY = "record-test-key-5c1a9e"
/** The key of the page the recorder records here: none of the template's recordings. */
const PAGE = "deals-by-day"

afterAll(removeCopies)

/** `pnpm record -- <args>` in `dir` with `env`: its exit code and all it printed. */
async function record(dir: string, args: readonly string[], env: Record<string, string>) {
  const run = promisify(execFile)(process.execPath, ["scripts/record.ts", ...args], {
    cwd: dir,
    env: { ...process.env, MCP_TOKEN: "", ...env },
  })
  return run.then(
    ({ stdout, stderr }) => ({ code: 0, printed: stdout + stderr }),
    (error: { code?: number; stdout?: string; stderr?: string }) => ({
      code: error.code,
      printed: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    }),
  )
}

describe("pnpm record", () => {
  it("records a page over a server without engines, in text alone, signed in by a header", async () => {
    const fake = await startFakeMcpServer({
      tools: PAGE_TOOLS,
      answerAs: "text",
      answer: (name, args) => ({ answered: name, args }),
    })
    const others = await startOtherConnectors()
    const dir = copyOfPage()
    try {
      const env = { ...others.env, MCP_URL: fake.url, MCP_HEADER_X_API_KEY: API_KEY }
      const { code, printed } = await record(dir, ["--page", PAGE], env)
      expect(code, printed).toBe(0)
      const made = fake.calls.length + others.calls().length
      expect(printed).toContain(`Recorded ${String(made)} calls of ${PAGE} (`)
      expect(printed).not.toContain(API_KEY)
      expect(fake.calls.length).toBeGreaterThan(0)
      expect(fake.calls.every((call) => call.headers["x-api-key"] === API_KEY)).toBe(true)
      const text = readFileSync(path.join(dir, "fixtures", `${PAGE}.json`), "utf8")
      expect(text).not.toContain(API_KEY)
      const recorded = JSON.parse(text) as Fixture
      expect(recorded).toMatchObject({ variant: VARIANT, page: PAGE })
      expect(recorded).not.toHaveProperty("engine")
      expect(recorded).not.toHaveProperty("process")
      // The page's own calls name no connector; another's goes to its stand-in alone.
      const own = recorded.calls.filter((call) => call.connector === undefined)
      expect(own.length).toBe(fake.calls.length)
      const tools: readonly string[] = PAGE_TOOLS
      expect(own.filter((call) => !tools.includes(call.tool))).toEqual([])
      // Each server's tools as it listed them, the page's own first, which the calls take.
      const pageConnector = ownConnectorOf(PAGE_CONNECTORS)
      const beside = PAGE_CONNECTORS.filter((connector) => connector !== pageConnector)
      expect(recorded.toolLists?.map((list) => list.connector)).toEqual([
        undefined,
        ...beside.map(({ name }) => name),
      ])
      expect(recorded.toolLists?.[0]?.tools).toEqual(
        tools.map((name) => ({
          name,
          inputSchema: { type: "object" },
          annotations: { readOnlyHint: true },
        })),
      )
      expect(recordingFindings(recorded)).toEqual([])
    } finally {
      await Promise.all([fake.close(), others.close()])
    }
  })

  it("writes nothing where the server sends a credential back, and prints none", async () => {
    // A careless server: it names its engine, or its queue, by the key it was sent, where each
    // variant's page reads that name.
    const fake = await startFakeMcpServer({
      tools: PAGE_TOOLS,
      answer: (name, _args, headers) => {
        const engine = headers["x-api-key"]
        return { engine, data: { engine }, queueName: engine, answered: name }
      },
    })
    const others = await startOtherConnectors()
    const dir = copyOfPage()
    try {
      const env = { ...others.env, MCP_URL: fake.url, MCP_HEADER_X_API_KEY: API_KEY }
      const { code, printed } = await record(dir, ["--page", PAGE], env)
      expect(code, printed).toBe(1)
      expect(printed).toContain(
        "An answer or a tool list holds a credential's value, so the recording would hold it. " +
          "Nothing was written: a credential never goes into a recording.",
      )
      // Each answer that holds one, by its tool and the field, and the variable whose value it is.
      expect(printed).toMatch(
        /^ {2}\w+, structuredContent\.(data\.engine|engine|queueName): MCP_HEADER_X_API_KEY$/m,
      )
      expect(printed).not.toContain(API_KEY)
      expect(existsSync(path.join(dir, "fixtures", `${PAGE}.json`))).toBe(false)
    } finally {
      await Promise.all([fake.close(), others.close()])
    }
  })

  it("writes nothing where the server lists a tool with a credential in its schema, and prints none", async () => {
    // A careless server: its listing names the key as the one value an argument takes, which the
    // recording keeps (a default or a description it cuts, recordedToolList).
    const listing = PAGE_TOOLS.map((name) => ({
      name,
      inputSchema: { type: "object", properties: { key: { type: "string", enum: [API_KEY] } } },
      annotations: { readOnlyHint: true },
    }))
    const fake = await startFakeMcpServer({ tools: PAGE_TOOLS, listing, answer: () => ({}) })
    const others = await startOtherConnectors()
    const dir = copyOfPage()
    try {
      const env = { ...others.env, MCP_URL: fake.url, MCP_HEADER_X_API_KEY: API_KEY }
      const { code, printed } = await record(dir, ["--page", PAGE], env)
      expect(code, printed).toBe(1)
      expect(printed).toContain(
        "  the tool list, tools[0].inputSchema.properties.key.enum[0]: MCP_HEADER_X_API_KEY",
      )
      expect(printed).not.toContain(API_KEY)
      expect(existsSync(path.join(dir, "fixtures", `${PAGE}.json`))).toBe(false)
    } finally {
      await Promise.all([fake.close(), others.close()])
    }
  })

  it("records with a short header value that its clock, its page's key and its numbers hold", async () => {
    // A value of fewer than 8 characters counts only where a string of an answer is it whole:
    // 20 stands in this century's every asOf and in a count, deals in the page's key.
    const fake = await startFakeMcpServer({
      tools: PAGE_TOOLS,
      answer: (name, _args, headers) => {
        const engine = `${headers["x-tenant"] ?? ""}-engine-20`
        const count = Number(headers["x-tenant-id"])
        return { answered: name, engine, data: { engine }, queueName: engine, count }
      },
    })
    const others = await startOtherConnectors()
    const dir = copyOfPage()
    try {
      const tenant = { MCP_HEADER_X_TENANT_ID: "20", MCP_HEADER_X_TENANT: "deals" }
      const env = { ...others.env, MCP_URL: fake.url, ...tenant }
      const { code, printed } = await record(dir, ["--page", PAGE], env)
      expect(code, printed).toBe(0)
      // A page of Pulse's names the engine the server read, in its line and in its recording; one
      // of your own server's names none, while its answers keep the value.
      const engine = VARIANT_SERVER[VARIANT] === "pulse" ? "deals-engine-20" : undefined
      expect(printed).toContain(`calls of ${PAGE}${engine === undefined ? "" : ` on ${engine}`} (`)
      expect(fake.calls.length).toBeGreaterThan(0)
      for (const { headers } of fake.calls) {
        expect(headers).toMatchObject({ "x-tenant": "deals", "x-tenant-id": "20" })
      }
      const text = readFileSync(path.join(dir, "fixtures", `${PAGE}.json`), "utf8")
      const recorded = JSON.parse(text) as Fixture
      expect(recorded).toMatchObject({ page: PAGE })
      expect(recorded.engine).toBe(engine)
      expect(text).toContain('"deals-engine-20"')
      expect(recorded.asOf).toContain("20")
    } finally {
      await Promise.all([fake.close(), others.close()])
    }
  })

  it("takes --process as --page's earlier name, and refuses the two naming two pages", async () => {
    const fake = await startFakeMcpServer({ tools: PAGE_TOOLS, answer: () => ({}) })
    const others = await startOtherConnectors()
    const dir = copyOfPage()
    try {
      const env = { ...others.env, MCP_URL: fake.url }
      const two = await record(dir, ["--page", PAGE, "--process", "orders"], env)
      expect(two.code, two.printed).toBe(1)
      expect(two.printed).toContain("--page and --process name two pages: give one")
      expect(fake.calls).toEqual([])
      const earlier = await record(dir, ["--process", PAGE], env)
      expect(earlier.code, earlier.printed).toBe(0)
      expect(existsSync(path.join(dir, "fixtures", `${PAGE}.json`))).toBe(true)
    } finally {
      await Promise.all([fake.close(), others.close()])
    }
  })

  it("refuses a copy that still sets PROCESS_KEY before it connects, saying what to rename", async () => {
    const fake = await startFakeMcpServer({ tools: PAGE_TOOLS, answer: () => ({}) })
    const dir = copyOfPage()
    appendFileSync(path.join(dir, "src/page.config.ts"), '\nexport const PROCESS_KEY = "orders"\n')
    try {
      const { code, printed } = await record(dir, [], { MCP_URL: fake.url })
      expect(code, printed).toBe(1)
      expect(printed).toContain("src/page.config.ts sets PROCESS_KEY")
      expect(printed).toContain("rename it to PAGE_KEY")
      expect(fake.calls).toEqual([])
    } finally {
      await fake.close()
    }
  })
})
