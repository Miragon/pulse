// @ts-check
import { readFileSync } from "node:fs"
import path from "node:path"
import { FIXTURES, TOOLS_FILE } from "./artifact-page.mjs"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * The tools of a Claude artifact's variant that reads a server of your own
 * (templates/claude-artifact, a variant VARIANT_SERVER of src/page.config.ts marks `"own"`: the
 * `connector` variant), read for scripts/artifact-tools.mjs. A Pulse variant's tools are held to
 * the Pulse MCP server's read-only floor; an own variant's tools are no Pulse server's, so they
 * are held to three rules of their own instead:
 *
 * - No tool is named as a Pulse tool is: none the server registers (the admin golden) and none
 *   with the engine module's prefix, `engine_`, so a page never calls Pulse where it meant your
 *   server, and a copy's declaration never mixes the two.
 * - Each recorded load of the variant calls exactly its tools: a published page declares its `mcp`
 *   capability with them (PAGE_TOOLS), so the declaration is what one load calls, no more and no
 *   less.
 * - The template's stand-in of that server (test/support-desk.ts, which serves the listing
 *   OWN_SERVER_LISTING) lists each tool read-only (`readOnlyHint: true`), as the recorder asks of
 *   a real one before it records a page: a page writes nothing.
 *
 * No output golden holds such a tool's answer, since no Pulse server answers it: the template's
 * own tests read its recording through the page's schemas.
 */

/** The listing of the template's stand-in for a server of your own: its tools as it lists them. */
export const OWN_SERVER_LISTING = "templates/claude-artifact/test/support-desk.tools.json"

/** The prefix of the engine module's tools, which no tool of your own server takes. */
const PULSE_PREFIX = "engine_"

/** The variants `servers` (VARIANT_SERVER's entries) marks as reading a server of your own. */
export function ownVariantsOf(servers = {}) {
  return new Set(
    Object.entries(servers)
      .filter(([, server]) => server === "own")
      .map(([variant]) => variant),
  )
}

/** The tools the template's stand-in lists, `{ name, annotations }` each, at `root`. */
export function ownServerListing(root = REPO_ROOT) {
  return JSON.parse(readFileSync(path.join(root, OWN_SERVER_LISTING), "utf8"))
}

/** One tool's names against Pulse's (`pulseNames`) and the stand-in's listing (`listed`). */
function toolFindings(at, tool, { pulseNames, listed }) {
  const findings = []
  if (pulseNames.has(tool) || tool.startsWith(PULSE_PREFIX)) {
    findings.push(
      `${at}: ${tool} is named as a Pulse tool is, so a page would call Pulse where it means ` +
        "your server: name your server's tools as it lists them",
    )
  }
  const entry = listed.find((each) => each?.name === tool)
  if (entry === undefined) {
    findings.push(`${at}: ${tool} is no tool the stand-in lists (${OWN_SERVER_LISTING})`)
  } else if (entry.annotations?.readOnlyHint !== true) {
    findings.push(
      `${at}: ${OWN_SERVER_LISTING} lists ${tool} without readOnlyHint: true, which the ` +
        "recorder refuses: a page calls only tools that read",
    )
  }
  return findings
}

/** One recorded load of the variant against its tools: a call beyond them, a tool it skips. */
function loadFindings(name, tools, { file, calls }) {
  if (!Array.isArray(calls))
    return [`${file}: no calls array of the recorded { tool, arguments, result }`]
  const called = new Set(calls.map((call) => call?.tool))
  const beyond = [...called].filter((tool) => !tools.includes(tool))
  const skipped = tools.filter((tool) => !called.has(tool))
  return [
    ...beyond.map(
      (tool) =>
        `${file}: the recorded load calls ${tool}, which VARIANT_TOOLS.${name} leaves out, so ` +
        "the published page's call fails",
    ),
    ...skipped.map(
      (tool) =>
        `${file}: the recorded load never calls ${tool} of VARIANT_TOOLS.${name}: a load calls ` +
        "every tool its page declares, so drop it, or record the load again",
    ),
  ]
}

/**
 * What is wrong with own variant `name`'s `tools` (VARIANT_TOOLS' entry) against Pulse's tool
 * names (`pulseNames`, a Set), the stand-in's `listed` tools and the recorded loads of the variant
 * (`recordings`, `{ file, calls }[]`), one line each.
 */
export function ownVariantFindings({ name, tools, pulseNames, listed, recordings }) {
  const at = `${TOOLS_FILE}: VARIANT_TOOLS.${name}`
  const findings = []
  if (tools.length === 0) findings.push(`${at} is empty: the page calls no tool of your server`)
  const seen = new Set()
  for (const tool of tools) {
    if (seen.has(tool)) findings.push(`${at} names ${tool} twice`)
    seen.add(tool)
    findings.push(...toolFindings(at, tool, { pulseNames, listed }))
  }
  if (recordings.length === 0) {
    findings.push(`${FIXTURES}: no recorded load of the ${name} page shows what a load calls`)
  }
  return [...findings, ...recordings.flatMap((recording) => loadFindings(name, tools, recording))]
}
