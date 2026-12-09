import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { beforeAll, describe, expect, it } from "vitest"
import { parse } from "yaml"
import { EXE_TARGETS, exeTarget } from "./exe/sea.js"
import { CLI_LAYOUT } from "./licenses/bundles.js"

/** The parts of publish-homebrew.yml its verify job checks the formula with. */
interface Verify {
  strategy: { matrix: { include: { runner: string; installs: boolean }[] } }
  steps: { if?: string; run?: string }[]
}

const BASE = "https://github.com/Miragon/pulse/releases/download/v1.2.3"
/** The archives a release attaches: one per executable but the Windows one. */
const ARCHIVES = EXE_TARGETS.filter((key) => !key.startsWith("win32-")).map((key) => {
  const [platform = "", arch = ""] = key.split("-")
  return `${exeTarget(platform, arch).fileName}.tar.xz`
})
/** The architecture of every macOS executable the release builds. */
const MAC_ARCHES = EXE_TARGETS.filter((key) => key.startsWith("darwin-")).map((key) =>
  key.slice("darwin-".length),
)
/** A checksum of each archive's own, so a url that takes another archive's shows. */
const sum = (archive: string): string => createHash("sha256").update(archive).digest("hex")

/**
 * apps/cli/scripts/homebrew-formula.sh: the formula takes the archive of each executable a release
 * attaches for macOS and Linux. An Intel Mac gets none (owner decision 2026-12-09), so on macOS the
 * formula asks for the architecture of the one macOS executable, which Homebrew refuses elsewhere
 * before it downloads anything; publish-homebrew.yml checks that refusal on an Intel runner.
 */
describe.skipIf(process.platform === "win32")("the Homebrew formula", () => {
  let formula = ""
  beforeAll(() => {
    const dir = mkdtempSync(join(tmpdir(), "pulse-cli-formula-"))
    const sums = join(dir, "pulse-cli-SHA256SUMS")
    writeFileSync(sums, ARCHIVES.map((archive) => `${sum(archive)}  ${archive}\n`).join(""))
    const script = join(CLI_LAYOUT.home, "scripts", "homebrew-formula.sh")
    const written = spawnSync("bash", [script, "1.2.3", sums], { encoding: "utf8" })
    rmSync(dir, { recursive: true, force: true })
    expect(written.stderr).toBe("")
    expect(written.status).toBe(0)
    formula = written.stdout
  })

  it("takes the archive of every macOS and Linux executable of the release, with its checksum", () => {
    const sources = [...formula.matchAll(/^ *url "(.+)"\n *sha256 "(\w+)"$/gm)]
    const archives = sources.map(([, url = ""]) => url.slice(`${BASE}/`.length))
    expect(archives.toSorted()).toEqual(ARCHIVES.toSorted())
    for (const [, url = "", sha256] of sources)
      expect(sha256).toBe(sum(url.split("/").at(-1) ?? ""))
  })

  it("asks for arm64 on macOS, so an Intel Mac takes no archive, while Linux takes both", () => {
    expect(MAC_ARCHES).toEqual(["arm64"])
    expect(formula).toContain(
      `  url "${BASE}/pulse-cli-macos-arm64.tar.xz"\n` +
        `  sha256 "${sum("pulse-cli-macos-arm64.tar.xz")}"\n  license "MIT"\n\n` +
        "  on_macos do\n    depends_on arch: :arm64\n  end\n\n  on_linux do\n    on_arm do\n",
    )
    expect(formula).toContain(`/pulse-cli-linux-arm64.tar.xz"\n`)
    expect(formula).toContain(`    end\n    on_intel do\n      url "${BASE}/pulse-cli-linux-x64`)
    expect(formula).not.toMatch(/macos-x64|on_intel do\n +url "[^"]+macos/)
  })

  it("is refused on an Intel Mac and installed elsewhere by publish-homebrew.yml's check", () => {
    const workflow = join(CLI_LAYOUT.repo, ".github/workflows/publish-homebrew.yml")
    const verify = (parse(readFileSync(workflow, "utf8")) as { jobs: { verify: Verify } }).jobs
      .verify
    const legs = verify.strategy.matrix.include
    const intel = (runner: string) => /^macos-.*-intel$/.test(runner)
    expect(legs.filter(({ installs }) => installs).some(({ runner }) => intel(runner))).toBe(false)
    expect(legs.filter(({ installs }) => !installs).map(({ runner }) => intel(runner))).toEqual([
      true,
    ])
    const refusal = verify.steps.find((step) => step.if === "${{ !matrix.installs }}")
    expect(refusal?.run).toContain(
      `grep -F "The ${MAC_ARCHES.join()} architecture is required for this software."`,
    )
  })

  it("runs again in turbo when publish-homebrew.yml changes, which it reads", () => {
    const turbo = JSON.parse(readFileSync(join(CLI_LAYOUT.home, "turbo.json"), "utf8")) as {
      tasks: { test: { inputs: string[] } }
    }
    expect(turbo.tasks.test.inputs).toContain("$TURBO_ROOT$/.github/workflows/publish-homebrew.yml")
  })
})
