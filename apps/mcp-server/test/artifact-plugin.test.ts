import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { PICKED, unpinnedRefs } from "./artifact-refs.js"
import { variantsOf } from "./artifact-variants.js"
import { isModelVisible, toolNamesIn, type WireTool } from "./golden.js"

/**
 * The Claude Code plugin pulse-artifact: a skill for Claude artifacts on Pulse (live pages in
 * claude.ai that read an engine through the Pulse MCP server). Its root is the skill directory
 * skills/pulse-artifact, as the CLI's pulse-cli is, so it holds no package.json (Claude Code
 * would install its dependencies into the plugin); .claude-plugin/plugin.json carries this app's
 * version and release-please bumps it with the app. The repository's marketplace
 * (.claude-plugin/marketplace.json) installs it from the tag of that release, which release-please
 * bumps too, so the skill a person installs is always the one of the tagged release whose template
 * it clones, never one on main that names what the release lacks. The skill starts a copy of the
 * template templates/claude-artifact, which an installed plugin does not hold, so it names its
 * GitHub URL at that tag too, and reaches this repository's content by no other ref; it hands over
 * to the copy's agent file (templates/claude-artifact/CLAUDE.md), which carries the rules in the
 * version the copy pins; both name only tools a page may call: model tools of the read-only floor,
 * which hold a Pulse variant's tools, while a variant of a server of your own calls none of Pulse's
 * (artifact-variants.ts reads whose server each variant reads).
 * A page without a build loads the Pulse libraries from a CDN at the version Claude picks, written
 * `<version>`, never this release's, and the skill links the READMEs of that code at its tag,
 * `v<version>` (artifact-refs.ts reads the refs, artifact-build-free.test.ts holds the rule that
 * picks the version).
 */

const REPO_ROOT = path.join(import.meta.dirname, "..", "..", "..")
const PLUGIN_DIR = "apps/mcp-server/skills/pulse-artifact"
const TEMPLATE = "templates/claude-artifact"
/** The repository the marketplace installs the plugin from, as a git URL. */
const REPOSITORY_GIT = "https://github.com/Miragon/pulse.git"
/** The copy's agent file the skill hands over to: the rules and the tools a page calls. */
const TEMPLATE_AGENT_FILE = `${TEMPLATE}/CLAUDE.md`

const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8")
const exists = (rel: string) => fs.existsSync(path.join(REPO_ROOT, rel))

interface PluginManifest {
  readonly name: string
  readonly version: string
  readonly description: string
  readonly author: { readonly name: string; readonly url: string }
  readonly homepage: string
  readonly repository: string
  readonly license: string
  readonly keywords: readonly string[]
}

interface ExtraFile {
  readonly type: string
  readonly path: string
  readonly jsonpath?: string
}

const PLUGIN_TEXT = read(`${PLUGIN_DIR}/.claude-plugin/plugin.json`)
const PLUGIN = JSON.parse(PLUGIN_TEXT) as PluginManifest
const APP = JSON.parse(read("apps/mcp-server/package.json")) as {
  readonly version: string
  readonly license: string
}
const SKILL = read(`${PLUGIN_DIR}/SKILL.md`)
/** The tag of the release this plugin is: the one the marketplace installs it from. */
const TAG = `v${PLUGIN.version}`
const TEMPLATE_URL = `https://github.com/Miragon/pulse/tree/${TAG}/${TEMPLATE}`

/** Every Markdown file of the plugin a session reads: the skill and its references, if any. */
const REFERENCES = path.join(REPO_ROOT, PLUGIN_DIR, "references")
const SKILL_FILES = [
  `${PLUGIN_DIR}/SKILL.md`,
  ...(fs.existsSync(REFERENCES) ? fs.readdirSync(REFERENCES) : [])
    .filter((name) => name.endsWith(".md"))
    .map((name) => `${PLUGIN_DIR}/references/${name}`),
]
/** The skill and every file under its references/, whatever its kind and however deep. */
const SHIPPED_FILES = [
  `${PLUGIN_DIR}/SKILL.md`,
  ...(fs.existsSync(REFERENCES) ? fs.readdirSync(REFERENCES, { recursive: true }) : [])
    .map((name) => `${PLUGIN_DIR}/references/${String(name)}`)
    .filter((file) => fs.statSync(path.join(REPO_ROOT, file)).isFile()),
]

const READ_ONLY_FLOOR = JSON.parse(
  read("apps/mcp-server/test/__golden__/tools-read-only.json"),
) as WireTool[]

/** The template's file that declares `VARIANT_TOOLS`, beside the other values a copy sets. */
const PAGE_CONFIG = `${TEMPLATE}/src/page.config.ts`

/**
 * The tools of the template's variants whose server is `server` (`VARIANT_SERVER`): Pulse's,
 * which a page calls on the viewer's Pulse connector and the skill and agent file name, or your
 * own server's (the `connector` variant), which no floor of Pulse's holds.
 */
