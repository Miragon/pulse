// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { FIXTURES, pageConfigOf, pageKeyFindings, TOOLS_FILE } from "./artifact-page.mjs"
import { OTHER_FIXTURES, recordingsOf } from "./artifact-tools.mjs"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * A Claude artifact's key (scripts/artifact-page.mjs): PAGE_KEY of the template's page.config.ts
 * names the page's recording, fixtures/<PAGE_KEY>.json of the page's variant, PROCESS_KEY, its
 * name before, is declared no more, and each recording, the loads of other processes a copy
 * records from included, is named by its page.
 */

const SOURCE = readFileSync(path.join(REPO_ROOT, TOOLS_FILE), "utf8")
/** One recording of `variant` in `dir`, named `name`, naming its page as `naming` says. */
const recording = (dir, name, variant, naming) => ({
  file: `${dir}/${name}.json`,
  variant,
  ...naming,
})

describe("artifact-page: the page's key", () => {
  it("reads PAGE_KEY's string literal and the retired names a config still declares", () => {
    const source = [
      'export const PAGE_KEY = "orders" as const',
      'export const PROCESS_KEY = "orders"',
      'export const VARIANT: Variant = "camunda7"',
    ].join("\n")
    const config = pageConfigOf(source)
    assert.equal(config.pageKey, "orders")
    assert.deepEqual(config.retired, ["PROCESS_KEY"])
    assert.equal(pageConfigOf("const key = 'x'\nexport const PAGE_KEY = key").pageKey, undefined)
  })

  it("names a retired name, a key that is no literal and a recording its key does not find", () => {
    const own = recording(FIXTURES, "orders", "camunda7", { page: "orders" })
    const config = { pageKey: "orders", variant: "camunda7", retired: [] }
    assert.deepEqual(pageKeyFindings(config, [own]), [])
    assert.deepEqual(pageKeyFindings({ ...config, retired: ["PROCESS_KEY"] }, [own]), [
      `${TOOLS_FILE} declares PROCESS_KEY, which the template no longer reads: rename it to ` +
        "PAGE_KEY",
    ])
    assert.deepEqual(pageKeyFindings({ ...config, pageKey: undefined }, [own]), [
      `${TOOLS_FILE}: PAGE_KEY is no string literal, so no key names the page's recording`,
    ])
    assert.deepEqual(pageKeyFindings({ ...config, pageKey: "deals" }, [own]), [
      `${FIXTURES}/deals.json, the recording PAGE_KEY names, is missing`,
    ])
    assert.deepEqual(pageKeyFindings({ ...config, variant: "camunda8" }, [own]), [
      `${FIXTURES}/orders.json, the recording PAGE_KEY names, records the camunda7 page, and ` +
        "VARIANT is camunda8",
    ])
  })

  it("names a recording not named by its page, and one that names none", () => {
    const config = { pageKey: "orders", variant: "camunda7", retired: [] }
    const recordings = [
      recording(FIXTURES, "orders", "camunda7", { page: "orders" }),
      recording(OTHER_FIXTURES, "assess", "camunda7", { page: "assess" }),
      recording(OTHER_FIXTURES, "dispatch", "camunda8", { page: "pulse-dispatch" }),
      recording(OTHER_FIXTURES, "nameless", "camunda7", {}),
    ]
    assert.deepEqual(pageKeyFindings(config, recordings), [
      `${OTHER_FIXTURES}/dispatch.json: records the page pulse-dispatch, and a recording is ` +
        "named by its page: pulse-dispatch.json",
      `${OTHER_FIXTURES}/nameless.json: names no page (page, or process in one made before the ` +
        "keys)",
    ])
  })

  it("holds in the repo: PAGE_KEY names a recording of the page's variant, each named by its page", () => {
    const config = pageConfigOf(SOURCE)
    assert.ok(config.pageKey, `${TOOLS_FILE} declares no PAGE_KEY string literal`)
    const recordings = recordingsOf(REPO_ROOT)
    assert.ok(recordings.some((each) => each.file.startsWith(`${OTHER_FIXTURES}/`)))
    assert.deepEqual(pageKeyFindings(config, recordings), [])
  })

  it("bites in the repo: a template that still declares PROCESS_KEY, as before #768's slice 7", () => {
    const before = SOURCE.replace(/\bPAGE_KEY = /, "PROCESS_KEY = ")
    assert.notEqual(before, SOURCE)
    assert.deepEqual(pageKeyFindings(pageConfigOf(before), recordingsOf(REPO_ROOT)), [
      `${TOOLS_FILE} declares PROCESS_KEY, which the template no longer reads: rename it to ` +
        "PAGE_KEY",
      `${TOOLS_FILE}: PAGE_KEY is no string literal, so no key names the page's recording`,
    ])
  })
})
