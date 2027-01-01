import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { afterEach, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { TEST_FILE } from "./pack-contents.mjs"
import { AGENT_BUDGET, agentBudgetFinding, budgetFinding, contentWords } from "./docs-words.mjs"
import { REPO_ROOT } from "./source-scan.mjs"
import { fullSurface } from "./tool-surface.mjs"
import { publishedLibraries } from "./workspace-packages.mjs"

/**
 * Docs and skills say what the code does (#345). A skill an agent follows
 * writes the code it shows, so a stale name there lands in the next change.
 * This guard reads every backticked reference in the docs, the READMEs, the
 * agent files and the skills (isCheckedDoc below) and checks it against the
 * repo: tool names against the full surface (the admin golden), repo paths against the tree
 * (from the repo root, in a nested file too; a template's docs inside that template first, and
 * there also the paths from its own root a copy of it cites, `src/app.tsx`), the
 * template docs' paths into an installed
 * package against what that package ships and where pnpm links it, the identifiers of the skills,
 * of the nested agent files and of the Claude artifact template's agent file against the sources
 * and the typings of the official MCP SDK
 * (OFFICIAL_TYPINGS; a nested agent file's also against its package's own
 * tsconfig*.json), and each page of the docs site (every Markdown file under docs/,
 * built by VitePress to https://miragon.github.io/pulse/) against its word
 * budget (DOCS_BUDGETS below, keyed by the path under docs/).
 *
 * The product page https://miragon.ai/tools/pulse/ is built from
 * Miragon/miragon-ai-docs, which checks its own tool names against this repo
 * (scripts/check-miragon-ai-refs.mjs there).
 */

const TEMPLATE_ROOT = path.join(REPO_ROOT, "templates", "composed-server")

/** A directory's entries; one that is gone (never there, or removed mid-walk) has none. */
function entriesOf(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch (error) {
    if (error.code === "ENOENT") return []
    throw error
  }
}

/**
 * Every file under `dir` that `keep` accepts (the identifier corpus). It
 * skips node_modules BEFORE descending: a recursive readdir lists every
 * workspace symlink's target first, so a sibling package's coverage run that
 * removed its coverage/.tmp meanwhile failed the walk with ENOENT. A folder
 * removed mid-walk outside node_modules (a package's own coverage/.tmp) holds
 * no doc or source to read and is skipped the same way.
 */
const walk = (dir, keep) =>
  entriesOf(dir).flatMap((entry) => {
    if (entry.name === "node_modules") return []
    const file = path.join(dir, entry.name)
    if (entry.isDirectory()) return walk(file, keep)
    return keep(file) && fs.statSync(file, { throwIfNoEntry: false })?.isFile() ? [file] : []
  })

/** The docs pages: the Markdown in docs/, not the VitePress config, theme or build output. */
const isDocsPage = (rel) =>
  rel.startsWith("docs/") && rel.endsWith(".md") && !rel.split("/").includes(".vitepress")

/**
 * The house skills, the template's, and the skills of the MCP server's Claude Code plugins with
 * their references (pulse-artifact: the code of the Claude artifact template it builds pages on).
 */
const isSkill = (rel) =>
  /^(?:templates\/composed-server\/)?\.claude\/skills\/.*SKILL\.md$/.test(rel) ||
  /^apps\/mcp-server\/skills\/[^/]+\/(?:SKILL|references\/[^/]+)\.md$/.test(rel)

/** A skill file of its own (SKILL.md), not a reference file one loads. */
const isSkillFile = (rel) => isSkill(rel) && rel.endsWith("/SKILL.md")

/**
 * An agent file below the root: a CLAUDE.md or AGENTS.md anywhere under apps/
 * or packages/. Like the skills, it tells an agent what to write, so its
 * identifiers are checked too. The root AGENTS.md is not one: it names
 * Gradle, pnpm, docs-kit and release tooling terms that no source here
 * declares.
 */
const isNestedAgentFile = (rel) => /^(?:apps|packages)\/(?:.+\/)?(?:CLAUDE|AGENTS)\.md$/.test(rel)

/**
 * The Claude artifact template's agent file: the rules a copy's agent follows, which the
 * pulse-artifact skill hands over to, so its identifiers are checked as a skill's are.
 */
const CLAUDE_ARTIFACT_AGENT_FILE = "templates/claude-artifact/AGENTS.md"

/**
 * The Markdown this guard reads (`rel` is a repo-relative POSIX path): the
 * root README.md and AGENTS.md, the docs pages, every package's README.md and
 * agent files, every Markdown file of an app (its READMEs, agent files, ADRs,
 * shipped skills, store listing), the starter template's README.md and
 * AGENTS.md, the Claude artifact template's README.md and AGENTS.md and the skills. Never
 * node_modules, and never a CHANGELOG.md: release-please writes it and quotes
 * old commit text.
 */
function isCheckedDoc(rel) {
  const parts = rel.split("/")
  if (parts.includes("node_modules") || parts.at(-1) === "CHANGELOG.md") return false
  return (
    rel === "README.md" ||
    rel === "AGENTS.md" ||
    isDocsPage(rel) ||
    /^packages\/.*(?:README|CLAUDE|AGENTS)\.md$/.test(rel) ||
    /^apps\/.*\.md$/.test(rel) ||
    rel === "templates/composed-server/README.md" ||
    rel === "templates/composed-server/AGENTS.md" ||
    rel === "templates/claude-artifact/README.md" ||
    rel === CLAUDE_ARTIFACT_AGENT_FILE ||
    isSkill(rel)
  )
}

/**
 * The files of the repo at `root` this guard reads: what git tracks or would
 * add (committed, staged, or new and not ignored), so a gitignored download or
 * build output (a VS Code test install with its bundled extensions' READMEs
 * and tsconfigs) is never read. The GIT_* variables a hook may set are
 * dropped, so `root` alone decides the repository.
 */
function listedFiles(root) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  )
  return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: root,
    env,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  })
    .split("\0")
    .filter(
      (rel) =>
        rel !== "" &&
        fs.statSync(path.join(root, rel), { throwIfNoEntry: false })?.isFile() === true,
    )
}

/** The checked docs among the listed files of the repo at `root`. */
const checkedDocs = (root) => listedFiles(root).filter(isCheckedDoc)

/**
 * The docs whose identifiers are checked: the skills, the nested agent files and the Claude
 * artifact template's agent file.
 */
const identifierDocs = (docs) => [
  ...docs.filter(isSkill),
  ...docs.filter(isNestedAgentFile),
  ...docs.filter((rel) => rel === CLAUDE_ARTIFACT_AGENT_FILE),
]

const repoFiles = listedFiles(REPO_ROOT)
const docFiles = repoFiles.filter(isCheckedDoc)
const skillFiles = docFiles.filter(isSkillFile)
const docsPages = docFiles.filter(isDocsPage)

/**
 * Every inline-code token (`…`) with its file and line; fenced blocks are code, read separately.
 * @returns {{ file: string, line: number, token: string }[]}
 */
