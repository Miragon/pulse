// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import {
  EVERY_NAME,
  isKitSurfaceGolden,
  KIT_SURFACE,
  KIT_SURFACE_GOLDEN,
  releaseTagOf,
  surfaceDepartures,
} from "./kit-surface.mjs"
import { REPO_ROOT } from "./source-scan.mjs"
import { isNpmPublished, readWorkspace } from "./workspace-packages.mjs"

/**
 * The kit surface's list and its departure rule (K1 of #768): a name leaves a golden only when the
 * latest release's golden marks it deprecated or never held it. The planted goldens below prove
 * the rule; scripts/check-ratchets.kit-surface.test.mjs proves that lint:ratchets runs it.
 */

const REL = "packages/core/ui/test/__golden__/kit-surface.json"

/**
 * A golden's text with these names per entry; `deprecated` marks the names it lists.
 * @param {Record<string, string[]>} entries
 * @param {string[]} [deprecated]
 * @param {Record<string, string>} [types]
 */
function golden(entries, deprecated = [], types = {}) {
  const record = (/** @type {string} */ name) => ({
    declared: types[name] ?? `const ${name}: number`,
    ...(deprecated.includes(name) ? { deprecated: `Use \`${name}2\`.` } : {}),
  })
  const byEntry = Object.entries(entries).map(([specifier, names]) => [
    specifier,
    Object.fromEntries(names.map((name) => [name, record(name)])),
  ])
  return `${JSON.stringify({ $comment: "", entries: Object.fromEntries(byEntry), reached: {} }, null, 2)}\n`
}

/** A release that holds `text` at v0.9.0. @param {string | null} text */
const releaseWith = (text) => () => ({ tag: "v0.9.0", found: true, text })
const noRelease = () => {
  throw new Error("read the release though no name left")
}

describe("a name leaves the kit surface only after a release that marked it", () => {
  const base = golden({ "@miragon/pulse-ui": ["Panel", "OldPanel", "Fresh"] })
  const released = releaseWith(golden({ "@miragon/pulse-ui": ["Panel", "OldPanel"] }, ["OldPanel"]))

  it("fails a removed name the latest release held unmarked, and says what to do", () => {
    const next = golden({ "@miragon/pulse-ui": ["OldPanel", "Fresh"] })
    const violations = surfaceDepartures(REL, base, next, released)
    assert.equal(violations.length, 1, violations.join("\n"))
    assert.match(
      violations[0] ?? "",
      /"Panel" left @miragon\/pulse-ui, and the latest release v0\.9\.0 did not mark it @deprecated/,
    )
    assert.match(violations[0] ?? "", /export it again from its old place under its old name/)
    assert.match(violations[0] ?? "", /mark it `@deprecated`/)
    assert.match(violations[0] ?? "", /remove it after the next release/)
    assert.match(violations[0] ?? "", /`!` and a BREAKING CHANGE footer/)
  })

  it("passes a removed name the latest release marked deprecated", () => {
    const next = golden({ "@miragon/pulse-ui": ["Panel", "Fresh"] })
    assert.deepEqual(surfaceDepartures(REL, base, next, released), [])
  })

  it("passes a removed name the latest release never held (added since)", () => {
    const next = golden({ "@miragon/pulse-ui": ["Panel", "OldPanel"] })
    assert.deepEqual(surfaceDepartures(REL, base, next, released), [])
  })

  it("passes a new name and a changed type without reading the release", () => {
    const next = golden({ "@miragon/pulse-ui": ["Panel", "OldPanel", "Fresh", "Newer"] }, [], {
      Panel: 'function Panel(__0: PanelProps): import("react").JSX.Element',
    })
    assert.deepEqual(surfaceDepartures(REL, base, next, noRelease), [])
  })

  it("names each name of an entry that leaves whole, and a name that moves to another entry", () => {
    const twoEntries = golden({
      "@miragon/pulse-ui": ["Panel"],
      "@miragon/pulse-ui/format": ["Count"],
    })
    const release = releaseWith(twoEntries)
    const moved = golden({ "@miragon/pulse-ui": ["Panel", "Count"] })
    const violations = surfaceDepartures(REL, twoEntries, moved, release)
    assert.equal(violations.length, 1)
    assert.match(violations[0] ?? "", /"Count" left @miragon\/pulse-ui\/format/)
  })

  it("lets no unmarked name leave while the latest release holds no golden, or no readable one", () => {
    const next = golden({ "@miragon/pulse-ui": ["Panel", "Fresh"] })
    const [none] = surfaceDepartures(REL, base, next, releaseWith(null))
    assert.match(
      none ?? "",
      /the latest release v0\.9\.0 holds no kit surface golden here, so no release marked it/,
    )
    const [broken] = surfaceDepartures(REL, base, next, releaseWith("{ nope"))
    assert.match(broken ?? "", /holds a golden here that does not parse/)
  })

  it("asks for the tags when this clone lacks the release's, and fails without a release", () => {
    const next = golden({ "@miragon/pulse-ui": ["Panel", "Fresh"] })
    const lacking = () => ({ tag: "v0.9.0", found: false, text: null })
    const [missing] = surfaceDepartures(REL, base, next, lacking)
    assert.match(missing ?? "", /this clone holds no tag v0\.9\.0 .*git fetch origin --tags/)
    const unnamed = () => ({ tag: undefined, found: false, text: null })
    const [nameless] = surfaceDepartures(REL, base, next, unnamed)
    assert.match(nameless ?? "", /\.release-please-manifest\.json names no release/)
  })

  it("never lets a golden go, frees a new one and fails a broken one", () => {
    const [removed] = surfaceDepartures(REL, base, null, noRelease)
    assert.match(removed ?? "", /was removed: a kit surface golden is never removed/)
    assert.deepEqual(surfaceDepartures(REL, null, base, noRelease), [])
    const [broken] = surfaceDepartures(REL, base, '{"entries": 1}', noRelease)
    assert.match(broken ?? "", /is not a kit surface golden/)
  })
})

