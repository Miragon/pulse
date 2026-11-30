import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { unpinnedRefs } from "./artifact-refs.js"

/**
 * The build-free path of the pulse-artifact skill (K8 of #768, owner decision 2026-11-30): a page
 * that loads pulse-ui's browser bundle, its stylesheet and widget-shell's Claude artifact entry
 * from jsDelivr and ships no file of its own. Claude's artifact tool loads a library only at a
 * version published at least two weeks before, which no release is on the day it ships, so the
 * skill never names one: it tells Claude to pick the newest version both packages published at
 * least 14 days ago, one for both (claude-artifact.js imports the pulse-ui.js of its own version),
 * from the npm registry's `time` field, never `latest` and never a range, and writes it as
 * `<version>` (artifact-plugin.test.ts refuses any other ref, and lint:github, in every generic
 * extra-file of release-please, one in a block a release bumps). The release the rule picks only
 * moves forward in time, and the skill and the docs page send a reader to the template while it
 * is older than the release the four texts name, or where no date can be read: 0.35.0, the first
 * whose page reads do what the READMEs the skill links at the picked version say (#706, #714 and
 * #748: a refused connector's gate stays closed, a refusal no retry changes offers no Try again, a
 * read the page left drops its answer) and whose pulse-ui.js holds lucide-react's context (0.34.0
 * was the first with all three modules). The samples load only what that release's modules
 * export, whose names fixtures/build-free-since.json records as jsDelivr serves them, written by
 * scripts/record-build-free-since.mjs, which no gate runs since it reads a CDN: run it when that
 * release moves. K1 lets a name leave the kit after a release that marked it deprecated, so a
 * later release may lack a name the samples load: the imports of the skill and the docs page are
 * those of widget-shell's README, whose example its browser page suite renders over the current
 * bundle, as pulse-ui's renders pulse-ui's. A sample that needs a later name names that release
 * here and in its texts, and records it anew.
 */

const REPO_ROOT = path.join(import.meta.dirname, "..", "..", "..")
const read = (rel: string) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8")

/** A release's browser modules, each with its package and the names it exports. */
interface Release {
  readonly version: string
  readonly modules: Readonly<
    Record<string, { readonly package: string; readonly exports: readonly string[] }>
  >
}

/** The first release the samples run on, and what its browser modules export. */
const SINCE = JSON.parse(read("apps/mcp-server/test/fixtures/build-free-since.json")) as Release
const PLUGIN_DIR = "apps/mcp-server/skills/pulse-artifact"
const SKILL_FILE = `${PLUGIN_DIR}/SKILL.md`
const SKILL = read(SKILL_FILE)
const PLUGIN = JSON.parse(read(`${PLUGIN_DIR}/.claude-plugin/plugin.json`)) as {
  readonly version: string
}

/**
 * The texts that show a sample of the path, each saying from which release on it runs: the skill,
 * the docs page, and the README examples the skill and the page link as the whole page and as
 * what pulse-ui's modules hold.
 */
const DOCS_PAGE = "docs/mcp/claude-artifacts.md"
const WIDGET_SHELL_README = "packages/core/widget-shell/README.md"
const TEXTS = [SKILL_FILE, DOCS_PAGE, WIDGET_SHELL_README, "packages/core/ui/README.md"]

/** A browser module of a Pulse library on a CDN: its package and its file. */
const CDN_MODULE =
  /(?:jsdelivr\.net\/npm|unpkg\.com)\/(@miragon\/pulse-[\w-]+)@[^/\s"']*\/dist\/browser\/([\w.-]+)/
/** An import: a namespace, named bindings or none, then its specifier. */
const IMPORT = /\bimport\s*(?:\*\s*as\s+(\w+)\s*from\s*|\{([^}]*)\}\s*from\s*)?["']([^"']+)["']/g

/** The fenced code blocks of `text` that load a Pulse library from a CDN: its samples. */
const samplesOf = (text: string) =>
  [...text.matchAll(/```\w*\n([\s\S]*?)```/g)]
    .map((match) => match[1] ?? "")
    .filter((block) => CDN_MODULE.test(block))

/** The names a list of bindings names before each alias (`a, b as c`, `a, b: c = d`), no rest. */
const bindings = (list: string, alias: RegExp) =>
  list
    .split(",")
    .map((part) => part.split(alias)[0]?.trim() ?? "")
    .filter((name) => /^[\w$]+$/.test(name))

/**
 * The names `sample` imports by name, or reads off the namespace `ns`: `ns.Name` (not `x-ns.js`)
 * and `const { Name, Other: alias } = ns`.
 */