function backticked(file, root = REPO_ROOT) {
  const refs = []
  let fenced = false
  fs.readFileSync(path.join(root, file), "utf8")
    .split("\n")
    .forEach((text, index) => {
      if (/^\s*```/.test(text)) fenced = !fenced
      if (fenced) return
      for (const match of text.matchAll(/`([^`\n]+)`/g)) {
        refs.push({ file, line: index + 1, token: match[1] ?? "" })
      }
    })
  return refs
}

const where = (ref) => `${ref.file}:${ref.line} \`${ref.token}\``

/** A backticked token shaped like a tool: the module prefix, a `show_`, a `_data` feed. */
const looksLikeTool = (token) =>
  /^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(token) &&
  (/^engine_/.test(token) || /(?:^|_)show_/.test(token) || token.endsWith("_data"))

describe("tool names in the docs", () => {
  let tools = new Set()
  // Each suite reads in a hook, never while it is built: Node 22, a local run on .nvmrc, prints a
  // throw there as not ok and still exits 0, so it would pass with a file gone (CI runs Node 24).
  before(() => {
    tools = new Set(fullSurface().map((tool) => tool.name))
  })
  // A short form (`open_cockpit`, `bpmn_xml_data`) names the module's tool.
  const known = (name) => tools.has(name) || tools.has(`engine_${name}`)

  // The template's docs also name its own module's tools (`notes_show_notes`),
  // which its own suite checks; here only the shipped modules' names count.
  const checked = (ref) => (ref.file.startsWith("templates/") ? /^engine_/.test(ref.token) : true)

  it("names only tools the server registers", () => {
    const stale = docFiles
      .flatMap((file) => backticked(file))
      .filter((ref) => looksLikeTool(ref.token) && checked(ref) && !known(ref.token))
    assert.deepEqual(stale.map(where), [])
  })
})

const PATH_ROOTS = /^(?:apps|packages|docs|scripts|playground|templates|\.claude|\.github)\//
// Written by a build or a test run, not checked in.
const GENERATED = /(?:^|\/)(?:dist|test-results|node_modules|generated-sources)(?:\/|$)/
const pathOf = (token) => token.replace(/:\d+(?:-\d+)?$/, "").replace(/\/$/, "")

/** The template a doc sits in (`templates/<name>`, not the fixtures), if any. */
const templateOf = (rel) => /^templates\/(?!fixtures\/)[^/]+(?=\/)/.exec(rel)?.[0]

/** The folders a template's own docs cite from its root, as a copy of it does (`src/app.tsx`). */
const TEMPLATE_FOLDERS = /^(?:src|fixtures|test)\//

/**
 * Whether `ref.token` (backticked in `ref.file`, a doc of the repo at `root`) is a path to check:
 * one from the repo root (PATH_ROOTS), or, in a template's own docs, one from a folder at that
 * template's root (TEMPLATE_FOLDERS). A template without that folder leaves such a token alone:
 * the starter's docs cite a module's `src/` from the module.
 */
function isPath(ref, root = REPO_ROOT) {
  const { token } = ref
  if (/\.\.\.|[*<>{}\s|]/.test(token) || GENERATED.test(token)) return false
  if (PATH_ROOTS.test(token)) return true
  const template = templateOf(ref.file)
  const folder = TEMPLATE_FOLDERS.exec(token)?.[0]
  return (
    template !== undefined &&
    folder !== undefined &&
    fs.statSync(path.join(root, template, folder), { throwIfNoEntry: false })?.isDirectory() ===
      true
  )
}

/**
 * Whether a backticked path of `ref` (a doc of the repo at `root`) exists: from the repo root, or,
 * in a template's own docs, inside that template first (`scripts/shot.mjs` in the Claude artifact
 * template's README is its own script, as in a copy of it).
 */
function citedPathExists(ref, root = REPO_ROOT) {
  const target = pathOf(ref.token)
  const template = templateOf(ref.file)
  return (
    fs.existsSync(path.join(root, target)) ||
    (template !== undefined && fs.existsSync(path.join(root, template, target)))
  )
}

describe("repo paths in the docs", () => {
  it("cites only files and directories that exist", () => {
    const missing = docFiles
      .flatMap((file) => backticked(file))
      .filter((ref) => isPath(ref) && !citedPathExists(ref))
    assert.deepEqual(missing.map(where), [])
  })

  it("resolves a template doc's paths inside its own template first, and no other doc's", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-paths-"))
    try {
      for (const rel of ["templates/page/scripts/shot.mjs", "templates/fixtures/m/scripts/x.mjs"]) {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
        fs.writeFileSync(path.join(root, rel), "")
      }
      const ref = (file, token) => ({ file, line: 1, token })
      assert.equal(citedPathExists(ref("templates/page/README.md", "scripts/shot.mjs"), root), true)
      assert.equal(
        citedPathExists(ref("templates/page/README.md", "templates/page/scripts/shot.mjs"), root),
        true,
      )
      assert.equal(citedPathExists(ref("docs/mcp/page.md", "scripts/shot.mjs"), root), false)
      assert.equal(
        citedPathExists(ref("templates/other/README.md", "scripts/shot.mjs"), root),
        false,
      )
      assert.equal(
        citedPathExists(ref("templates/fixtures/m/README.md", "scripts/x.mjs"), root),
        false,
      )
      assert.equal(templateOf("templates/composed-server/AGENTS.md"), "templates/composed-server")
      assert.equal(templateOf("templates/claude-artifact/README.md"), "templates/claude-artifact")
      assert.equal(templateOf("README.md"), undefined)
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })

  it("checks a template doc's paths from the template's own src/, fixtures/ and test/", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-paths-"))
    try {
      for (const rel of [
        "templates/page/src/page.config.ts",
        "templates/page/fixtures/orders.json",
        "templates/page/test/app.test.tsx",
        "templates/starter/modules/notes/src/tools.ts",
      ]) {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
        fs.writeFileSync(path.join(root, rel), "")
      }
      const ref = (file, token) => ({ file, line: 1, token })
      const checked = (file, token) => {
        const cited = ref(file, token)
        return isPath(cited, root) ? citedPathExists(cited, root) : "unchecked"
      }
      assert.equal(checked("templates/page/AGENTS.md", "src/page.config.ts"), true)
      assert.equal(checked("templates/page/AGENTS.md", "fixtures/orders.json"), true)
      assert.equal(checked("templates/page/README.md", "test/app.test.tsx"), true)
      assert.equal(checked("templates/page/README.md", "src/"), true)
      // A gone file is reported, not skipped.
      assert.equal(checked("templates/page/AGENTS.md", "src/app.tsx"), false)
      assert.equal(checked("templates/page/AGENTS.md", "test/gone.test.ts"), false)
      // Not a folder of the template's root: the starter cites a module's src/ from the module.
      assert.equal(checked("templates/starter/AGENTS.md", "src/tools.ts"), "unchecked")
      // Outside a template these folders are no root; inside one, no other folder and no build.
      assert.equal(checked("docs/mcp/page.md", "src/page.config.ts"), "unchecked")
      assert.equal(checked("templates/page/README.md", "shots/light.png"), "unchecked")
      assert.equal(checked("templates/page/README.md", "src/dist/app.js"), "unchecked")
    } finally {
      fs.rmSync(root, { recursive: true, force: true })
    }
  })
})

/**
 * The template docs' paths into an installed Pulse package
 * (`server/node_modules/@miragon/pulse-engine-connector/src/…`), which the repo paths check
 * skips with the rest of node_modules. pnpm links a package only under the folder whose
 * package.json declares it (`server/`, `modules/<dir>/`), never at a root node_modules/@miragon,
 * and the copy there holds only what npm ships. So each path maps to its workspace library: a
 * `dist/` path names an entry of its manifest (pack-contents.mjs checks the entries ship), any
 * other path exists in the library and its `files` ship it.
 */
const INSTALLED_PATH =
  /^(server|modules\/[\w.-]+)\/node_modules\/(@miragon\/pulse-[a-z0-9-]+)(?:\/(.+))?$/
const CITES_INSTALLED = /node_modules\/@miragon\/pulse-/
// npm packs these whatever `files` lists.
const ALWAYS_PACKED = /^(?:package\.json|(?:README|LICEN[CS]E)(?:\.[^/]*)?)$/i

/** `a{b,c}d` as `abd` and `acd`, every brace group in turn. */
function expandBraces(token) {
  const group = /\{([^{}]*)\}/.exec(token)
  if (group === null) return [token]
  const before = token.slice(0, group.index)
  const after = token.slice(group.index + group[0].length)
  return (group[1] ?? "").split(",").flatMap((alt) => expandBraces(`${before}${alt}${after}`))
}

/** Every string target of an `exports` value, whatever its conditions. */
const exportTargets = (value) => {
  if (typeof value === "string") return [value]
  if (value === null || typeof value !== "object") return []
  return Object.values(value).flatMap(exportTargets)
}

/** The package-relative files a manifest names as its entries: `main`, `types`, `exports`. */
const entryFiles = (manifest) =>
  [manifest.main, manifest.types, ...exportTargets(manifest.exports)]
    .filter((target) => typeof target === "string")
    .map((target) => path.posix.normalize(target))

/** Whether a manifest's `files` ship `rest`, a package-relative path: an entry or below one. */
const ships = (manifest, rest) =>
  ALWAYS_PACKED.test(rest) ||
  ((manifest.files ?? []).some(
    (entry) => !entry.startsWith("!") && (rest === entry || rest.startsWith(`${entry}/`)),
  ) &&
    !TEST_FILE.test(rest))

/** The packages the package.json of a template folder (`server`, `modules/<dir>`) installs. */
function templateDeclares(folder) {
  const file = path.join(TEMPLATE_ROOT, folder, "package.json")
  if (!fs.existsSync(file)) return new Set()
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"))
  return new Set(
    ["dependencies", "devDependencies", "optionalDependencies"].flatMap((field) =>
      Object.keys(manifest[field] ?? {}),
    ),
  )
}

