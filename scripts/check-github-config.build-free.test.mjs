// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { BUILD_FREE_VERSION, checkGenericExtraFiles } from "./check-github-config.mjs"

/**
 * checkGenericExtraFiles over the Pulse libraries a generic extra-file loads from a CDN: a page
 * without a build loads them at the newest release published at least 14 days ago, which Claude's
 * artifact tool takes and no release is on the day it ships, so the texts write `<version>` and the
 * rule that picks it (K8 of #768). The plants: a link on a marked line or in a marked block, which
 * release-please would set to the release's own version, and one at `latest`, a range, a number or
 * none; jsDelivr's npm path and unpkg's alike.
 */

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const read = (file) => readFileSync(path.join(ROOT, file), "utf8")

const RELEASE = "0.31.0"
const CLONE = `git clone --depth 1 --branch v${RELEASE} https://github.com/Miragon/pulse`
const JSDELIVR = "https://cdn.jsdelivr.net/npm"
const UNPKG = "https://unpkg.com"
const BLOCK = ["<!-- x-release-please-start-version -->", CLONE, "<!-- x-release-please-end -->"]

/**
 * The errors of `files`, each a generic extra-file of the config.
 * @param {Record<string, string>} files
 */
const check = (files) =>
  checkGenericExtraFiles(
    {
      packages: {
        ".": { "extra-files": Object.keys(files).map((p) => ({ type: "generic", path: p })) },
      },
    },
    (/** @type {string} */ file) => files[file],
    RELEASE,
  )

describe("checkGenericExtraFiles: the Pulse libraries a page without a build loads", () => {
  it("passes the repository's generic extra-files, the skill and the docs page among them", () => {
    const config = JSON.parse(read("release-please-config.json"))
    const generic = config.packages["."]["extra-files"]
      .filter((/** @type {{ type: string }} */ entry) => entry.type === "generic")
      .map((/** @type {{ path: string }} */ entry) => entry.path)
    assert.ok(generic.includes("apps/mcp-server/skills/pulse-artifact/SKILL.md"))
    assert.ok(generic.includes("docs/mcp/claude-artifacts.md"))
    const version = JSON.parse(read("package.json")).version
    assert.deepEqual(checkGenericExtraFiles(config, read, version), [])
  })

  it("passes a link at <version> outside the marked block, beside the clone in it", () => {
    const page = [
      ...BLOCK,
      "```js",
      `import * as ui from "${JSDELIVR}/@miragon/pulse-ui@${BUILD_FREE_VERSION}/dist/browser/pulse-ui.js"`,
      `import { PageGate } from "${UNPKG}/@miragon/pulse-widget-shell@<version>/dist/browser/claude-artifact.js"`,
      "```",
      "Other libraries are no one's business here: https://cdn.jsdelivr.net/npm/react@19.3.1/x.js",
    ].join("\n")
    assert.deepEqual(check({ "SKILL.md": page }), [])
  })

  it("fails a link on a marked line or in a marked block, at any version, on either CDN", () => {
    const page = [
      "<!-- x-release-please-start-version -->",
      CLONE,
      `import "${JSDELIVR}/@miragon/pulse-ui@${RELEASE}/dist/browser/pulse-ui-css.js"`,
      `import "${JSDELIVR}/@miragon/pulse-ui@<version>/dist/browser/pulse-ui-css.js"`,
      `import "${UNPKG}/@miragon/pulse-ui@${RELEASE}/dist/browser/pulse-ui-css.js"`,
      `import "${UNPKG}/@miragon/pulse-widget-shell@<version>/dist/browser/claude-artifact.js"`,
      "<!-- x-release-please-end -->",
      `${JSDELIVR}/@miragon/pulse-ui@${RELEASE}/x.js // x-release-please-version`,
      `${UNPKG}/@miragon/pulse-ui@${RELEASE}/x.js // x-release-please-version`,
    ].join("\n")
    const errors = check({ "SKILL.md": page })
    assert.deepEqual(
      errors.map((error) => error.split(" from a CDN")[0]),
      [
        "SKILL.md:3: the marked line loads @miragon/pulse-ui@0.31.0",
        "SKILL.md:4: the marked line loads @miragon/pulse-ui@<version>",
        "SKILL.md:5: the marked line loads @miragon/pulse-ui@0.31.0",
        "SKILL.md:6: the marked line loads @miragon/pulse-widget-shell@<version>",
        "SKILL.md:8: the marked line loads @miragon/pulse-ui@0.31.0",
        "SKILL.md:9: the marked line loads @miragon/pulse-ui@0.31.0",
      ],
    )
    assert.match(errors[0] ?? "", /release-please sets to the release's own version/)
    assert.match(errors[0] ?? "", /write @<version> outside the block/)
  })

  it("fails a link at latest, a range, a number or none, outside the block, on either CDN", () => {
    const refs = ["@latest", "@^0.30.0", "@~0.30.0", "@0.30", "@0.x", "@0.30.0", ""]
    const page = [
      ...BLOCK,
      ...refs.map((ref) => `${JSDELIVR}/@miragon/pulse-ui${ref}/dist/browser/pulse-ui.js`),
      ...refs.map((ref) => `${UNPKG}/@miragon/pulse-widget-shell${ref}/dist/browser/x.js`),
    ].join("\n")
    const errors = check({ "SKILL.md": page })
    assert.deepEqual(
      errors.map((error) => /^SKILL\.md:\d+: loads (\S+) from a CDN/.exec(error)?.[1]),
      [
        ...refs.map((ref) => `@miragon/pulse-ui${ref}`),
        ...refs.map((ref) => `@miragon/pulse-widget-shell${ref}`),
      ],
    )
    assert.match(errors[0] ?? "", /newest release published at least 14 days ago/)
  })
})
