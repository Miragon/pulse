// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { BUILD_FREE_MODULES, exportedNames, recordRelease } from "./record-build-free-since.mjs"

/**
 * The recorder of the first release a page without a build runs from: it names what a module
 * exports by the module's own statements, and fails on a name it cannot read rather than record
 * fewer, since the MCP server's build-free test holds the samples to the names it records.
 */

describe("exportedNames", () => {
  it("reads the closing export list of a bundle, its exported names and not the local ones", () => {
    const bundle = "var a=1;function b(){}export{a as Alpha,b as beta,a as default};\n/*! x */\n"
    assert.deepEqual(exportedNames(bundle, "x.js"), ["Alpha", "beta", "default"])
  })

  it("reads every other form a module exports a name of its own in", () => {
    const module = [
      "export const x = 1, y = 2",
      "export function f() {}",
      "export class C {}",
      'export * as ns from "./other.js"',
      "export default 1",
    ].join("\n")
    assert.deepEqual(exportedNames(module, "x.js"), ["C", "default", "f", "ns", "x", "y"])
  })

  it("names none for a module that only runs, as the stylesheet's does", () => {
    const css =
      'const s=document.createElement("style");s.textContent="a{}";document.head.append(s)'
    assert.deepEqual(exportedNames(css, "pulse-ui-css.js"), [])
  })

  it("fails where another module's names pass through, or a name it cannot read", () => {
    assert.throws(() => exportedNames('export * from "./other.js"', "x.js"), /record by hand/)
    assert.throws(() => exportedNames("export const { a } = b", "x.js"), /cannot name/)
  })
})

describe("recordRelease", () => {
  it("reads the three modules of one release from jsDelivr, and fails on one it does not ship", async () => {
    const asked = /** @type {string[]} */ ([])
    /** @param {string} url */
    const get = async (url) => {
      asked.push(url)
      const shipped = !url.endsWith("/claude-artifact.js")
      return { ok: shipped, status: shipped ? 200 : 404, text: async () => "export{a as A}" }
    }
    await assert.rejects(
      recordRelease("0.33.0", get),
      /pulse-widget-shell 0\.33\.0 ships no claude-artifact\.js/,
    )
    assert.deepEqual(
      asked.sort(),
      Object.entries(BUILD_FREE_MODULES)
        .map(([file, pkg]) => `https://cdn.jsdelivr.net/npm/${pkg}@0.33.0/dist/browser/${file}`)
        .sort(),
    )
    const ok = async () => ({ ok: true, status: 200, text: async () => "export{a as A}" })
    const release = await recordRelease("0.35.0", ok)
    assert.equal(release.version, "0.35.0")
    assert.deepEqual(Object.keys(release.modules), Object.keys(BUILD_FREE_MODULES))
    assert.deepEqual(release.modules["claude-artifact.js"], {
      package: "@miragon/pulse-widget-shell",
      exports: ["A"],
    })
  })
})