const namesOf = (sample: string, named: string | undefined, ns: string | undefined) => {
  if (ns === undefined) return bindings(named ?? "", /\s+as\s+/)
  const members = new RegExp(String.raw`(?<![\w$./-])${ns}\.(\w+)`, "g")
  const destructured = new RegExp(
    String.raw`\b(?:const|let|var)\s*\{([^}]*)\}\s*=\s*${ns}(?![\w$.])`,
    "g",
  )
  return [
    ...[...sample.matchAll(members)].map((match) => match[1] ?? ""),
    ...[...sample.matchAll(destructured)].flatMap((match) => bindings(match[1] ?? "", /[:=]/)),
  ]
}

/** What `sample` loads that `release` does not ship: a module, or a name of one. */
function unshipped(sample: string, release: Release): string[] {
  return [...sample.matchAll(IMPORT)].flatMap(([, ns, named, specifier]) => {
    const [, pkg, file = ""] = CDN_MODULE.exec(specifier ?? "") ?? []
    if (pkg === undefined) return []
    const module = release.modules[file]
    if (module?.package !== pkg) return [`${pkg} ${release.version} ships no ${file}`]
    return [...new Set(namesOf(sample, named, ns))]
      .filter((name) => !module.exports.includes(name))
      .map((name) => `${file} of ${release.version} exports no ${name}`)
  })
}

/** The import statements of `sample`, each on one line with its blanks collapsed. */
const importLines = (sample: string) =>
  [...sample.matchAll(IMPORT)].map(([statement]) => statement.replace(/\s+/g, " "))

/** The example of widget-shell's README its browser page suite renders: its section's first. */
const readmeExample = () => {
  const text = read(WIDGET_SHELL_README)
  return samplesOf(text.slice(text.indexOf("## Use in a page without a build")))[0] ?? ""
}

/** The blocks release-please bumps in `text` that load a Pulse library from a CDN. */
const bumpedSamples = (text: string) =>
  [...text.matchAll(/x-release-please-start-version[\s\S]*?x-release-please-end/g)]
    .map((match) => match[0])
    .filter((block) => CDN_MODULE.test(block))

/** `a` before `b` as x.y.z versions. */
const older = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number))
  const at = (x ?? []).findIndex((part, i) => part !== y?.[i])
  return at !== -1 && (x?.[at] ?? 0) < (y?.[at] ?? 0)
}