function pageTools(server: "pulse" | "own"): string[] {
  const variants = [...variantsOf(read(PAGE_CONFIG)).values()]
  return [...new Set(variants.filter((each) => each.server === server).flatMap((v) => v.tools))]
}

describe(`${PLUGIN_DIR}/.claude-plugin/plugin.json`, () => {
  it("has the version of the MCP server app", () => {
    expect(PLUGIN.version).toBe(APP.version)
  })

  it("is bumped by release-please together with the app", () => {
    const config = JSON.parse(read("release-please-config.json")) as {
      readonly packages: Record<string, { readonly "extra-files"?: readonly ExtraFile[] }>
    }
    expect(config.packages["."]?.["extra-files"]).toContainEqual({
      type: "json",
      path: `${PLUGIN_DIR}/.claude-plugin/plugin.json`,
      jsonpath: "$.version",
    })
  })

  it("is formatted the way release-please writes it (JSON.stringify, two spaces)", () => {
    expect(PLUGIN_TEXT).toBe(`${JSON.stringify(PLUGIN, null, 2)}\n`)
  })

  it("names the plugin pulse-artifact, its docs page and the repository", () => {
    expect(PLUGIN.name).toBe("pulse-artifact")
    expect(PLUGIN.author.name).toBe("Miragon GmbH")
    expect(PLUGIN.homepage).toBe("https://miragon.github.io/pulse/mcp/claude-artifacts")
    expect(PLUGIN.repository).toBe("https://github.com/Miragon/pulse")
    expect(PLUGIN.license).toBe(APP.license)
    for (const text of ["Claude artifacts", "Camunda 7", "Operaton", "CIB seven", "MCP server"]) {
      expect(PLUGIN.description).toContain(text)
    }
  })
})

describe(`the plugin root ${PLUGIN_DIR}`, () => {
  it("holds the skill and no package.json, so Claude Code installs no dependencies into it", () => {
    expect(exists(`${PLUGIN_DIR}/SKILL.md`)).toBe(true)
    expect(exists(`${PLUGIN_DIR}/package.json`)).toBe(false)
    // a skills/ folder beside a root SKILL.md would hide the root skill
    expect(exists(`${PLUGIN_DIR}/skills`)).toBe(false)
  })
})

describe("the marketplace's entry of pulse-artifact", () => {
  const marketplace = JSON.parse(read(".claude-plugin/marketplace.json")) as {
    readonly plugins: readonly { readonly name: string; readonly [key: string]: unknown }[]
  }
  const entry = marketplace.plugins.find((plugin) => plugin.name === PLUGIN.name)

  it("installs this directory from the tag of the release this plugin is", () => {
    expect(entry?.source).toEqual({
      source: "git-subdir",
      url: REPOSITORY_GIT,
      path: PLUGIN_DIR,
      ref: TAG,
    })
    expect(exists(PLUGIN_DIR)).toBe(true)
  })

  it("has its tag bumped by release-please with the release, the v kept", () => {
    // release-please's json updater replaces the version inside the value, so `v0.34.0` becomes
    // `v0.35.0`, and the merge of the Release PR names the tag its release creates.
    const config = JSON.parse(read("release-please-config.json")) as {
      readonly packages: Record<string, { readonly "extra-files"?: readonly ExtraFile[] }>
    }
    expect(config.packages["."]?.["extra-files"]).toContainEqual({
      type: "json",
      path: ".claude-plugin/marketplace.json",
      jsonpath: `$.plugins[?(@.name==='${PLUGIN.name}')].source.ref`,
    })
  })

  it("carries the plugin's description, which a listing shows before the plugin is fetched", () => {
    expect(entry?.description).toBe(PLUGIN.description)
  })

  it("names the release the skill clones and links, reaches this repository by no other ref, and a Pulse library on a CDN only at the version Claude picks", () => {
    expect(SKILL).toContain(`--branch ${TAG} https://github.com/Miragon/pulse`)
    expect(SKILL).toContain(`/tree/${TAG}/`)
    const refused = SHIPPED_FILES.flatMap((file) =>
      unpinnedRefs(read(file), PLUGIN.version).map((ref) => `${file}: ${ref}`),
    )
    expect(refused).toEqual([])
    expect(SKILL).toContain(`@miragon/pulse-widget-shell@${PICKED}/dist/browser/claude-artifact.js`)
  })

  it("refuses a link or a clone at another ref, and none at the tag, so the check above can fail", () => {
    const planted =
      "https://github.com/Miragon/pulse/tree/main/packages/core/ui#use-in-a-page-without-a-build, " +
      "and `git clone https://github.com/Miragon/pulse` (main)"
    expect(unpinnedRefs(planted, "0.34.0")).toEqual([
      "github.com/Miragon/pulse/tree/main",
      "git clone https://github.com/Miragon/pulse` (main)",
    ])
    const others = [
      "https://github.com/miragon/pulse/blob/v0.33.0/README.md",
      "https://raw.githubusercontent.com/Miragon/pulse/refs/heads/main/x.md",
      "https://cdn.jsdelivr.net/gh/Miragon/pulse/templates/x.js",
      "https://cdn.jsdelivr.net/gh/Miragon/pulse@main/x.js",
      "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@latest/dist/browser/pulse-ui.js",
      "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui/dist/browser/pulse-ui.js",
      // A range, and a number: this release's, which the artifact tool refuses for two weeks.
      "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@^0.34.0/dist/browser/pulse-ui.js",
      "https://cdn.jsdelivr.net/npm/@miragon/pulse-widget-shell@0.34/dist/browser/x.js",
      "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@0.34.0/dist/browser/pulse-ui.js",
      "https://unpkg.com/@miragon/pulse-widget-shell@0.33.0/dist/browser/claude-artifact.js",
      "git clone --depth 1 --branch v0.33.0 https://github.com/Miragon/pulse.git",
    ]
    for (const line of others) expect(unpinnedRefs(line, "0.34.0"), line).toHaveLength(1)
    const atTheTag = [
      "https://github.com/Miragon/pulse/tree/v0.34.0/templates/claude-artifact",
      "https://raw.githubusercontent.com/Miragon/pulse/refs/tags/v0.34.0/x.md",
      "https://cdn.jsdelivr.net/gh/Miragon/pulse@v0.34.0/x.js",
      "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui.js",
      "https://unpkg.com/@miragon/pulse-widget-shell@<version>/dist/browser/claude-artifact.js",
      "git clone --depth 1 --branch v0.34.0 https://github.com/Miragon/pulse",
      "git clone https://github.com/Miragon/pulse-starter and https://github.com/Miragon/pulse-starter/tree/main",
    ].join("\n")
    expect(unpinnedRefs(atTheTag, "0.34.0")).toEqual([])
  })
})