describe("the latest release's tag", () => {
  it("is v<version> of release-please's manifest", () => {
    assert.equal(releaseTagOf('{ ".": "0.35.0" }'), "v0.35.0")
    assert.equal(releaseTagOf(null), undefined)
    assert.equal(releaseTagOf("{ nope"), undefined)
    assert.equal(releaseTagOf('{ "packages/x": "1.0.0" }'), undefined)
  })

  it("is the tag release-please writes for the repository's one package", () => {
    const read = (/** @type {string} */ rel) =>
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"))
    const config = read("release-please-config.json")
    assert.equal(config["include-v-in-tag"], true)
    assert.deepEqual(Object.keys(config.packages), ["."])
    assert.equal(config.packages["."]["include-component-in-tag"], false)
    const manifest = fs.readFileSync(path.join(REPO_ROOT, ".release-please-manifest.json"), "utf8")
    assert.match(releaseTagOf(manifest) ?? "", /^v\d+\.\d+\.\d+$/)
  })
})

describe("the kit surface's list", () => {
  const published = new Map(
    readWorkspace(REPO_ROOT)
      .filter(({ manifest }) => isNpmPublished(manifest))
      .map(({ dir, manifest }) => [manifest.name, { dir, manifest }]),
  )

  it("names entries of published packages, each package with its golden", () => {
    for (const [name, entries] of Object.entries(KIT_SURFACE)) {
      const found = published.get(name)
      assert.ok(found, `${name} is no published workspace package`)
      for (const entry of Object.keys(entries))
        assert.ok(found.manifest.exports?.[entry]?.types, `${name} exports no types at ${entry}`)
      const rel = `${found.dir}/${KIT_SURFACE_GOLDEN}`
      assert.ok(fs.existsSync(path.join(REPO_ROOT, rel)), `${rel} is missing`)
      assert.ok(isKitSurfaceGolden(rel), `${rel} is out of the gate's sight`)
    }
  })

  it("holds pulse-ui's components and formatters whole and keeps the engine's entries out (K2)", () => {
    assert.deepEqual(KIT_SURFACE["@miragon/pulse-ui"], { ".": EVERY_NAME, "./format": EVERY_NAME })
    for (const name of ["@miragon/pulse-blocks", "@miragon/pulse-screens"])
      assert.equal(Object.hasOwn(KIT_SURFACE, name), false, name)
  })

  it("sees a golden at any package's test folder, and no other file", () => {
    for (const rel of [
      "packages/core/ui/test/__golden__/kit-surface.json",
      "packages/core/blocks/test/__golden__/kit-surface.json",
      "packages/connectors/engine/engine-connector/test/__golden__/kit-surface.json",
      "apps/web/test/__golden__/kit-surface.json",
    ])
      assert.equal(isKitSurfaceGolden(rel), true, rel)
    for (const rel of [
      "packages/core/ui/test/__golden__/bundle-budget.json",
      "packages/core/ui/src/__golden__/kit-surface.json",
      "scripts/kit-surface.json",
    ])
      assert.equal(isKitSurfaceGolden(rel), false, rel)
  })
})
