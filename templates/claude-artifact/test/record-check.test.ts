import { readFileSync } from "node:fs"
import path from "node:path"
import { afterAll, describe, expect, it } from "vitest"
import { PAGE_TOOLS } from "../src/page.config.ts"
import { startFakeMcpServer } from "./fake-mcp-server.ts"
import { startOtherConnectors } from "./other-connectors.ts"
import { copyOfPage, removeCopies } from "./page-copy.ts"
import { record } from "./two-desks.ts"

/**
 * `pnpm record -- --check` (scripts/record.ts) holds a committed recording to what its servers
 * list now, the one check that sees a server change after the recording: the copy's tests hold a
 * recording only to the lists recorded beside it. It calls no tool and writes nothing. It runs in
 * a copy of the page's sources against a fake server on loopback and a stand-in of each other
 * connector the page reads (test/other-connectors.ts), as test/record.test.ts does.
 */

/** The key of the page recorded and checked here: none of the template's recordings. */
const PAGE = "deals-by-day"
const FILE = `fixtures/${PAGE}.json`

afterAll(removeCopies)

/** A server that lists the page's tools read-only, each now requiring `tenant`. */
const requiringTenant = () =>
  startFakeMcpServer({
    tools: PAGE_TOOLS,
    listing: PAGE_TOOLS.map((name) => ({
      name,
      inputSchema: { type: "object", required: ["tenant"] },
      annotations: { readOnlyHint: true },
    })),
    answer: () => ({}),
  })

describe("pnpm record -- --check", () => {
  it("passes a recording its servers' lists now take, and names a server that changed since", async () => {
    const fake = await startFakeMcpServer({ tools: PAGE_TOOLS, answer: (name) => ({ name }) })
    const changed = await requiringTenant()
    const others = await startOtherConnectors()
    const dir = copyOfPage()
    try {
      const env = { ...others.env, MCP_URL: fake.url }
      const recorded = await record(dir, ["--page", PAGE], env)
      expect(recorded.code, recorded.printed).toBe(0)
      const written = readFileSync(path.join(dir, FILE), "utf8")
      const made = fake.calls.length + others.calls().length
      const same = await record(dir, ["--check", "--page", PAGE], env)
      expect(same.code, same.printed).toBe(0)
      expect(same.printed).toContain(`${FILE} fits what its servers list now`)
      // The server changed since: each tool the page calls takes an argument it does not pass.
      const drift = await record(dir, ["--check", "--page", PAGE], {
        ...env,
        MCP_URL: changed.url,
      })
      expect(drift.code, drift.printed).toBe(1)
      expect(drift.printed).toContain(`${FILE} no longer fits what its servers list now:`)
      const own = (JSON.parse(written) as { calls: { tool: string; connector?: string }[] }).calls
      for (const { tool } of own.filter((call) => call.connector === undefined)) {
        expect(drift.printed).toContain(`  ${tool} lacks the required tenant (tool list now)`)
      }
      // No tool called and nothing written, either way.
      expect(fake.calls.length + others.calls().length).toBe(made)
      expect(changed.calls).toEqual([])
      expect(readFileSync(path.join(dir, FILE), "utf8")).toBe(written)
    } finally {
      await Promise.all([fake.close(), changed.close(), others.close()])
    }
  })

  it("says a recording is missing, and refuses --from beside it", async () => {
    const fake = await startFakeMcpServer({ tools: PAGE_TOOLS, answer: () => ({}) })
    const dir = copyOfPage()
    try {
      const missing = await record(dir, ["--check", "--page", "no-such-page"], {
        MCP_URL: fake.url,
      })
      expect(missing.code, missing.printed).toBe(1)
      expect(missing.printed).toContain("fixtures/no-such-page.json is missing: record the page")
      const both = await record(dir, ["--check", "--from", FILE], { MCP_URL: fake.url })
      expect(both.code, both.printed).toBe(1)
      expect(both.printed).toContain("--check reads the servers and --from an earlier recording")
      expect(fake.calls).toEqual([])
    } finally {
      await fake.close()
    }
  })
})
