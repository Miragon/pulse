// @ts-check
import { readFileSync } from "node:fs"
import path from "node:path"
import { listedCallFindings } from "./artifact-arguments.mjs"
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
 *   OWN_SERVER_LISTING) lists each tool, and each recorded call of the variant takes its tool as
 *   the stand-in lists it, by widget-shell's `toolCallFindings` (scripts/artifact-arguments.mjs),
 *   the rule a copy's tests hold its recordings to: marked read-only (`readOnlyHint: true`), as the
 *   recorder asks of a real server before it records a page, since a page writes nothing; its
 *   arguments as the input schema takes them and its answer as the output schema does, on that
 *   rule's subset of JSON Schema.
 *
 * No output golden holds such a tool's answer, since no Pulse server answers it: the stand-in's
 * output schema does, and the template's own tests read its recording through the page's schemas.
 *
 * A page reads more connectors than its own where CONNECTORS of src/page.config.ts names them
 * beside `page`, each with its name, whose server it is and its tools, and a recording holds each
 * call of one under its name (`connector`). `connectorFindings` holds those to the same rules a
 * connector at a time: each entry declares a name of its own and its tools, a Pulse connector's
 * on Pulse's floor (artifact-tools.mjs), an own connector's named as no Pulse tool is; each call
 * of a recording names a connector CONNECTORS declares and one of its tools; and the page's own
 * recording calls every tool of each. The variant's rules above hold the page's own calls alone.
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

/** The tools the template's stand-in lists, as `tools/list` gives them, at `root`. */
export function ownServerListing(root = REPO_ROOT) {
  return JSON.parse(readFileSync(path.join(root, OWN_SERVER_LISTING), "utf8"))
}

/** A tool of your own server named as a Pulse tool is (`pulseNames`, the prefix), as a finding. */
function pulseNameFindings(at, tool, pulseNames) {
  if (!pulseNames.has(tool) && !tool.startsWith(PULSE_PREFIX)) return []
  return [
    `${at}: ${tool} is named as a Pulse tool is, so a page would call Pulse where it means ` +
      "your server: name your server's tools as it lists them",
  ]
}

/** One tool's names against Pulse's (`pulseNames`) and the stand-in's listing (`listed`). */
function toolFindings(at, tool, { pulseNames, listed }) {
  const findings = pulseNameFindings(at, tool, pulseNames)
  if (!listed.some((each) => each?.name === tool)) {
    findings.push(`${at}: ${tool} is no tool the stand-in lists (${OWN_SERVER_LISTING})`)
  }
  return findings
}

/**
 * What each call of a recorded load (`file`) of the variant's `tools` breaks of its tool as the
 * stand-in lists it (`listed`), by widget-shell's rule, once per load and line.
 */
function listingFindings(file, tools, calls, listed) {
  const lines = calls.flatMap((call) => {
    const entry = tools.includes(call?.tool)
      ? listed.find((each) => each?.name === call.tool)
      : undefined
    return listedCallFindings(call, entry).map(
      (line) =>
        `${file}: ${call.tool} ${line}, as ${OWN_SERVER_LISTING} lists it: correct the listing ` +
        "to what your server lists, or record the load again against the stand-in",
    )
  })
  return [...new Set(lines)]
}

/**
 * One recorded load of the variant against its tools: a call beyond them, a tool it skips, and a
 * call its tool as the stand-in lists it (`listed`) refuses.
 */
