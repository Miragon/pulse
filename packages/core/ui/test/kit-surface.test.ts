/// <reference types="node" />
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { beforeAll, describe, expect, it } from "vitest"
import {
  KIT_SURFACE_GOLDEN,
  kitSurfaceDrift,
  type KitSurfaceRead,
  readKitSurface,
  renderKitSurface,
} from "../../../../scripts/kit-surface-reader.mjs"

/**
 * The kit surface of @miragon/pulse-ui (K1 of #768): every name of `.` and `./format` with its
 * declared type, read from the declarations the package's build would write now (emitted from
 * src/ in memory, so a run that never built the package reads no last build), held by
 * test/__golden__/kit-surface.json. A changed type changes the golden only through
 * `pnpm --fail-if-no-match --filter @miragon/pulse-ui golden:update`; lint:ratchets lets a name
 * leave the golden only after a release whose golden marks it `@deprecated`
 * (scripts/kit-surface.mjs).
 */

const HOME = join(dirname(fileURLToPath(import.meta.url)), "..")
const GOLDEN = join(HOME, KIT_SURFACE_GOLDEN)
const UPDATE = "pnpm --fail-if-no-match --filter @miragon/pulse-ui golden:update"

/**
 * Emitting the declarations type-checks the package's sources: about 15 s on a core of its own,
 * minutes beside the other packages' suites on a loaded runner.
 */
const EMIT_TIMEOUT = 300_000

describe("the kit surface", () => {
  let read: KitSurfaceRead

  beforeAll(() => {
    read = readKitSurface(HOME, { fromSource: true })
  }, EMIT_TIMEOUT)

  it("holds every name of the kit's entries with its declared type", () => {
    if (process.env.GOLDEN_UPDATE === "1") {
      expect(process.env.CI, "the golden is written locally, never in CI").toBeUndefined()
      writeFileSync(GOLDEN, renderKitSurface(read.surface))
    }
    expect(kitSurfaceDrift(readFileSync(GOLDEN, "utf8"), read.surface), UPDATE).toEqual([])
  })

  it("finds every name the kit lists", () => {
    expect(read.missing).toEqual([])
    expect(read.unlisted).toEqual([])
  })

  it("exports every type of its own a signature of an entry names, but the ones decided out", () => {
    // Every entry, the kit's and the others: a type a customer reads in a signature it can import
    // (`KpiCell.trendDirection`'s `TrendDirection`), or UNEXPORTED_TYPES says why it needs not.
    expect(read.unexported).toEqual([])
  })

  it("reads the components, the charts and the formatters", () => {
    const { entries } = read.surface
    expect(Object.keys(entries)).toEqual(["@miragon/pulse-ui", "@miragon/pulse-ui/format"])
    expect(entries["@miragon/pulse-ui"]?.SectionState?.declared).toMatch(
      /^function SectionState<T>\(__0: SectionStateProps<T>\)/,
    )
    expect(entries["@miragon/pulse-ui/format"]?.chartValueOf?.declared).toBe(
      "function chartValueOf(value: unknown): Count",
    )
  })

  it("holds no path of this machine and no file of the build", () => {
    const text = renderKitSurface(read.surface)
    expect(text).not.toContain(HOME)
    expect(text).not.toMatch(/import\("\.{1,2}\//)
  })

  it("runs again when the reader changes", () => {
    const turbo = JSON.parse(readFileSync(join(HOME, "turbo.json"), "utf8")) as {
      tasks: { test: { inputs: string[] } }
    }
    expect(turbo.tasks.test.inputs).toEqual(
      expect.arrayContaining([
        "$TURBO_ROOT$/scripts/kit-surface.mjs",
        "$TURBO_ROOT$/scripts/kit-surface-reader.mjs",
        "$TURBO_ROOT$/scripts/kit-surface-reader.d.mts",
        "$TURBO_ROOT$/scripts/kit-surface-declarations.mjs",
        "$TURBO_ROOT$/scripts/kit-surface-symbols.mjs",
      ]),
    )
  })
})
