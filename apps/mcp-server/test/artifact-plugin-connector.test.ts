import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { variantsOf } from "./artifact-variants.js"

/**
 * The pulse-artifact skill over a server of your own (#768, slice 9). The template's variant that
 * reads a server that is not Pulse (`"own"` in `VARIANT_SERVER` of
 * templates/claude-artifact/src/page.config.ts, the `connector` variant) is one the skill sets by
 * its name; its description, which alone decides whether Claude loads the skill, says it builds
 * such a page and leaves a chart of a file to others; the files it sends a copy to are the
 * template's; and its evals ask for the skill on a page over your own connector and not on a chart
 * of a CSV file. The evals call the model, so they run locally
 * (`claude plugin eval apps/mcp-server/skills/pulse-artifact --no-publish`); this test holds what
 * they rest on. artifact-plugin.test.ts holds the rest of the plugin.
 */

const REPO_ROOT = path.join(import.meta.dirname, "..", "..", "..")
const PLUGIN_DIR = "apps/mcp-server/skills/pulse-artifact"
const TEMPLATE = "templates/claude-artifact"

const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8")

const SKILL = read(`${PLUGIN_DIR}/SKILL.md`)
/** The skill's description, the one line of its frontmatter Claude picks a skill by. */
const DESCRIPTION = /^---\n(?:.*\n)*?description: (.*)\n/.exec(SKILL)?.[1] ?? ""

/** The variants of the template that read a server of your own, by their names. */
const OWN_VARIANTS = [...variantsOf(read(`${TEMPLATE}/src/page.config.ts`))]
  .filter(([, variant]) => variant.server === "own")
  .map(([name]) => name)

/**
 * The files of a copy that `text` cites in backticks from the template's root, as a copy names
 * them (`src/…`, `fixtures/…`, `test/…`), a folder with its slash; never a build's output.
 */
const copyPathsIn = (text: string) =>
  [...text.matchAll(/`((?:src|fixtures|test)\/[\w./-]+)`/g)].map((match) => match[1] ?? "")

/** Each eval case of the plugin: its folder's name, its tag and the prompt Claude gets. */
const EVALS = path.join(REPO_ROOT, PLUGIN_DIR, "evals")
const CASES = fs
  .readdirSync(EVALS, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && entry.name !== "results")
  .map((entry) => {
    const text = fs.readFileSync(path.join(EVALS, entry.name, "prompt.md"), "utf8")
    const [, tag = "", prompt = ""] = /^---\n[\s\S]*?tags: \[(\S+)\]\n[\s\S]*?---\n([\s\S]*)$/.exec(
      text,
    ) ?? [text]
    return { name: entry.name, tag, prompt }
  })

/** Words of a prompt over Pulse or an engine, which a prompt over your own server names none of. */
const PULSE_WORDS = /pulse|engine|camunda|operaton|cib seven|bpmn|process|incident/i

describe(`${PLUGIN_DIR}/SKILL.md over your own connector`, () => {
  it("sets each variant of your own server by the name the template's page config gives it", () => {
    expect(OWN_VARIANTS.length).toBeGreaterThan(0)
    for (const name of OWN_VARIANTS) expect(SKILL).toContain(`VARIANT = "${name}"`)
  })

  it("says in its description that it builds a page over your own MCP server, and not a chart of a file", () => {
    expect(DESCRIPTION).toContain("Pulse MCP server")
    expect(DESCRIPTION).toContain("your own MCP server")
    expect(DESCRIPTION).toContain("not for a chart of a CSV file")
  })

  it("sends a copy only to files the template holds, the variant's reads among them", () => {
    const cited = copyPathsIn(SKILL)
    expect(cited).toContain("src/data/connector-reads.ts")
    expect(cited.filter((file) => !fs.existsSync(path.join(REPO_ROOT, TEMPLATE, file)))).toEqual([])
  })

  it("reads the files a text cites from the template's root, so the check above can fail", () => {
    const planted =
      "Edit `src/connector-sections/`, `src/data/connector-read.ts` and `fixtures/first-line.json`, " +
      "then publish `dist/app.js` with `VARIANT_TOOLS` and `MCP_URL=… pnpm dev`."
    const cited = copyPathsIn(planted)
    expect(cited).toEqual([
      "src/connector-sections/",
      "src/data/connector-read.ts",
      "fixtures/first-line.json",
    ])
    expect(cited.filter((file) => !fs.existsSync(path.join(REPO_ROOT, TEMPLATE, file)))).toEqual([
      "src/data/connector-read.ts",
    ])
  })
})

describe(`${PLUGIN_DIR}/evals over your own connector`, () => {
  it("asks for the skill on a page over your own MCP server that names neither Pulse nor an engine", () => {
    const own = CASES.filter(
      ({ tag, prompt }) =>
        tag === "trigger" && /MCP server/.test(prompt) && !PULSE_WORDS.test(prompt),
    )
    expect(own.map(({ name }) => name)).not.toEqual([])
  })

  it("leaves the skill unloaded for a chart of a CSV file and for a page that reads nothing", () => {
    const tags = new Map(CASES.map(({ name, tag }) => [name, tag]))
    const csv = CASES.filter(({ tag, prompt }) => tag === "no-trigger" && /\bCSV\b/.test(prompt))
    expect(csv.map(({ name }) => name)).not.toEqual([])
    expect(tags.get("unrelated-artifact")).toBe("no-trigger")
  })

  it("reads each case's tag and prompt apart from its frontmatter", () => {
    const dashboard = CASES.find(({ name }) => name === "process-dashboard")
    expect(dashboard?.tag).toBe("trigger")
    expect(dashboard?.prompt).toMatch(/^\nBuild me a Claude artifact/)
    expect(dashboard?.prompt).not.toContain("tags:")
  })
})