/** What is wrong with `cited`, one path without braces (see installedPathProblems), if anything. */
function installedPathProblem(cited, { root, libraries, declared }) {
  const match = INSTALLED_PATH.exec(cited)
  if (match === null) {
    return (
      "pnpm links a package under the folder that declares it (server/node_modules/@miragon/…, " +
      "modules/<dir>/node_modules/@miragon/…), never at a root node_modules/@miragon"
    )
  }
  const [, folder = "", name = "", rest] = match
  const library = libraries.get(name)
  if (library === undefined) return `${name} is no library this workspace publishes`
  if (!declared(folder).has(name)) {
    return `${folder}/package.json does not declare ${name}, so pnpm links it elsewhere`
  }
  if (rest === undefined) return undefined
  if (rest === "dist" || rest.startsWith("dist/")) {
    const isEntry = (entry) => entry === rest || entry.startsWith(`${rest}/`)
    return entryFiles(library.manifest).some(isEntry)
      ? undefined
      : `${rest} is no entry of ${name} (main, types, exports), so nothing builds it`
  }
  if (!fs.existsSync(path.join(root, library.dir, rest))) {
    return `${library.dir}/${rest} does not exist`
  }
  return ships(library.manifest, rest)
    ? undefined
    : `${name} does not ship ${rest} (the files of its package.json)`
}

/**
 * What is wrong with `token`, a backticked path of a template doc, as a path into an installed
 * package; none when it is right or names no such package. `libraries` maps an npm name to its
 * workspace `{ dir, manifest }` (`dir` relative to `root`), `declared(folder)` names the packages
 * a template folder installs. A brace group (`pulse-{ui,widget-shell}`) is checked
 * per alternative, and each problem names the path it is about.
 */
function installedPathProblems(token, context) {
  if (!CITES_INSTALLED.test(token)) return []
  const paths = expandBraces(token.replace(/:\d+(?:-\d+)?$/, "").replace(/\/$/, ""))
  return paths.flatMap((cited) => {
    const problem = installedPathProblem(cited, context)
    if (problem === undefined) return []
    return [paths.length > 1 ? `${cited}: ${problem}` : problem]
  })
}

describe("installed package paths in the template docs", () => {
  let context
  const problemsOf = (token) => installedPathProblems(token, context)
  let templateRefs = []
  before(() => {
    const libraries = new Map(
      publishedLibraries(REPO_ROOT).map((library) => [library.manifest.name, library]),
    )
    context = { root: REPO_ROOT, libraries, declared: templateDeclares }
    templateRefs = docFiles
      .filter((file) => file.startsWith("templates/composed-server/"))
      .flatMap((file) => backticked(file))
  })

  it("cite only files the installed packages ship, where pnpm links them", () => {
    const wrong = templateRefs.flatMap((ref) =>
      problemsOf(ref.token).map((problem) => `${where(ref)}: ${problem}`),
    )
    assert.deepEqual(wrong, [])
  })

  it("reads the template docs' installed paths (the check is not blind)", () => {
    const citing = templateRefs
      .filter((ref) => CITES_INSTALLED.test(ref.token))
      .map((ref) => ref.file)
    assert.deepEqual([...new Set(citing)].sort(), [
      "templates/composed-server/.claude/skills/add-widget/SKILL.md",
      "templates/composed-server/.claude/skills/create-module/SKILL.md",
      "templates/composed-server/AGENTS.md",
    ])
  })

  it("accepts a shipped source, a README, an entry's typings and a module's own install", () => {
    for (const token of [
      "server/node_modules/@miragon/pulse-engine-connector/src/lib/mcp/toolsets.ts",
      "server/node_modules/@miragon/pulse-{ui,widget-shell}/README.md",
      "server/node_modules/@miragon/pulse-widget-shell/README.md",
      "server/node_modules/@miragon/pulse-widget-shell/dist/ui/index.d.ts",
      "server/node_modules/@miragon/pulse-ui/dist/index.d.ts",
      "server/node_modules/@miragon/pulse-ui/src/theme.css",
      "modules/mcp-notes/node_modules/@miragon/pulse-ui/README.md",
      "node_modules/@miragon/",
    ]) {
      assert.deepEqual(problemsOf(token), [], token)
    }
  })

  it("reports a root install, a missing file, an unshipped file and an undeclared package", () => {
    const cases = [
      ["node_modules/@miragon/pulse-engine-connector/src/lib/mcp/toolsets.ts", /never at a root/],
      ["server/node_modules/@miragon/pulse-engine-connector/src/lib/no-such.ts", /does not exist/],
      ["server/node_modules/@miragon/pulse-{ui,widget-shell}/src/nope/", /not exist/],
      // Files no `files` entry names: they stay unshipped once a library ships its `src` too.
      [
        "server/node_modules/@miragon/pulse-widget-shell/vitest.config.ts",
        /does not ship vitest\.config\.ts/,
      ],
      ["server/node_modules/@miragon/pulse-ui/tsconfig.json", /does not ship tsconfig\.json/],
      [
        "server/node_modules/@miragon/pulse-engine-connector/src/lib/mcp/toolsets.test.ts",
        /does not ship src/,
      ],
      ["server/node_modules/@miragon/pulse-widget-shell/dist/no-such.d.ts", /is no entry/],
      ["server/node_modules/@miragon/pulse-c7-core/README.md", /does not declare/],
      ["modules/mcp-notes/node_modules/@miragon/pulse-engine-connector/src", /does not declare/],
      ["server/node_modules/@miragon/pulse-nope/README.md", /is no library/],
    ]
    for (const [token, problem] of cases) {
      const problems = problemsOf(token)
      assert.ok(problems.length > 0, token)
      for (const found of problems) assert.match(found, problem, token)
    }
  })
})

/** Every identifier-shaped word of `files`. */
const wordsOf = (files) =>
  new Set(files.flatMap((file) => fs.readFileSync(file, "utf8").match(/[A-Za-z_$][\w$]*/g) ?? []))

// A camelCase or PascalCase name, optionally called: `useResetOnChange(…)`.
const identifierOf = (token) => /^([a-z]+[A-Z]\w*|[A-Z][a-z]+[A-Z]\w*)(?:\(.*\))?$/.exec(token)?.[1]
// Names a skill invents for the reader's own code.
const PLACEHOLDER = /Xyz|Your[A-Z]|My[A-Z]|^my[A-Z]|Foo|Example/

/** The workspace package a nested agent file sits in, as a repo-relative directory. */
const packageOf = (rel) =>
  /^(?:apps\/[^/]+|packages\/core\/[^/]+|packages\/connectors\/[^/]+\/[^/]+)/.exec(rel)?.[0]

/**
 * The words of the tsconfig*.json files (among `files`, the repo's listed
 * files) of the package a nested agent file sits in: its compiler options
 * (`exactOptionalPropertyTypes`) are true statements about that package,
 * though no source names them. A skill gets none of them; its corpus stays
 * the sources and the typings.
 */
function tsconfigWords(root, rel, files) {
  const dir = packageOf(rel)
  if (dir === undefined) return new Set()
  return wordsOf(
    files
      .filter((file) => file.startsWith(`${dir}/`))
      .filter((file) => /^tsconfig.*\.json$/.test(path.posix.basename(file)))
      .map((file) => path.join(root, file)),
  )
}

/**
 * The backticked identifiers of `docs` (repo-relative under `root`) that no
 * word of `words` declares, as `file:line \`token\``; a nested agent file also
 * accepts the words of its package's own tsconfig*.json files among `files`.
 */
function unknownIdentifiers(root, docs, words, files) {
  return docs.flatMap((doc) => {
    const own = isNestedAgentFile(doc) ? tsconfigWords(root, doc, files) : new Set()
    return backticked(doc, root)
      .filter((ref) => {
        const name = identifierOf(ref.token)
        return name !== undefined && !PLACEHOLDER.test(name) && !words.has(name) && !own.has(name)
      })
      .map(where)
  })
}

/**
 * The official MCP SDK's packages whose typings the skills may name, each as linked for the
 * package that compiles against it: the server, its Node adapter and MCP Apps for widget-shell
 * (the version every module and the skills' code build on), the client for the server app's
 * tests. `core` holds the protocol types the server re-exports; pnpm links it next to the server.
 */
const OFFICIAL_TYPINGS = [
  ["packages/core/widget-shell", "@modelcontextprotocol/server"],
  ["packages/core/widget-shell", "@modelcontextprotocol/server", "../core"],
  ["packages/core/widget-shell", "@modelcontextprotocol/node"],
  ["packages/core/widget-shell", "@modelcontextprotocol/ext-apps"],
  ["apps/mcp-server", "@modelcontextprotocol/client"],
]

/** The declaration files under a package's dist (`.d.ts`, `.d.mts`, `.d.cts`). */
const isDeclaration = (file) => /\.d\.[cm]?ts$/.test(file)

// This guard's own fixtures name identifiers on purpose (`useNoSuchHook`), and old-names' name
// retired ones (`useCallTool`, `MCPServer`): they declare none.
const FIXTURE_SOURCES = new Set([
  fileURLToPath(import.meta.url),
  path.join(REPO_ROOT, "scripts", "old-names.test.mjs"),
])
const isSource = (file) => /\.(?:tsx?|mts|mjs|cjs)$/.test(file) && !FIXTURE_SOURCES.has(file)

