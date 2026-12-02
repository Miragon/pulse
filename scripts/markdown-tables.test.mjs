// @ts-check
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { cellCount, tableRowFindings } from "./markdown-tables.mjs"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * Every table of the tracked Markdown renders whole on GitHub and npm (scripts/markdown-tables.mjs):
 * each row has its header's cells, so no pipe inside a code span cuts a row and drops what follows
 * it, as `{ tone: "danger" | "warning", label }` did to pulse-ui's README.
 */

/** The Markdown files git tracks or would add, by their path from the repository's root. */
function markdownFiles() {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  )
  return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: REPO_ROOT,
    env,
    encoding: "utf8",
  })
    .split("\0")
    .filter((rel) => rel.endsWith(".md") && fs.existsSync(path.join(REPO_ROOT, rel)))
}

const TABLE = ["| Name | What it is |", "| ---- | ---------- |", "| `Toolbar` | a bar |"]

describe("the cells of a Markdown table", () => {
  it("count a pipe in a code span as GitHub does, an escaped one never", () => {
    assert.equal(cellCount("| a | b |"), 2)
    assert.equal(cellCount('| `PageAlarm` | `{ tone: "danger" | "warning" }` |'), 3)
    assert.equal(cellCount('| `PageAlarm` | `{ tone: "danger" \\| "warning" }` |'), 2)
    assert.equal(cellCount("a | b"), 2)
    assert.equal(cellCount("| a \\|"), 1)
  })

  it("find a row a pipe cuts, by its file and line, and a row short of its header", () => {
    const cut = [...TABLE, '| `PageAlarm` | `{ tone: "danger" | "warning" }`, then `AlarmLabel` |']
    const [finding, ...rest] = tableRowFindings(cut.join("\n"), "README.md")
    assert.deepEqual(rest, [])
    assert.match(finding ?? "", /^README\.md:4 has 3 cells where its table's header has 2: /)
    const short = tableRowFindings([...TABLE, "| `CopyableId` |"].join("\n"), "README.md")
    assert.match(short[0] ?? "", /^README\.md:4 has 1 cells where its table's header has 2/)
  })

  it("read no table in fenced code, and none in a line of pipes without a delimiter row", () => {
    const fenced = ["```ts", ...TABLE, "| a | b | c |", "```"].join("\n")
    assert.deepEqual(tableRowFindings(fenced, "a.md"), [])
    const tildes = ["~~~", "| a | b |", "| - | - |", "| a | b | c |", "~~~"].join("\n")
    assert.deepEqual(tableRowFindings(tildes, "a.md"), [])
    const prose = ["`a | b` reads as code", "| a | b | c |", "and so on"].join("\n")
    assert.deepEqual(tableRowFindings(prose, "a.md"), [])
  })

  it("end a table at its first line without a pipe, so the next table counts its own header", () => {
    const two = [...TABLE, "", "| One |", "| --- |", "| a |"].join("\n")
    assert.deepEqual(tableRowFindings(two, "a.md"), [])
  })

  it("hold every table of the tracked Markdown to its header's cells", () => {
    const files = markdownFiles()
    assert.ok(files.includes("packages/core/ui/README.md"))
    const findings = files.flatMap((rel) =>
      tableRowFindings(fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"), rel),
    )
    assert.deepEqual(findings, [])
  })
})
