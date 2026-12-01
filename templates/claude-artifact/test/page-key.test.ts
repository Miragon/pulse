import { existsSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { build, createServer } from "vite"
import { afterAll, describe, expect, it } from "vitest"
import { pageKeyOf, pageKeyRefusal, pageOf } from "../fixtures/fixture.ts"
import * as config from "../src/page.config.ts"
import { PAGE_KEY } from "../src/page.config.ts"
import { copyOfPage, removeCopies } from "./page-copy.ts"

/**
 * The page's key, PAGE_KEY of src/page.config.ts, which names its recording: a copy that sets
 * PROCESS_KEY, its name before, in its place stops `pnpm dev`, `pnpm build` and `pnpm test` with
 * words that say to rename it (vite.config.ts), before Vite reads the page, whose named import of
 * PAGE_KEY would fail on its own words. The recorder's refusal is test/record.test.ts'.
 */

afterAll(removeCopies)

describe("the page's key", () => {
  it("is PAGE_KEY, which names the page's recording", () => {
    expect(pageKeyRefusal(config)).toBeNull()
    expect(pageKeyOf(config)).toBe(PAGE_KEY)
    expect(pageOf({ asOf: "", timeZone: "UTC", calls: [], page: "a" })).toBe("a")
    // A recording made before the keys names its page by its process.
    expect(pageOf({ asOf: "", timeZone: "UTC", calls: [], process: "b" })).toBe("b")
  })

  it("refuses a copy that still sets PROCESS_KEY, saying to rename it, and one without PAGE_KEY", () => {
    const rename = expect.stringMatching(/sets PROCESS_KEY, .*: rename it to PAGE_KEY/)
    expect(pageKeyRefusal({ PAGE_KEY: "orders", PROCESS_KEY: "orders" })).toEqual(rename)
    expect(pageKeyRefusal({ PROCESS_KEY: "orders" })).toEqual(rename)
    expect(() => pageKeyOf({ PROCESS_KEY: "orders" })).toThrow(/rename it to PAGE_KEY/)
    for (const without of [{}, { PAGE_KEY: "" }, { PAGE_KEY: 7 }]) {
      expect(pageKeyRefusal(without)).toMatch(/^src\/page\.config\.ts sets no PAGE_KEY/)
    }
  })
})

describe("a copy that sets PROCESS_KEY in place of PAGE_KEY", () => {
  const RENAME = /src\/page\.config\.ts sets PROCESS_KEY, .*: rename it to PAGE_KEY/

  /** A copy whose src/page.config.ts exports PROCESS_KEY where PAGE_KEY stood, as before. */
  function renamedBack(): { dir: string; configFile: string } {
    const parts = ["src", "fixtures", "scripts", "vite.config.ts", "index.html", "package.json"]
    const dir = copyOfPage(parts)
    const file = path.join(dir, "src/page.config.ts")
    const text = readFileSync(file, "utf8")
    const declared = /^export const PAGE_KEY = /m
    expect(text).toMatch(declared)
    writeFileSync(file, text.replace(declared, "export const PROCESS_KEY = "))
    return { dir, configFile: path.join(dir, "vite.config.ts") }
  }

  it("stops pnpm build, and so pnpm test, before it builds, saying to rename it", async () => {
    const { dir, configFile } = renamedBack()
    await expect(build({ root: dir, configFile, logLevel: "silent" })).rejects.toThrow(RENAME)
    expect(existsSync(path.join(dir, "dist"))).toBe(false)
  })

  it("stops pnpm dev before it serves the page, saying to rename it", async () => {
    const { dir, configFile } = renamedBack()
    const started = createServer({
      root: dir,
      configFile,
      logLevel: "silent",
      server: { host: "127.0.0.1", port: 0, watch: null },
    })
    const served = started.then(async (server) => {
      await server.close()
      return "served"
    })
    await expect(served).rejects.toThrow(RENAME)
  })
})