describe("identifiers in the skills and the nested agent files", () => {
  let typingsDirs = []
  let typings = []
  let words = new Set()
  before(() => {
    typingsDirs = OFFICIAL_TYPINGS.map(([from, name, sibling = "."]) =>
      path.join(fs.realpathSync(path.join(REPO_ROOT, from, "node_modules", name)), sibling, "dist"),
    )
    typings = typingsDirs.flatMap((dir) => walk(dir, isDeclaration))
    words = wordsOf([
      ...["apps", "packages", "scripts", "templates"].flatMap((dir) =>
        walk(path.join(REPO_ROOT, dir), isSource),
      ),
      ...typings,
    ])
  })

  it("reads the typings of every official package it names", () => {
    const empty = typingsDirs.filter((dir) => walk(dir, isDeclaration).length === 0)
    assert.deepEqual(empty, [], "a package without declarations under dist/ checks nothing")
    const declared = wordsOf(typings)
    const missing = [
      "McpServer",
      "registerTool",
      "CallToolResult",
      "toNodeHandler",
      "registerAppTool",
      "Client",
      "StreamableHTTPClientTransport",
    ].filter((name) => !declared.has(name))
    assert.deepEqual(missing, [])
  })

  it("name only functions, hooks and types that exist", () => {
    assert.deepEqual(unknownIdentifiers(REPO_ROOT, identifierDocs(docFiles), words, repoFiles), [])
  })
})

/**
 * The pages in docs/ and their word budgets, keyed by the path under docs/
 * (`cli/index.md` for docs/cli/index.md): a page that outgrows its budget
 * condenses. index.md is the site's home, README.md the index on GitHub. A
 * budget counts words (scripts/docs-words.mjs), never padding: a table's
 * spaces and rules count nothing, and a word in a table's cell counts as one
 * in a paragraph (F77, #697). Every budget follows one rule, `wordBudget`: its
 * page's words rounded up to the next ten. So a budget binds as tightly as a
 * line budget at its limit did, with fewer than ten words of room, and the
 * test fails a budget the rule does not give as it fails a page over its
 * budget (`budgetFinding`): a page that shrinks lowers its budget with it, and
 * one that must grow raises it by the same rule, its reason in the entry's
 * comment. No ratchet holds the budgets (`pnpm lint:ratchets`): a raise is a
 * review's decision.
 */