describe(`${PLUGIN_DIR}/SKILL.md`, () => {
  const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(SKILL)?.[1]?.split("\n") ?? []

  it("has exactly a name and a one-line description that YAML reads as a plain scalar", () => {
    expect(frontmatter).toHaveLength(2)
    expect(frontmatter[0]).toBe("name: pulse-artifact")
    const description = frontmatter[1] ?? ""
    expect(description.startsWith("description: ")).toBe(true)
    const text = description.slice("description: ".length)
    // a quote, an indicator or a ": " inside would make YAML read another value, or fail
    expect(text).not.toMatch(/^["'`[{>|*&!%@#-]/)
    expect(text).not.toContain(": ")
    expect(text).not.toContain(" #")
    for (const words of ["Claude artifact", "Pulse MCP server", "dashboard"]) {
      expect(text).toContain(words)
    }
  })

  it("links the template by its repository path and by its URL", () => {
    expect(SKILL).toContain(`\`${TEMPLATE}\``)
    expect(SKILL).toContain(TEMPLATE_URL)
    expect(exists(TEMPLATE)).toBe(true)
  })

  it("hands over to the copy's agent file, which the template holds", () => {
    expect(SKILL).toContain("`CLAUDE.md`")
    expect(exists(TEMPLATE_AGENT_FILE)).toBe(true)
  })

  it("names each value a copy sets as the template's page.config.ts exports it, none by an earlier name", () => {
    // `PROCESS_KEY` became `PAGE_KEY` (#768): a skill that names a value the template no longer
    // exports sends Claude to set one nothing reads. The scripts' variables (`MCP_*`) are no value.
    const exported = new Set(
      [...read(PAGE_CONFIG).matchAll(/^export (?:const|type) (\w+)/gm)].map((match) => match[1]),
    )
    const named = SKILL_FILES.flatMap((file) =>
      [...read(file).matchAll(/`([A-Z][A-Z0-9_]*)`/g)]
        .map((match) => match[1] ?? "")
        .filter((name) => !name.startsWith("MCP_"))
        .map((name) => ({ file, name })),
    )
    expect(named.map(({ name }) => name)).toContain("PAGE_KEY")
    expect(named.filter(({ name }) => !exported.has(name))).toEqual([])
  })

  it("names every reference it ships, and ships every reference it names", () => {
    const named = [...SKILL.matchAll(/`(references\/[\w.-]+\.md)`/g)].map((match) => match[1])
    const shipped = SKILL_FILES.filter((file) => file.includes("/references/")).map((file) =>
      file.slice(PLUGIN_DIR.length + 1),
    )
    expect([...new Set(named)].sort()).toEqual([...shipped].sort())
  })
})

describe("the tools the skill names", () => {
  const floor = new Map(READ_ONLY_FLOOR.map((tool) => [tool.name, tool]))

  // The copy's agent file carries the data rules and the tool table the skill hands over.
  const written = [...SKILL_FILES, TEMPLATE_AGENT_FILE]

  it("are model tools of the read-only floor, which every toolset serves", () => {
    const named = written.flatMap((file) => toolNamesIn(read(file)).map((name) => ({ file, name })))
    expect(named.length).toBeGreaterThan(0)
    const refused = named.filter(({ name }) => {
      const tool = floor.get(name)
      return tool === undefined || !isModelVisible(tool)
    })
    expect(refused).toEqual([])
  })

  it("include every tool the template's page of a Pulse variant calls, and the page calls only such tools", () => {
    const tools = pageTools("pulse")
    expect(tools.length).toBeGreaterThan(0)
    const recipes = written.map(read).join("\n")
    expect(tools.filter((name) => !toolNamesIn(recipes).includes(name))).toEqual([])
    const outside = tools.filter((name) => {
      const tool = floor.get(name)
      return tool === undefined || !isModelVisible(tool)
    })
    expect(outside).toEqual([])
  })

  it("hold only Pulse's connector to the floor: a variant of your own server calls no Pulse tool", () => {
    // scripts/artifact-connector.mjs holds those tools to the stand-in's read-only listing.
    const own = pageTools("own")
    expect(own.length).toBeGreaterThan(0)
    expect(own.filter((name) => floor.has(name) || toolNamesIn(name).length > 0)).toEqual([])
  })

  it("are read from the page config by its braces, so a nested object cuts no variant short", () => {
    const nested = [
      'export const VARIANT_TOOLS = { camunda7: { tools: ["engine_a", "engine_b"], note: "x" },',
      '  connector: ["desk_c"] } as const',
      'export const VARIANT_SERVER = { camunda7: "pulse", "connector": "own" } as const',
    ].join("\n")
    expect(Object.fromEntries(variantsOf(nested))).toEqual({
      camunda7: { tools: ["engine_a", "engine_b"], server: "pulse" },
      connector: { tools: ["desk_c"], server: "own" },
    })
    // The reading before: up to the first closing brace, the nested object's.
    expect(/VARIANT_TOOLS = \{([^}]*)\}/.exec(nested)?.[1]).not.toContain("desk_c")
  })
})

describe(`${PLUGIN_DIR}/evals`, () => {
  const EVALS = path.join(REPO_ROOT, PLUGIN_DIR, "evals")
  const cases = fs
    .readdirSync(EVALS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== "results")
    .map((entry) => entry.name)

  it("asks when the skill loads and when it stays unloaded, each case with its graders", () => {
    const tags = cases.map((name) => {
      const prompt = fs.readFileSync(path.join(EVALS, name, "prompt.md"), "utf8")
      expect(prompt, name).toMatch(/^---\ndescription: .+\ntags: \[(?:no-)?trigger\]\n/)
      expect(fs.readdirSync(path.join(EVALS, name, "graders")).length, name).toBeGreaterThan(0)
      return /tags: \[(no-trigger|trigger)\]/.exec(prompt)?.[1]
    })
    expect(tags.filter((tag) => tag === "trigger").length).toBeGreaterThanOrEqual(3)
    expect(tags.filter((tag) => tag === "no-trigger").length).toBeGreaterThanOrEqual(2)
  })
})

/** The template's page as it ships, which `pnpm build` copies into dist/index.html. */
const PAGE = `${TEMPLATE}/src/page.html`
/** Every host a page's markup names, by `https://`, `http://` or `//`, a stylesheet's too. */
const hostsIn = (html: string) =>
  [...html.matchAll(/(?:https?:)?\/\/([^/"'\s)]+)/gi)].map((match) => match[1] ?? "")

describe(`the template's page as it ships, ${PAGE}`, () => {
  it("links no font host, nor any other: it renders in the viewer's system font", () => {
    // Geist from Google Fonts is a copy's opt-in (the template's README, "Geist"), since it sends
    // every viewer's IP address to Google, and the copy's own bundle test lets that link through:
    // the page the template ships links none (owner decision 2026-11-26, N10 of #693).
    expect(hostsIn(read(PAGE))).toEqual([])
  })

  it("reads a host by a scheme or none, in a link or a stylesheet, so the check above can fail", () => {
    const geist =
      '<link rel="preconnect" href="https://fonts.googleapis.com" />\n' +
      "<style>@import url(//fonts.gstatic.com/s/geist.woff2);</style>\n" +
      '<link rel="stylesheet" href="HTTP://fonts.googleapis.com/css2?family=Geist" />'
    expect(hostsIn(geist)).toEqual([
      "fonts.googleapis.com",
      "fonts.gstatic.com",
      "fonts.googleapis.com",
    ])
  })
})
