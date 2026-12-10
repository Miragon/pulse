import { describe, expect, expectTypeOf, it } from "vitest"
import type { ShellHost, TestViewHostProps } from "./index.js"

/**
 * What a widget test hands `TestViewHost` as `host`, named by the entry (the starter's exports
 * audit of 2026-12-10): a test's helper around it types the host it takes as `ShellHost`. Types
 * are erased at run time: `pnpm typecheck` holds them.
 */
describe("the host a widget test hands TestViewHost", () => {
  it("is a ShellHost, named by the entry", () => {
    expectTypeOf<TestViewHostProps["host"]>().toEqualTypeOf<Partial<ShellHost> | undefined>()
    const host: TestViewHostProps["host"] = { theme: "dark", locale: "de-DE" }
    const named: Partial<ShellHost> | undefined = host
    expect(named).toBe(host)
  })
})