const DOCS_BUDGETS = {
  "index.md": 20,
  // The index on GitHub: a row per client, and the UI kit's (#768).
  "README.md": 160,
  // What the clients share (raised for the CLI's ping of a Camunda 8 cluster, #841 L2; its status
  // there, #841 L4, fits the budget; 370 since the editors retry a cluster's incident, #842 S4;
  // 380 since they change its variables too, #842 S9, and the chat writes to it, #842 S5).
  "overview.md": 380,
  // The product glossary, generated from @miragon/pulse-ui/glossary by pulse-ui's page test: each
  // language's terms with the words they replace, the strict pause rule, the count words.
  // 670 since the count words name the incidents an engine left undivided (#767, B1); 720 since
  // they name the jobs without retries (#841 J5); 780 since they name the open user tasks (#841 U3).
  "glossary.md": 780,
  // The MCP server's pages (docs/mcp/).
  // 260 since it lists the page on unattended agents.
  "mcp/index.md": 260,
  // Unattended agents, with the whole configuration of the optional gateway on the page.
  "mcp/agents.md": 690,
  "mcp/getting-started.md": 360,
  "mcp/architecture.md": 1650,
  "mcp/build-your-own.md": 320,
  // 840 since it names the nightly dependency audit beside mutation testing (owner decision
  // 2026-12-10).
  "mcp/developer.md": 840,
  // Raised for what a cluster's readOnly means, its default and a server without OAuth (#842 S1),
  // for the write audit line: what it holds and what it never holds (#842 S3), and for the retry
  // a cluster takes in operations and the reference its records carry (#842 S5), for the keys
  // that sign a destructive write's plan and what its plan's call logs (#842 S7), for the
  // variable change a cluster takes beside the retry (#842 S9), for its cancel in admin (#842
  // S8), and for a plan's token, which confirms its plan again within its five minutes, what the
  // engine does with a second send and when a client reads the engine before it (owner decision
  // 2026-12-10).
  "mcp/operations.md": 3640,
  // Each identity provider's side for /mcp and the web app, what a renewal catches, the MCP clients'
  // registration, what the server cannot serve, what was checked and the real-tenant checklist
  // (raised for its step A5: ADFS's MCP clients beside the Web API's audience, unverified on a farm).
  "mcp/identity-providers.md": 4100,
  // The chat's use, its tools in their families (raised for a cluster's status beside Camunda 7's
  // live verdict, #767 B6, for an ended instance's view and an enum's form values, #574, and for
  // the forms' Long beyond 2^53 and their refusal of one beyond int64, #605, for a cluster's
  // jobs without retries in its status, #841 J5, and for the retry of an incident by its id on
  // either engine kind, #842 S5, and for the two steps of a destructive write and the elicitation
  // that may ask within the first, #842 S7, and for the three writes a cluster takes, where and
  // under whose rights, which #842 S9 and S8 left unsaid there, and for the open user tasks of
  // Camunda 7's process flow, #941, and for an instance list by variable conditions: an example
  // question and the cockpit's chips, #980).
  "mcp/usage.md": 1970,
  // A board in the chat and the cockpit, the server's board files, a board shared with the editors
  // (760 since a cluster's process opens from its tiles in the chat, #767 C4, and its rows open its
  // instance there, C5).
  "mcp/boards.md": 760,
  // What the server reads of a Camunda 8 cluster and offers per engine (the web app's screen feeds
  // and the screens and boards as JSON among it), its profile and client, its failures (the
  // incident searches whose failure fails a cluster's processes among them, and the process and
  // version lists that fail past 10,000 rows in the words the model and the web app show) and the
  // server's legs of the conformance matrix (raised for the model's instance lists and search on a
  // cluster, #767: the reads, a version by its numeric key and a called instance marked, and what
  // its leg proves; raised again for its incident lists and their feed, #767 A4: the feed's row and
  // the reads; and for the legs that ran the read laws added with the verdict, #767 B5; raised for
  // its status, #767 B6: the triage and the verdict feed in the table, what the verdict judges as
  // exported, what it counts and where it decides none, and the floors every caller shares; raised
  // for its limits, which name the incidents an engine left undivided, #767 B1; raised for a
  // process's counts per element on a cluster, #767 B2: the tool's row with what it leaves null,
  // the reads and what its leg proves; raised for the tenant laws over the server's wire with
  // multi-tenancy and the lists of a process in its tenant in the model's reads, #767 B7; raised
  // for a process's numbers on a cluster, #767 B4: the tool's row with what it leaves null, where
  // its open incidents come from and the retention its windows' counts are kept by, the numbers
  // among the reads every caller shares and among what its leg proves; raised for the cockpit's
  // overview on a cluster, #767 C2: its row and one for its feeds, the tab and the one state of
  // every other view, where a cause opens, what its leg proves and that its processes count as
  // engine_status counts them; raised again for its incidents: their row and feed, the second
  // tab, where an activity opens and the web app's incidents page; raised for the overview's
  // counts null where a cluster lists no process, the incidents' cards counting at least their
  // scanned incidents, as the overview does, and their counts null where the cluster lists no
  // process and its scan holds none; raised for the cockpit's process on a cluster, #767 C4: its
  // row with what it leaves null, its feed, where a row and a board's process tile open it and
  // what its leg proves; raised for the cockpit's instance and history on a cluster, #767 C5: their
  // rows and their feeds' with what they leave null and the newest steps, an instance without a
  // write whose View process opens the process, a board's instance and incident rows that open it,
  // what its leg proves; raised for the cockpit's instance list on a cluster, #767 C3: its row and
  // its feed's, where it opens and where its rows lead, the web app's instances page and what its
  // leg proves; raised for a cause on a cluster, #767 C7: its row with how it counts past its scan
  // and by a message signature, its feeds' row, the process's incidents by activity, where a
  // cause's rows and an incident card open, an incident's row that opens at its instance, the
  // chat's and the web app's incident by its id alone, and what its leg proves; raised for what an
  // instance's read costs where its variables' scopes lie off its path, which the request counts of
  // a medium cluster measured, #767, held since for the walk in key order that reads them where
  // more than 20 lie past its newest steps; raised for the job laws among the laws its leg proves
  // and the legs they passed on, Elasticsearch among them, #841 J3, and for the legs the laws of an
  // instance's own variables passed on, #841 M2; raised for the cockpit's view of a cluster's jobs
  // and its feed, a row of the table each, #841 J4; raised for an instance's inspection on a
  // cluster, #841 M1: its row with what it selects by, reads, caps and leaves null, and what its
  // leg proves; raised for a cluster's jobs without retries in the overview's, the process's and
  // engine_process_stats' rows and in its status, how many it reads and the floor every caller
  // shares, #841 J5, and for the legs the law of a task list without a part passed on, #841 U2;
  // raised for an incident's ticket draft on a cluster, #841 M4: its row with what it reads, takes
  // as its message and stacktrace and refuses, the prompt a server of clusters alone registers, the
  // draft among the model's reads and what its leg proves, and the day it passed; raised for an
  // instance's variables on a cluster, #841 M3: the intro, its row with what it reads, cuts and
  // leaves null, and what its leg proves; raised for each element's jobs without retries in
  // engine_activity_counts and the process view, a lower bound where a job names no element,
  // #841 J6; raised for the model's job list, #841 M6: the row of its feed and the job lists among
  // the model's reads and what the leg proves; raised for a cluster's instance whose waits name a
  // user task's key and priority since its creation, and an inspection whose task id is a user
  // task's key, #841 U5; raised for each element's open user tasks in engine_activity_counts and
  // the process view, null where a Camunda user task runs and the cluster lists none, a job-worker
  // user task's oldest null, and what its leg proves, #841 U3; raised for the incident list's
  // filters, #841 M5: what its feed and the model's list narrow by and refuse, what the leg proves
  // and the day it passed; raised for the model's task list, #841 U6: the row of its feed, the task
  // lists among the model's reads and what the leg proves, and the part a job-worker task leaves;
  // raised for a process's open user tasks per tenant in engine_process_stats' row, null where a
  // Camunda user task runs and the cluster lists none, the cluster's in its status, counting only
  // the tasks it lists without null, and what its leg proves, #841 U4; raised for the CLI's
  // pulse status, which gives a cluster's status by the same rules, #841 L4; raised for the CLI's
  // suite on a cluster, what it reads and refuses, its legs and the day they passed, #841 L5;
  // raised for a cluster's profile, read-only unless it says false, and a server without OAuth,
  // which keeps every cluster read-only, #842 S1; raised for a status's incident of a version gone
  // under its process and its processes past 10,000, a lower bound, a named one's alone,
  // decisions 25 and 26 of #841; raised for the model's cause list, #671 S5: the row of its feed,
  // what it counts of a version gone and of a cluster that lists no process, and the cause list
  // among the model's reads; raised for the retry of a cluster's incident, #842 S5: the one write
  // in the intro and the table, where a server offers it, what a profile's false turns on, the
  // grant it needs, how its failures read and the retry laws its leg proves; raised for the
  // cockpit's retry of a cluster's incident, #842 S6: where it shows, what it asks and says, its
  // row's mark until the lists show it, the plan a cause hands the chat, the instance's remedy and
  // the gate feed a writable cluster's server lists; raised for a cluster's variable change, #842
  // S9: the second write in the intro and the table, the cockpit's edit, what it asks, how it
  // reads a value and holds the saved one, its grant, its refusals and the laws its legs prove;
  // raised for a cluster's cancel, #842 S8: the third write in the intro and the table, its plan,
  // its reason the audit line keeps, a called instance refused naming its root, the cockpit's
  // Cancel, its grant, its read first and the laws its legs prove; raised for a number past 2^53,
  // #919: the JSON the model's reads give beside its value, written back as it was read; raised
  // for a person's login (oauth) the server refuses by name while the editors and the CLI take it,
  // owner decisions 2026-12-12, and for the CLI's nightly leg that logs a person in that day;
  // raised for the ticket draft a cluster's job row hands off, #941; raised for the cockpit's and
  // the model's instance lists by variable conditions, which a cluster refuses greater, less and a
  // date in, #980).
  "mcp/camunda8.md": 3870,
  // Every tool family and toolset (a process's numbers and the screens and boards as JSON for a
  // page among them, raised for the instance list's and the search's arguments, a version's id
  // on Camunda 8 and a Camunda 7 list's history gap among them, #767, for the incident list's
  // arguments and the floors a write drops, #767 A4, for a cluster's status and its screens kept
  // for every caller, #767 B6, for the counts per activity on Camunda 8 with a link to what
  // they leave null and their floor per engine, #767 B2, for the lists of a process across its
  // versions in its tenant, #767 B7, for an instance's inspection on Camunda 8 with a link to what
  // it reads, #841 M1, for the marks of a cluster's lower bounds in a process's numbers, #841 J5,
  // for the ticket draft on every dialect with a link to what a cluster's leaves out, #841 M4,
  // for an instance's variables on Camunda 8, an ended one's too, #841 M3, for the job list's
  // kind, its arguments and the jobs a write drops from the floor, #841 M6, for the incident
  // list's filters in engine_list_incidents' names and the processes' counts a filtered page
  // leaves out, #841 M5, for the task list's kind, its arguments, its part and the tasks a write
  // drops, #841 U6, for a cluster's readOnly default, #842 S1, for the cause list's kind, its
  // depth, its lower bounds and its arguments, #671 S5, for the retry of an incident on every
  // dialect, #842 S5, for the plan a destructive or bulk write answers first or asks to run within
  // its call, #842 S7, for the contract's variable change on every dialect, #842 S9, and for its
  // cancel of a root instance with a reason, #842 S8, and for the three writes a cluster takes
  // and that it writes only on a server with OAuth, with its one client's grants, which the
  // multi-engine section left unsaid after #842 S9 and S8, for a plan's token, which confirms
  // its plan on each call within its five minutes, owner decision 2026-12-10, and for the cockpit's
  // jobs of a key in one tenant or in none, a list's `onlyTenant` beside a process's `tenantId`,
  // owner decision 2026-12-11, for a variable written back in the form it was read, #919, and for a
  // Camunda 7 profile's client credentials, which it refuses while the editors and the CLI take
  // them, #929, and for the job list's element and instance and the start events' jobs a narrowed
  // list leaves out, #941, and for the instance list's variable conditions, a section of their own:
  // the operators, the type a value picks without `as`, an example call, what a cluster refuses,
  // the guard Camunda 7 takes and why, the chat's chips and why no allowlist limits the names,
  // #980) and the common settings.
  "mcp/reference.md": 2620,
  // A Claude artifact on Pulse: what it is, the template's start (its README and agent file carry
  // the rest), the plugin, and a page without a build on the browser bundles of pulse-ui and
  // widget-shell (their imports, pointers to both READMEs); raised for the instance lists and the
  // search a page reads on every engine (#767), for the rule that picks a page without a build's
  // version, the newest release at least 14 days old, the release it runs from, the template where
  // no date can be read and the READMEs at that version's tag (#768), for the counts per
  // element a page reads on every engine while the dashboard's numbers per day stay Camunda 7's
  // (#767 B2), for those numbers on a cluster, what they leave null there and why a cluster still
  // takes the process screen until their cost is measured (#767 B4), for its pointer to the UI
  // kit's pages (#768), for the recorder's sign-in by a bearer token or a header, against a
  // test engine (#768, slice 7), for the jobs a page lists on every engine (#841 M6), for the
  // open user tasks it lists there too (#841 U6), and for its open incidents by process and cause
  // (#671 S5), within the room the budget left.
  "mcp/claude-artifacts.md": 710,
  // The web app's pages (docs/web/): what it shows and for whom, its navigation, its start page
  // (every engine's figures, what runs where, an engine it could not read), its engine screen
  // and its instance screen, the sign-in an operator sets up (variables, the provider's side,
  // sessions and their check at the provider, a proxy and HTTP/2 at it, local), how it is built,
  // what its screens read and that it reads one call per engine at a time (raised for a Camunda 8
  // cluster's incidents page, #767 C2, for how the version picker takes a key, #838, for the
  // incidents across engines at /app/incidents, its navigation entry and its reads, #671 S7a, for
  // an engine's incidents narrowed to it, its Engine filter and a cause's old address, #671 S7b,
  // which raised the architecture's too, for the ways into it from the start page's bar, a
  // process's bar and an incident's cause in its process, #671 S8, and for the address of a
  // process's jobs in a tenant or in none, owner decision 2026-12-11, and for the 3 variable
  // conditions a process's instances take on Camunda 7 with a link to why, #980).
  "web/index.md": 1580,
  "web/sign-in.md": 2160,
  "web/architecture.md": 1640,
  // The CLI's pages (docs/cli/).
  "cli/index.md": 190,
  "cli/getting-started.md": 660,
  // Raised for its shell completion: the scripts of four shells, where they go, what they complete
  // and what they leave out (#524).
  "cli/installation.md": 940,
  // Raised for pulse status on a Camunda 8 cluster: what it gives as engine_status does, its lower
  // bounds and nulls, --fail-on without a status, and its options there (#841 L4), and its
  // processes past 10,000, a lower bound, and a named one's read alone (decision 26 of #841), and
  // a named process's open user tasks, null where engine_status says so (#941 call 2 and the
  // owner decision of 2026-12-15), and for pulse inspect on a cluster: what selects the instance,
  // what lags, and what is null, cut or missing there, and for pulse wait on a cluster: what it can
  // wait for, what it refuses, what counts after 10 s only, which instance a business key selects
  // and what its view may miss (#963).
  "cli/workflow-commands.md": 870,
  // Raised for how to find a command, with Tab or without it (#494).
  "cli/commands.md": 760,
  "cli/recipes.md": 410,
  // Output, errors and exit codes (raised for DIALECT_NOT_SERVED: each command names the APIs it
  // runs on and refuses an engine of another before it reads stdin or sends a request, #841 L1;
  // and for how a failed read of a Camunda 8 cluster exits, #841 L2, and a refused token request of
  // its client credentials, #841 L3; and for pulse status on a cluster, whose --fail-on fails where
  // the cluster lists no process, #841 L4, and which lists the processes it read past 10,000 rows
  // instead of failing, decision 26 of #841).
  "cli/output-and-errors.md": 750,
  "cli/safety.md": 350,
  // Raised for the flavor camunda8, its default URL and a cluster's missing engine (#841 L2), for
  // the client credentials pulse config stores (#841 L3), for those of an engine (#929), and for
  // the log of writes: its lines, its file, the variable, and a run that ended in between.
  "cli/configuration.md": 1230,
  // Raised for a Camunda 8 cluster's sign-in: none, Basic or a bearer token (#841 L2), and its
  // client credentials: their keys, the token runs share, the hold of a failed request, the exit
  // codes, auth status and logout, and how the CLI differs from the server (#841 L3), and for
  // client credentials on an engine of the Camunda 7 REST API, a section of their own (#929), and
  // for a person's login on a cluster: what its operator sets up (OIDC, a client, the audience,
  // the client ID claim, the user's authorizations), SaaS on client credentials, and one login
  // across an engine's and a cluster's profiles (owner decisions 2026-12-12).
  "cli/authentication.md": 1960,
  // Raised for a Camunda 8 cluster: what runs on it, its URL and sign-in (#841 L2), and for its
  // status beside its ping and the versions its loopback answers come from (#841 L4), and for its
  // inspection of an instance and the wait for it (#963).
  "cli/engines.md": 510,
  "cli/agents.md": 590,
  // The CLI's layers, how it selects its engine, and the rule that refuses a command on an engine
  // whose API dialect it does not serve (raised for that rule, #841 L1, and for the cluster's
  // adapter, API and core, #841 L2).
  "cli/architecture.md": 540,
  // Raised for the layers of a Camunda 8 cluster and who imports c8-core (#841 L2), and for the
  // suite on a cluster, the variables that pick it and its legs (#841 L5), and for its nightly leg
  // that logs a person in with `pulse auth login` (owner decision 2026-12-12).
  "cli/development.md": 1170,
  "cli/releasing.md": 690,
  "cli/adr/index.md": 130,
  // Raised for the port of a cluster beside the engine port (#841 L2).
  "cli/adr/001-engines-as-adapters.md": 460,
  // Raised for a cluster's client credentials and the token and hold runs share (#841 L3), and for
  // pulse status on a cluster, the server's status builder (#841 L4), and for the dated line that
  // pulse auth login reaches a cluster (owner decision 2026-12-12).
  "cli/adr/002-camunda-8-is-a-separate-api.md": 480,
  // The VS Code extension's pages (docs/vscode/).
  // Raised for the variable change a cluster takes beside the retry (#842 S9).
  "vscode/index.md": 350,
  "vscode/installation.md": 240,
  // Raised for the CLI releases that read a camunda8 profile's cluster with pulse ping and
  // pulse status (#841 L4), and for client credentials on the Camunda 7 flavors, a refusal that
  // keeps a profile the CLI signs in with and a person's sign-in with an oauth profile, which
  // holds for the engine it was made for (#929).
  "vscode/configuration.md": 990,
  // A cluster's profile and login, what differs (the process and version lists that fail past
  // 10,000 rows among it, in the words a view shows) and the conformance matrix, a row per leg
  // (raised for the legs that ran the read laws added with the verdict, #767 B5, for its Counts
  // row, which names the incidents an engine left undivided, #767 B1, for the legs that ran
  // the tenant laws added with the tenant in the filters, #767 B7, for the legs that ran the
  // checks of a cluster's jobs search, #841 J2, for the legs that ran the job laws, on H2 and
  // on Elasticsearch, #841 J3, for the legs that ran the laws of an instance's own variables
  // and the check of a value past a cluster's preview, #841 M2, for the legs that ran the
  // task laws and the tenant law of the open tasks, #841 U1, for the wait states' row that says a
  // job-worker user task waits as a user task, #841 U2, for the legs that ran the law of a task
  // list without a part and the checks of job-worker user tasks, #841 U2, and for the legs that ran
  // the law of a user task wait's task, over job-worker user tasks too, #841 U5, and for the retry of
  // an incident on a cluster whose profile writes: the grant it needs, what it sends and refuses, a
  // retried incident that reads open until the export catches up, what the problem says of a
  // resolution past the export or a write that may have applied, and the legs that ran its laws,
  // #842 S4, and for the change of a variable there: its scope, its JSON and the digits it keeps,
  // what it offers no editor for and refuses, and the legs that ran its laws, #842 S9, and for the
  // cancel the C8 adapter answers while the editors offer none on a cluster, and the legs that
  // ran its laws, #842 S8, and for the leg that ran the fourth variable law, #919, and for a
  // person's sign-in to a Self-Managed cluster with oauth: what its operator sets up, SaaS on client
  // credentials, the sign-in's tokens and the manual check of 2026-12-12, owner decisions that day,
  // and for the OIDC legs that sign a person in since, the stack's claim `client_id` and the checks
  // they pass, owner decision that day, and for the `ref=` a write's line names, #942).
  "vscode/camunda8.md": 2460,
  // Raised for how the definition panel's version picker takes a key (#838), and for the variable
  // change a cluster takes beside the retry (#842 S9).
  "vscode/usage.md": 730,
  "vscode/boards.md": 520,
  // A plan file of pulse plan-migration: writing it, editing it, what that counts and refuses.
  "vscode/migration-plans.md": 720,
  // Raised for the C8 adapter's retry of an incident where a profile writes (#842 S4), and for its
  // variable change there and its cancel no panel offers (#842 S9 and S8).
  "vscode/architecture.md": 560,
  // Every difference between the MCP cockpit and the webview, a row each: it grows with a
  // feature built on one side and shrinks with one that closes a row; a section a screen of the web
  // app takes says so above its rows (the engine overview, an instance and what is inside it).
  // 5590 since the engine overview's lead and the fleet's row show a cluster's verdict (#767, B6)
  // and the badge scheme names the incidents an engine left undivided (#767, B1); 5620 since the
  // chat's overview reads a cluster and what of it stays on boards (#767, C2), 5640 since its
  // incidents and the web app's incidents page do too, 5680 since its process does, with a row of
  // what a cluster's process shows and leaves out (#767, C4), 5730 since a cluster's instance and
  // its history do, its waits and its newest steps in their rows (#767, C5), 5810 since its
  // instance list reads a cluster, a row says how it lists one and the bar names the tenant it
  // reads (#767, C3), 5830 since a cause does and the process groups a cluster's incidents by
  // activity (#767, C7), 5840 since a board's two incident rows that would read alike name their
  // incident's short id (#838), 5850 since the chat and the web app list a cluster's jobs (#841,
  // J4), 5870 since a cluster's job-worker user task waits as a user task on every surface (#841,
  // U2), 5880 since a cluster's process counts its jobs without retries per activity (#841, J6),
  // 5930 since the web app's instance names a user task's key, creation and priority on both
  // dialects and the chat's instance of a cluster its key and priority in its waits (#841, U5), 5960
  // since the extension retries a cluster's incident where its profile writes (#842, S4), 6020
  // since the web app's incident screen spans engines and shows an engine's incidents and a cause
  // (#671, S7b), 6070 since the chat's cockpit retries a cluster's incident too and both offer it
  // on an incident of a job without retries alone, by c8-core's one rule, the extension also on a
  // called instance's incident where its caller lists it (#842, S6), 6170 since both change an
  // instance's own variable on a cluster that writes, a row naming how their changes differ (#842,
  // S9), 6220 since the chat cancels a cluster's root instance under admin, the C8 adapter answering
  // the cancel while the extension offers none there (#842, S8), 6250 since Camunda 7's process
  // flow counts each element's open user tasks too, a row of its own beside the cluster's (#941),
  // 6270 since the chat's cockpit adds, shows and removes an instance list's variable conditions,
  // the extension alone offering its dialog's other operators (#980).
  "vscode/parity.md": 6270,
  // The Orca plugin's pages (docs/orca/).
  // Raised for the variable change a cluster takes beside the retry (#842 S9).
  "orca/index.md": 310,
  "orca/installation.md": 270,
  // Raised for an oauth profile, which Pulse for Orca keeps for the CLI (#929).
  "orca/configuration.md": 580,
  "orca/usage.md": 430,
  "orca/architecture.md": 390,
  // The UI kit's pages (docs/kit/, a group and no client, K10 of #768): the packages a page of
  // your own takes, its three paths, what stays Pulse's, the voice rules for its words with the
  // template's catalogs and an English fallback, the kit surface with what its page half lists and
  // its two rules, the versions and when Claude Data fits better; the charts, their data from any
  // MCP server and a day's label from an instant, a value exact, a lower bound or unknown, the
  // units, the colours, the table behind a bar, line or sparkline and the gates a page's tests run;
  // 1290 since a bar or line chart marks targets and limits with their words, at least two dashes
  // of a line showing beside them, one on the zero line naming it (#768, slice 14); 1570 since the
  // heat grid takes its row of the table and a section, its bands with their bounds' words, a
  // duration's band by its figure, the hatch of an unknown value, a lower bound's open top band,
  // its keys, its dense cells, its skeleton's room and the red bands of a grid of incidents, mixed
  // from --danger, with their forced colours' mark (#768, K7); 1880 since the calendar takes its
  // row of the table and a section, its days as dates with an instant's date in the page's zone,
  // its weeks from the locale's first day, its table of a row per day, its keys, its narrow plot's
  // scrolling weeks and its year's limits (#768, K7); 2120 since a bar chart stacks the disjoint
  // parts of one whole the page names, each stack as tall as its whole, an incident series a bar
  // beside the stack, says the whole exact, at least or unknown, refuses a stack of another unit
  // or below zero, names the room its gap needs, pointing a year of days to a heat grid or the
  // calendar, and the width below which forced colours lose the second part's hollow (#768,
  // slice 15); 2480 since bar and line charts stand as small multiples in a group, its charts of
  // one unit on one value axis, formats that write alike on one, their points joined by key on one
  // time axis, a day one chart lacks unknown there, a chart whose points join no order with the
  // earlier charts' drawn as alone so no read fails it there, a key twice refused, every plot
  // below the tallest legend in columns, counts and a duration as two charts, a chart counted once
  // drawn, nothing added up, a group of one as the chart alone also when a read reorders it, each
  // chart named by a heading in an example, and a chart's domain, never above zero at its foot
  // (#768, slice 16); 2660 since a lower bound shows on the plot as an arrow up from its bar (from
  // under the end of one below zero too narrow or short to hold it), its stack's whole, its line's
  // point or a heat cell with room for it, none on a bar narrower than 11 px, the arrow with its
  // ground and half a pixel, so none overhangs its bar, in the foreground on its ground and its
  // forced colours' grey, cut out of a filled bar or a strong band's cell with a pixel of it all
  // around, with no legend entry and none on a meter row, and every plot of a group keeps the room
  // any of them keeps under it for the arrows (#768, slice 17); 2740 since the page's own alarm is
  // a chart's one red series, on a meter's row too, never beside incidents and never amber, a bar
  // beside a stack, and the red bands of a grid and a calendar of its counts, by owner decision
  // (#768, slice 6, K3); the index 1190 since the template's
  // connector page holds the English fallback its words described, 1210 since its kit surface
  // holds what a view of your own server mounts and reads with (#768, slice 18), 1270 since a
  // page names its own alarm on a count, a badge, a state and a chart, there always red and never
  // a tone (#768, slice 6, K3), 1320 since it names the tables of rows in groups, each head and
  // foot a row that opens nothing and takes no focus (#671, slice S3).
  // A page of your own server's data (#768, slice 8): before you start, each precondition with
  // its source, the supported audience among them, the nine steps from the clone to the `mcp`
  // declaration with the read's schema, and a pointer to when Claude Data fits better; 610 since
  // a page reads a second connector, its variables, gate, recording and declaration (slice 10),
  // beside the skill that builds such a page (slice 9); 630 since the tests hold each recorded
  // call to its recorded tool list and `pnpm record -- --check` to the server's now, whose
  // read-only mark nothing verifies (slice 11).
  "kit/index.md": 1320,
  "kit/charts.md": 2740,
  "kit/connectors.md": 630,
  // A view of your own server in the chat (#768, slice 18): on the starter's bundle, or as a finished
  // document of a server in any language mounted with mountView, the _meta of its tool, of the read
  // it calls on Refresh and of its resource, what such a document pays with its fonts, the build
  // with VIEW_BUNDLE_DEDUPE, its one script and stylesheet inlined, the view's data with
  // ViewDataState, what a view may not do and what stays Pulse's; 1040 since a destructive or bulk
  // write of the starter's registrar answers a plan that useConfirmedWrite shows before it writes.
  "kit/views.md": 1040,
}