describe("the build-free path of the pulse-artifact skill", () => {
  it("tells Claude to pick the newest version both packages published at least 14 days ago by the registry's dates, never latest and never a range, and the template without them", () => {
    const words = SKILL.replace(/\s+/g, " ")
    for (const rule of [
      "`@miragon/pulse-ui` and `@miragon/pulse-widget-shell` both published at least 14 days ago",
      "one version for both",
      "registry's `time` field",
      "the `time` object of https://registry.npmjs.org/@miragon/pulse-ui and of https://registry.npmjs.org/@miragon/pulse-widget-shell",
      "never `latest` and never a range",
      "If the publish dates cannot be read, build from the template.",
      "Write it for `<version>` in all three imports",
    ]) {
      expect(words).toContain(rule)
    }
    // jsDelivr's package API lists versions and tags, no dates: it cannot date a version.
    expect(words).not.toContain("data.jsdelivr.com")
  })

  it.each(TEXTS)(
    "%s says from which release on its samples run, and they load only what it ships",
    (file) => {
      const text = read(file)
      expect(text.replace(/\s+/g, " ")).toContain(`from ${SINCE.version} on`)
      const samples = samplesOf(text)
      expect(samples.length).toBeGreaterThan(0)
      expect(samples.flatMap((sample) => unshipped(sample, SINCE))).toEqual([])
    },
  )

  it("shows in the skill and the docs page the imports of widget-shell's README, whose example its browser page suite renders over the current bundle", () => {
    const readme = importLines(readmeExample())
    expect(readme).toHaveLength(3)
    for (const file of [SKILL_FILE, DOCS_PAGE]) {
      expect(samplesOf(read(file)).map(importLines), file).toEqual([readme])
    }
  })

  it("links the READMEs of the code the page loads at the picked version's tag, and nothing else at it", () => {
    const github = "https://github.com/Miragon/pulse"
    const section = "#use-in-a-page-without-a-build"
    const readmes = [
      `${github}/tree/v<version>/packages/core/widget-shell${section},`,
      `${github}/tree/v<version>/packages/core/ui${section}.`,
      `${github}/blob/v<version>/packages/core/ui/README.md`,
    ]
    for (const link of readmes.slice(0, 2)) expect(SKILL).toContain(link)
    expect(unpinnedRefs(readmes.join("\n"), PLUGIN.version)).toEqual([])
    for (const link of [
      `${github}/tree/main/packages/core/widget-shell${section}`,
      `${github}/tree/latest/packages/core/ui`,
      `${github}/tree/v0.34.0/packages/core/widget-shell`,
      `${github}/tree/<version>/packages/core/ui`,
      `${github}/tree/v<version>/templates/claude-artifact`,
      `${github}/tree/v<version>/packages/core/widget-shell/src/index.ts`,
    ]) {
      expect(unpinnedRefs(link, PLUGIN.version), link).toHaveLength(1)
    }
  })

  it("names a release this one follows, whose three modules are recorded", () => {
    expect(older(SINCE.version, PLUGIN.version) || SINCE.version === PLUGIN.version).toBe(true)
    expect(Object.keys(SINCE.modules).sort()).toEqual([
      "claude-artifact.js",
      "pulse-ui-css.js",
      "pulse-ui.js",
    ])
  })

  it("keeps the sample out of the blocks release-please bumps, which follow the tag alone", () => {
    const config = JSON.parse(read("release-please-config.json")) as {
      readonly packages: Record<string, { readonly "extra-files"?: readonly unknown[] }>
    }
    expect(config.packages["."]?.["extra-files"]).toContainEqual({
      type: "generic",
      path: SKILL_FILE,
    })
    // The clone at the tag stays marked, so a release bumps it.
    expect(SKILL).toMatch(
      new RegExp(
        String.raw`start-version -->[^<]*/tree/v${PLUGIN.version}/[^<]*<!-- x-release-please-end`,
      ),
    )
    expect(bumpedSamples(SKILL)).toEqual([])
  })

  it("refuses a module, a name or a namespace's name the release does not ship, so the checks above can fail", () => {
    const jsdelivr = "https://cdn.jsdelivr.net/npm/@miragon"
    const sample = [
      `import * as ui from "${jsdelivr}/pulse-ui@<version>/dist/browser/pulse-ui.js"`,
      `import "${jsdelivr}/pulse-ui@<version>/dist/browser/pulse-ui-css.js"`,
      `import { mountClaudeArtifact, useToolRead as read } from "${jsdelivr}/pulse-widget-shell@<version>/dist/browser/claude-artifact.js"`,
      `import { Chart } from "${jsdelivr}/pulse-ui@<version>/dist/browser/pulse-charts.js"`,
      `import { PageGate } from "${jsdelivr}/pulse-ui@<version>/dist/browser/claude-artifact.js"`,
      "const h = ui.createElement",
      "h(ui.LucideProvider, { strokeWidth: 2.5 }, h(ui.AreaChart, { rows }), h(ui.KpiGrid, { cells }))",
      // Names taken off the namespace by destructuring are read off it too.
      "const { createElement: h2, DonutChart, ...rest } = ui",
    ].join("\n")
    const v = SINCE.version
    expect(unshipped(sample, SINCE)).toEqual([
      `pulse-ui.js of ${v} exports no AreaChart`,
      `pulse-ui.js of ${v} exports no DonutChart`,
      `claude-artifact.js of ${v} exports no useToolRead`,
      `@miragon/pulse-ui ${v} ships no pulse-charts.js`,
      `@miragon/pulse-ui ${v} ships no claude-artifact.js`,
    ])
    const page = `Text\n\n\`\`\`js\n${sample}\n\`\`\`\n\n\`\`\`sh\npnpm dev\n\`\`\``
    expect(samplesOf(page)).toEqual([`${sample}\n`])
    // The skill's imports follow the README's: one it drops, or one the README drops, differs.
    const dropped = SKILL.replace(/^ {2}usePageReads,\n/m, "")
    expect(samplesOf(dropped).map(importLines)).not.toEqual([importLines(readmeExample())])
    // A release bumps a marked block: one that loads a library would name the release's own version.
    const marked = (text: string) =>
      `<!-- x-release-please-start-version -->\n${text}\n<!-- x-release-please-end -->`
    expect(bumpedSamples(`${marked(page)}\n${marked("git clone --branch v0.35.0")}`)).toHaveLength(
      1,
    )
    expect([
      older("0.34.0", "0.35.0"),
      older("0.35.0", "0.34.0"),
      older("0.9.0", "0.10.0"),
    ]).toEqual([true, false, true])
    expect(older("0.34.0", "0.34.0")).toBe(false)
  })
})
