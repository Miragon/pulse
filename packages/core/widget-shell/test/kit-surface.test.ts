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
 * The kit surface of @miragon/pulse-widget-shell (K1 of #768): the page half of `/widgets`,
 * `/claude-artifact`, `/testing` and two names of `/server`, each name with its declared type,
 * read from the declarations the package's build would write now (emitted from src/ in memory, so
 * a run that never built the package reads no last build), held by
 * test/__golden__/kit-surface.json. A changed type changes the golden only through
 * `pnpm --fail-if-no-match --filter @miragon/pulse-widget-shell golden:update`; lint:ratchets lets
 * a name leave the golden only after a release whose golden marks it `@deprecated`
 * (scripts/kit-surface.mjs lists the names and says why each entry is in or out).
 */

const HOME = join(dirname(fileURLToPath(import.meta.url)), "..")
const GOLDEN = join(HOME, KIT_SURFACE_GOLDEN)
const UPDATE = "pnpm --fail-if-no-match --filter @miragon/pulse-widget-shell golden:update"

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

  it("lists every name of `/widgets` and `/server` the kit's types name, and finds each", () => {
    // A name the page half's types name is one a page imports to type its own code: the list in
    // scripts/kit-surface.mjs names it, or it could leave unmarked.
    expect(read.unlisted, "list them in KIT_SURFACE (scripts/kit-surface.mjs)").toEqual([])
    expect(read.missing, "the entry exports no such name").toEqual([])
  })

  it("exports every type of its own a signature of an entry names, but the ones decided out", () => {
    // Every entry, `/server` and the chat half of `/widgets` too: a type a module's code reads in
    // a signature it can import (`showToolBinding`'s `WidgetCspMeta`), or UNEXPORTED_TYPES says
    // why it needs not.
    expect(read.unexported).toEqual([])
  })

  it("reads a page's reads and mount, the artifact's mount and the test aids", () => {
    const { entries } = read.surface
    expect(Object.keys(entries)).toEqual([
      "@miragon/pulse-widget-shell/claude-artifact",
      "@miragon/pulse-widget-shell/server",
      "@miragon/pulse-widget-shell/testing",
      "@miragon/pulse-widget-shell/widgets",
    ])
    const widgets = entries["@miragon/pulse-widget-shell/widgets"] ?? {}
    expect(Object.keys(widgets)).toEqual(
      expect.arrayContaining(["mountApp", "useSectionRead", "mountView", "useViewData"]),
    )
    // Of the chat half the kit holds what a view of your own server builds on (slice 18 of #768,
    // docs/kit/views.md); the bundle root that reads the boot's prelude stays Pulse's.
    expect(widgets).not.toHaveProperty("mountViews")
    expect(entries["@miragon/pulse-widget-shell/claude-artifact"]?.mountClaudeArtifact).toEqual({
      declared:
        "function mountClaudeArtifact(App: ComponentType, options: MountClaudeArtifactOptions): () => void",
    })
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