/** A page's budget key: its path under docs/, so docs/index.md and docs/cli/index.md differ. */
const pageKey = (rel) => rel.slice("docs/".length)

/** The pages without a budget and the budgets without a page, both as keys. */
function budgetMismatch(pages, budgets) {
  const keys = pages.map(pageKey)
  return {
    unbudgeted: keys.filter((key) => !Object.hasOwn(budgets, key)).sort(),
    stale: Object.keys(budgets)
      .filter((key) => !keys.includes(key))
      .sort(),
  }
}

describe("docs page budgets", () => {
  it("every page in docs/ has a budget", () => {
    const { unbudgeted, stale } = budgetMismatch(docsPages, DOCS_BUDGETS)
    assert.deepEqual(
      [
        ...unbudgeted.map(
          (key) =>
            `docs/${key} has no word budget: add "${key}": <words> to DOCS_BUDGETS ` +
            "(keyed by the path under docs/)",
        ),
        ...stale.map(
          (key) => `DOCS_BUDGETS names ${key}, which is no page in docs/: drop the entry`,
        ),
      ],
      [],
    )
  })

  for (const [page, budget] of Object.entries(DOCS_BUDGETS)) {
    it(`${page} stays within ${budget} words, its words rounded up to the next ten`, () => {
      const words = contentWords(fs.readFileSync(path.join(REPO_ROOT, "docs", page), "utf8"))
      const finding = budgetFinding(page, words, budget)
      assert.ok(finding === undefined, finding)
    })
  }
})