function loadFindings(name, tools, { file, calls }, listed) {
  if (!Array.isArray(calls))
    return [`${file}: no calls array of the recorded { tool, arguments, result }`]
  const called = new Set(calls.map((call) => call?.tool))
  const beyond = [...called].filter((tool) => !tools.includes(tool))
  const skipped = tools.filter((tool) => !called.has(tool))
  return [
    ...listingFindings(file, tools, calls, listed),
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
 * (`recordings`, `{ file, calls }[]`), each call held to its tool as `listed` lists it, one line
 * each. Throws where widget-shell is not built (scripts/artifact-arguments.mjs).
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
  const loads = recordings.flatMap((recording) => loadFindings(name, tools, recording, listed))
  return [...findings, ...loads]
}

/**
 * What is wrong with each variant of `variants` that `own` names (ownVariantsOf's), each against
 * its recorded loads among `recordings`, as ownVariantFindings says.
 */
export function ownServerFindings({ own, variants, recordings, pulseNames, listed }) {
  return [...own]
    .filter((name) => Object.hasOwn(variants, name))
    .flatMap((name) => {
      const loads = recordings.filter((each) => each.variant === name)
      const tools = variants[name]
      return ownVariantFindings({ name, tools, pulseNames, listed, recordings: loads })
    })
}

// The connectors a page reads beside its own (CONNECTORS).

/** The id of the page's own connector in CONNECTORS, which names CONNECTOR_NAME and PAGE_TOOLS. */
export const OWN_CONNECTOR = "page"

/**
 * @typedef {{ name?: string, server?: string, tools?: string[] }} DeclaredConnector
 * @typedef {{ file: string, calls?: unknown }} ConnectorRecording
 */

/** The calls of `recording` that name a connector, `{ tool, connector }` each. */
const connectorCallsOf = (recording) =>
  Array.isArray(recording.calls)
    ? recording.calls.filter((call) => typeof call?.connector === "string")
    : []

/**
 * `recording` with the page's own calls alone, those that name no connector: what its variant's
 * tools hold; a recording without its calls array stays as it is.
 * @template {ConnectorRecording} T
 * @param {T} recording
 * @returns {T}
 */
export function ownCallsOf(recording) {
  if (!Array.isArray(recording.calls)) return recording
  return { ...recording, calls: recording.calls.filter((call) => call?.connector === undefined) }
}

/**
 * What is wrong with one entry `id` of CONNECTORS beside the page's own, one line each: no name of
 * its own, a server neither Pulse's nor yours, no tool or one twice, and a tool its server's rules
 * refuse (`pulseFindings` for a Pulse connector's, artifact-tools.mjs' floor; an own one's named
 * as no Pulse tool is).
 */
function entryFindings(id, { name, server, tools }, { pulseNames, pulseFindings, names }) {
  const at = `${TOOLS_FILE}: CONNECTORS.${id}`
  const findings = []
  if (name === undefined) findings.push(`${at}: its name is no string literal`)
  else if (names.get(name) !== id)
    findings.push(`${at} names ${name}, as CONNECTORS.${names.get(name)} does`)
  if (server !== "pulse" && server !== "own") {
    findings.push(`${at}: its server is ${String(server)}, neither "pulse" nor "own"`)
  }
  if (tools === undefined || tools.length === 0) findings.push(`${at}: it names no tool`)
  const listed = tools ?? []
  // A Pulse connector's tools are held as a variant's are, a tool twice among them.
  if (server === "pulse") return [...findings, ...pulseFindings(id, listed)]
  const twice = listed.filter((tool, i) => listed.indexOf(tool) !== i)
  const pulseNamed =
    server === "own" ? listed.flatMap((tool) => pulseNameFindings(at, tool, pulseNames)) : []
  return [...findings, ...twice.map((tool) => `${at} names ${tool} twice`), ...pulseNamed]
}

/**
 * What is wrong with each recorded call of a connector beside the page's own: one CONNECTORS does
 * not name, or a tool its entry leaves out, so the published page's call fails.
 */
function callFindings(recording, byName) {
  return connectorCallsOf(recording).flatMap(({ tool, connector }) => {
    const entry = byName.get(connector)
    const call = `${recording.file}: the recorded load calls ${tool} on ${connector}, which`
    if (entry === undefined) {
      return [`${call} CONNECTORS does not name, so the published page's call fails`]
    }
    if ((entry.tools ?? []).includes(tool)) return []
    return [`${call} CONNECTORS.${entry.id} leaves out, so the published page's call fails`]
  })
}

/**
 * Each tool of a connector of `others` (CONNECTORS' entries beside the page's own) that the page's
 * own recording `page` never calls on it, as a finding: the page declares it, so a load calls it.
 */
function skippedFindings(page, others) {
  const called = new Set(
    connectorCallsOf(page).map(({ tool, connector }) => `${connector} ${tool}`),
  )
  return others.flatMap(([id, { name, tools = [] }]) =>
    tools
      .filter((tool) => !called.has(`${name} ${tool}`))
      .map(
        (tool) =>
          `${page.file}: the recorded load never calls ${tool} on ${String(name)} of ` +
          `CONNECTORS.${id}: a load calls every tool its page declares, so drop it, or record ` +
          "the load again",
      ),
  )
}

/**
 * What is wrong with CONNECTORS (`connectors`, pageConfigOf's, undefined where the file declares
 * none) and with the calls of `recordings` (`{ file, calls }[]`) that name a connector beside the
 * page's own, one line each: a declaration without the page's own (`page`), an entry
 * entryFindings refuses, a call callFindings refuses, and a tool of an entry the page's own
 * recording (`pageFile`, the one PAGE_KEY names) never calls on it.
 */
export function connectorFindings({ connectors, recordings, pageFile, pulseNames, pulseFindings }) {
  const findings = []
  if (connectors !== undefined && !Object.hasOwn(connectors, OWN_CONNECTOR)) {
    findings.push(`${TOOLS_FILE}: CONNECTORS names no ${OWN_CONNECTOR}, the page's own connector`)
  }
  const others = Object.entries(connectors ?? {}).filter(([id]) => id !== OWN_CONNECTOR)
  /** Each name with the first entry that declares it. */
  const names = new Map()
  for (const [id, { name }] of [...others].reverse()) names.set(name, id)
  const byName = new Map(others.map(([id, entry]) => [entry.name, { id, ...entry }]))
  const side = { pulseNames, pulseFindings, names }
  findings.push(...others.flatMap(([id, entry]) => entryFindings(id, entry, side)))
  findings.push(...recordings.flatMap((recording) => callFindings(recording, byName)))
  const page = recordings.find((each) => each.file === pageFile)
  if (page !== undefined) findings.push(...skippedFindings(page, others))
  return findings
}
