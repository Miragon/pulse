import { spawnSync } from "node:child_process"
import { describe, expect, it } from "vitest"
import { noExecutableReason } from "./exe/sea.js"
import { CLI_LAYOUT } from "./licenses/bundles.js"

/** Loaded before build-exe.ts: the process reads as an Intel Mac's. */
const AS_INTEL_MAC = `data:text/javascript,${encodeURIComponent(
  'Object.defineProperty(process, "platform", { value: "darwin" });' +
    'Object.defineProperty(process, "arch", { value: "x64" });',
)}`

/**
 * build:exe on an Intel Mac, which gets no executable (owner decision 2026-12-09): it stops before
 * it reads the bundle or copies node, in the one sentence of scripts/exe/sea.ts, rather than build
 * an executable that stops in dyld.
 */
describe.skipIf(process.platform === "win32")("build:exe on an Intel Mac", () => {
  it("stops at once, saying why and what to take instead", () => {
    const built = spawnSync(
      process.execPath,
      ["--import", AS_INTEL_MAC, "--import", "tsx", "scripts/build-exe.ts"],
      { cwd: CLI_LAYOUT.home, encoding: "utf8" },
    )
    expect(built.stderr.trim()).toBe(noExecutableReason("darwin", "x64"))
    expect(built.stdout).toBe("")
    expect(built.status).toBe(1)
  })
})