describe("the root agent file's budget", () => {
  it("AGENTS.md stays within its words, since every session loads it whole", () => {
    const read = (rel) => fs.readFileSync(path.join(REPO_ROOT, rel), "utf8")
    const budget = JSON.parse(read(AGENT_BUDGET))["AGENTS.md"]
    const finding = agentBudgetFinding("AGENTS.md", contentWords(read("AGENTS.md")), budget)
    assert.ok(finding === undefined, finding)
  })
})

describe("what the guard reads", () => {
  for (const rel of [
    "README.md",
    "AGENTS.md",
    "docs/index.md",
    "docs/README.md",
    "docs/cli/index.md",
    "docs/vscode/getting-started.md",
    "packages/core/widget-shell/README.md",
    "packages/connectors/engine/engine-domain/README.md",
    "packages/connectors/engine/engine-domain/CLAUDE.md",
    "packages/connectors/engine/engine-domain/AGENTS.md",
    "apps/mcp-server/README.md",
    "apps/mcp-server/test-host/README.md",
    "apps/cli/README.md",
    "apps/cli/CLAUDE.md",
    "apps/vscode/AGENTS.md",
    "apps/vscode/CLAUDE.md",
    "apps/vscode/docs/adr/writes.md",
    "apps/vscode/MARKETPLACE.md",
    "apps/cli/skills/pulse-cli/SKILL.md",
    "apps/cli/skills/pulse-cli/commands/status.md",
    "apps/mcp-server/skills/pulse-artifact/SKILL.md",
    "apps/mcp-server/skills/pulse-artifact/references/recipes.md",
    "apps/mcp-server/skills/pulse-artifact/evals/process-dashboard/prompt.md",
    "apps/vscode/skills/pulse-boards/SKILL.md",
    ".claude/skills/create-board/SKILL.md",
    "templates/composed-server/.claude/skills/add-widget/SKILL.md",
    "templates/composed-server/README.md",
    "templates/composed-server/AGENTS.md",
    "templates/claude-artifact/README.md",
    "templates/claude-artifact/AGENTS.md",
  ]) {
    it(`reads ${rel}`, () => {
      assert.equal(isCheckedDoc(rel), true)
    })
  }

  for (const rel of [
    "CHANGELOG.md",
    "apps/cli/CHANGELOG.md",
    "packages/core/widget-shell/CHANGELOG.md",
    "docs/.vitepress/theme/README.md",
    "docs/node_modules/vitepress/README.md",
    "apps/vscode/node_modules/foo/README.md",
    "packages/core/widget-shell/node_modules/x/README.md",
    "packages/core/widget-shell/src/notes.md",
    "packages/connectors/engine/engine-connector/src/messages/GLOSSARY.md",
    ".claude/skills/create-board/rules/widgets.md",
    "templates/composed-server/server/README.md",
    "templates/claude-artifact/fixtures/README.md",
    "templates/claude-artifact/node_modules/@miragon/pulse-ui/README.md",
    "templates/fixtures/prebuilt-module/README.md",
    "playground/README.md",
    "TODOS.md",
    "apps/cli/README.txt",
  ]) {
    it(`leaves out ${rel}`, () => {
      assert.equal(isCheckedDoc(rel), false)
    })
  }

  it("checks the identifiers of the skills, the nested agent files and the artifact template's", () => {
    assert.deepEqual(
      identifierDocs([
        "AGENTS.md",
        "README.md",
        "templates/composed-server/AGENTS.md",
        "apps/vscode/AGENTS.md",
        "apps/vscode/CLAUDE.md",
        "apps/cli/README.md",
        "packages/connectors/engine/engine-domain/AGENTS.md",
        ".claude/skills/create-board/SKILL.md",
        "templates/composed-server/.claude/skills/add-widget/SKILL.md",
        "templates/claude-artifact/README.md",
        "templates/claude-artifact/AGENTS.md",
        "apps/cli/skills/pulse-cli/SKILL.md",
        "apps/mcp-server/skills/pulse-artifact/SKILL.md",
        "apps/mcp-server/skills/pulse-artifact/references/recipes.md",
        "apps/mcp-server/skills/pulse-artifact/evals/process-dashboard/prompt.md",
      ]),
      [
        ".claude/skills/create-board/SKILL.md",
        "templates/composed-server/.claude/skills/add-widget/SKILL.md",
        "apps/mcp-server/skills/pulse-artifact/SKILL.md",
        "apps/mcp-server/skills/pulse-artifact/references/recipes.md",
        "apps/vscode/AGENTS.md",
        "apps/vscode/CLAUDE.md",
        "packages/connectors/engine/engine-domain/AGENTS.md",
        "templates/claude-artifact/AGENTS.md",
      ],
    )
  })

  it("checks the identifiers of the agent files under apps/ and packages/, not the root's", () => {
    const nested = [
      "apps/cli/CLAUDE.md",
      "apps/vscode/AGENTS.md",
      "packages/connectors/engine/engine-domain/AGENTS.md",
      "packages/core/widget-shell/CLAUDE.md",
    ]
    assert.deepEqual(nested.filter(isNestedAgentFile), nested)
    assert.deepEqual(
      [
        "CLAUDE.md",
        "AGENTS.md",
        "templates/composed-server/AGENTS.md",
        "apps/cli/README.md",
        "apps/cli/skills/pulse-cli/SKILL.md",
      ].filter(isNestedAgentFile),
      [],
    )
  })

  it("keys a page by its path under docs/, so two index.md pages get two budgets", () => {
    const pages = ["docs/index.md", "docs/README.md", "docs/cli/index.md", "docs/cli/commands.md"]
    assert.deepEqual(pages.map(pageKey).sort(), [
      "README.md",
      "cli/commands.md",
      "cli/index.md",
      "index.md",
    ])
    assert.deepEqual(budgetMismatch(pages, { "index.md": 40, "README.md": 40 }), {
      unbudgeted: ["cli/commands.md", "cli/index.md"],
      stale: [],
    })
    assert.deepEqual(
      budgetMismatch(pages, {
        "index.md": 40,
        "README.md": 40,
        "cli/index.md": 40,
        "cli/commands.md": 60,
        "cli/gone.md": 20,
      }),
      { unbudgeted: [], stale: ["cli/gone.md"] },
    )
    // A budget key inherited from Object.prototype is no budget.
    assert.deepEqual(budgetMismatch(["docs/constructor"], {}).unbudgeted, ["constructor"])
    assert.equal(isDocsPage("docs/.vitepress/theme/notes.md"), false)
    assert.equal(isDocsPage("docs/cli/index.md"), true)
    assert.equal(isDocsPage("docs/package.json"), false)
  })

  describe("in a git checkout", () => {
    const roots = []
    afterEach(() => {
      for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
    })

    it("reads what git tracks or would add, never an ignored download or build output", () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-refs-"))
      roots.push(root)
      const files = {
        ".gitignore": ".vscode-test/\nout/\n",
        "README.md": "root",
        "apps/vscode/README.md": "extension",
        "apps/vscode/.vscode-test/extensions/git/README.md": "VS Code's own",
        "apps/vscode/out/README.md": "build output",
        "apps/vscode/CHANGELOG.md": "release notes",
        "apps/vscode/src/notes.md": "an ADR next to the code",
      }
      for (const [rel, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
        fs.writeFileSync(path.join(root, rel), text)
      }
      const env = Object.fromEntries(
        Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
      )
      execFileSync("git", ["init", "--quiet"], { cwd: root, env })
      assert.deepEqual(checkedDocs(root).sort(), [
        "README.md",
        "apps/vscode/README.md",
        "apps/vscode/src/notes.md",
      ])
    })
  })

  describe("the identifier check over a fixture tree", () => {
    const roots = []
    afterEach(() => {
      for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true })
    })

    it("reports an unknown name in a nested agent file, and takes its package's compiler options", () => {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "docs-idents-"))
      roots.push(root)
      const strict = "Strict TypeScript (`exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`)."
      const files = {
        "apps/vscode/AGENTS.md": `${strict}\nCall \`useNoSuchHook()\` and \`knownHook()\`.\n`,
        "apps/vscode/tsconfig.base.json":
          '{ "compilerOptions": { "exactOptionalPropertyTypes": true, // strict\n "noUncheckedIndexedAccess": true, } }',
        "apps/vscode/src/webview/tsconfig.json": '{ "compilerOptions": { "noEmitOnError": true } }',
        "apps/cli/CLAUDE.md": "Set `noEmitOnError` and `exactOptionalPropertyTypes`.\n",
        "apps/cli/tsconfig.json": '{ "compilerOptions": { "strict": true } }',
        // A download git ignores (a VS Code test install) names options of its own.
        ".gitignore": ".vscode-test/\n",
        "apps/cli/.vscode-test/ext/tsconfig.json":
          '{ "compilerOptions": { "noEmitOnError": true } }',
        ".claude/skills/x/SKILL.md": `${strict}\n`,
        "AGENTS.md": "Run `noSuchRootTool`.\n",
      }
      for (const [rel, text] of Object.entries(files)) {
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true })
        fs.writeFileSync(path.join(root, rel), text)
      }
      const env = Object.fromEntries(
        Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
      )
      execFileSync("git", ["init", "--quiet"], { cwd: root, env })
      const listed = listedFiles(root)
      const docs = identifierDocs(listed.filter(isCheckedDoc))
      assert.deepEqual(unknownIdentifiers(root, docs, new Set(["knownHook"]), listed), [
        // A skill keeps the plain corpus: a compiler option is no identifier of the code.
        ".claude/skills/x/SKILL.md:1 `exactOptionalPropertyTypes`",
        ".claude/skills/x/SKILL.md:1 `noUncheckedIndexedAccess`",
        // Another package's tsconfig is not this package's, and an ignored one counts for none.
        "apps/cli/CLAUDE.md:1 `noEmitOnError`",
        "apps/cli/CLAUDE.md:1 `exactOptionalPropertyTypes`",
        "apps/vscode/AGENTS.md:2 `useNoSuchHook()`",
      ])
    })
  })

  it("reads the repo's docs, READMEs, agent files and skills (the scanner is not blind)", () => {
    for (const doc of [
      "README.md",
      "AGENTS.md",
      "docs/index.md",
      "packages/core/widget-shell/README.md",
      "apps/mcp-server/README.md",
      "apps/mcp-server/test-host/README.md",
      "templates/composed-server/AGENTS.md",
      "templates/claude-artifact/README.md",
      "templates/claude-artifact/AGENTS.md",
      "apps/vscode/skills/pulse-boards/SKILL.md",
      "templates/composed-server/.claude/skills/setup-server/SKILL.md",
    ]) {
      assert.ok(docFiles.includes(doc), doc)
    }
    assert.ok(docFiles.length >= 28)
    // Every skill by name: the scanner reads each one, not just enough of them.
    assert.deepEqual([...skillFiles].sort(), [
      "apps/mcp-server/skills/pulse-artifact/SKILL.md",
      "templates/composed-server/.claude/skills/add-widget/SKILL.md",
      "templates/composed-server/.claude/skills/create-module/SKILL.md",
      "templates/composed-server/.claude/skills/setup-server/SKILL.md",
    ])
    assert.ok(docsPages.map(pageKey).includes("index.md"))
  })
})
