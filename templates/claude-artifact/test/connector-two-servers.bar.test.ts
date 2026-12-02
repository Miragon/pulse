import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { removeCopies } from "./page-copy.ts"
import { desksEnv, record, startDesks, TWO_DESKS, twoDeskCopy } from "./two-desks.ts"

/**
 * A page over two connectors passes its own bar (test/two-desks.ts: the `connector` page with a
 * second support desk of CONNECTORS beside its own, recorded by `pnpm record` against both desks):
 * `pnpm typecheck`, with the second desk's recorded read in its own table whatever the variant
 * (`src/data/other-recorded-reads.ts`), and its own tests of its recordings and of the recorder,
 * test/fixtures.test.ts recording its recording again connector by connector and
 * test/record.test.ts recording against a stand-in of each connector. In the copy itself, as a
 * copy that adds a connector runs them; its sources are the template's.
 */

/** What the copy holds: the page's sources, its tests and their configuration. */
const PARTS = [
  "scripts",
  "src",
  "fixtures",
  "test",
  "tsconfig.json",
  "vite.config.ts",
  "vitest.config.ts",
  "index.html",
]

/** This run's own variables, which would make the copy's run a worker of this one. */
const OWN_RUN = new Set(["VITEST", "VITEST_POOL_ID", "VITEST_WORKER_ID", "VITEST_MODE"])

/** `node <script> <args>` in `dir`: its exit code and all it printed, without colours. */
async function runIn(dir: string, script: string, args: readonly string[]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !OWN_RUN.has(name)))
  const run = promisify(execFile)(process.execPath, [script, ...args], {
    cwd: dir,
    env: { ...env, MCP_TOKEN: "", NO_COLOR: "1" },
    maxBuffer: 16 * 1024 * 1024,
  })
  return run.then(
    ({ stdout, stderr }) => ({ code: 0, printed: stdout + stderr }),
    (error: { code?: number; stdout?: string; stderr?: string }) => ({
      code: error.code,
      printed: `${error.stdout ?? ""}${error.stderr ?? ""}`,
    }),
  )
}

afterAll(removeCopies)

describe.runIf(TWO_DESKS)("a page over two connectors passes its own bar", () => {
  let dir = ""

  beforeAll(async () => {
    const desks = await startDesks()
    try {
      dir = twoDeskCopy(PARTS)
      const { code, printed } = await record(dir, [], desksEnv(desks))
      if (code !== 0) throw new Error(printed)
    } finally {
      await desks.close()
    }
  }, 60_000)

  it("typechecks, the second connector's recorded read in a table of its own", async () => {
    const { code, printed } = await runIn(dir, "node_modules/typescript/bin/tsc", ["--noEmit"])
    expect(code, printed).toBe(0)
  }, 120_000)

  it("passes its tests of its recordings and of the recorder, a stand-in for each connector", async () => {
    const tests = ["test/fixtures.test.ts", "test/record.test.ts"]
    const { code, printed } = await runIn(dir, "node_modules/vitest/vitest.mjs", ["run", ...tests])
    expect(code, printed).toBe(0)
    expect(printed).toMatch(/Test Files {2}2 passed \(2\)/)
  }, 180_000)
})
