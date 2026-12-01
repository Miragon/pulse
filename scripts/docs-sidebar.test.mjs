// @ts-check
import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * The docs site's one sidebar (docs/.vitepress/config.ts) leads to every page in docs/, so a page
 * a group misses is not one only a link elsewhere reaches, as the UI kit's pages (docs/kit/, #768)
 * would have been. Outside it stand the site's home, the index for GitHub and the architecture
 * decisions their folder's index lists (OUTSIDE).
 */

/** The pages the sidebar leaves out by design, by their path under docs/, each with its reason. */
const OUTSIDE = {
  "index.md": "the site's home, a landing page without the sidebar",
  "README.md": "the index for reading the pages on GitHub, which the site excludes",
}

/** An architecture decision, `<folder>/adr/<number>-<name>.md`: its folder's ADR index lists it. */
const DECISION = /^(?<folder>(?:[^/]+\/)*adr\/)\d{3}-[a-z0-9-]+\.md$/

/** A page's address on the site: `kit/index.md` is `/kit/`, `kit/charts.md` `/kit/charts`. */
const routeOf = (page) => `/${page.replace(/(?:^|(?<=\/))index\.md$/, "").replace(/\.md$/, "")}`

/** The addresses of the site's own pages the sidebar links (the nav above it left out). */
const sidebarLinks = (config) =>
  [...config.slice(config.indexOf("sidebar:")).matchAll(/link: "(\/[^"]*)"/g)].map(
    (match) => match[1] ?? "",
  )

/**
 * What is wrong between the sidebar of `config` and the `pages` (their paths under docs/): a page
 * it misses that OUTSIDE does not name and no decision index the sidebar links lists
 * (`readPage(page)` reads one), and a link to no page.
 * @param {string} config
 * @param {readonly string[]} pages
 * @param {(page: string) => string} readPage
 * @returns {string[]}
 */
function sidebarFindings(config, pages, readPage) {
  const links = new Set(sidebarLinks(config))
  const listedDecision = (page) => {
    const folder = DECISION.exec(page)?.groups?.folder
    if (folder === undefined || !links.has(routeOf(`${folder}index.md`))) return false
    return readPage(`${folder}index.md`).includes(`](${path.posix.basename(page)})`)
  }
  const missed = pages
    .filter((page) => !links.has(routeOf(page)) && !Object.hasOwn(OUTSIDE, page))
    .filter((page) => !listedDecision(page))
    .map((page) => `docs/${page} is in no group of the sidebar: add it to its group`)
  const routes = new Set(pages.map(routeOf))
  const stale = [...links]
    .filter((link) => !routes.has(link))
    .map((link) => `the sidebar links ${link}, which is no page in docs/: drop the link`)
  return [...missed, ...stale]
}

/** The pages in docs/ git tracks or would add, by their path under docs/ (no VitePress files). */
function docsPages() {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  )
  return execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
    cwd: path.join(REPO_ROOT, "docs"),
    env,
    encoding: "utf8",
  })
    .split("\0")
    .filter((rel) => rel.endsWith(".md") && !rel.split("/").includes(".vitepress"))
    .filter((rel) => fs.existsSync(path.join(REPO_ROOT, "docs", rel)))
}

const readDocsPage = (page) => fs.readFileSync(path.join(REPO_ROOT, "docs", page), "utf8")

describe("the docs site's sidebar", () => {
  it("leads to every page in docs/ and links no page that is gone", () => {
    const config = fs.readFileSync(path.join(REPO_ROOT, "docs/.vitepress/config.ts"), "utf8")
    assert.deepEqual(sidebarFindings(config, docsPages(), readDocsPage), [])
  })

  it("finds a page in no group, a decision its index does not list and a link to no page", () => {
    const config = `nav: [{ link: "/kit/" }], sidebar: [{ items: [
      { link: "/mcp/" }, { link: "/cli/adr/" }, { link: "/gone" } ] }]`
    const pages = [
      "index.md",
      "README.md",
      "mcp/index.md",
      "kit/index.md",
      "cli/adr/index.md",
      "cli/adr/001-listed.md",
      "cli/adr/002-unlisted.md",
    ]
    const read = () => "1. [Listed](001-listed.md)"
    assert.deepEqual(sidebarFindings(config, pages, read), [
      "docs/kit/index.md is in no group of the sidebar: add it to its group",
      "docs/cli/adr/002-unlisted.md is in no group of the sidebar: add it to its group",
      "the sidebar links /gone, which is no page in docs/: drop the link",
    ])
  })
})
