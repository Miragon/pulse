// @ts-check
import { existsSync, readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { listedCallFindings, listedOf } from "./artifact-arguments.mjs"
import {
  connectorFindings,
  ownCallsOf,
  ownServerFindings,
  ownVariantsOf,
} from "./artifact-connector.mjs"
import { FIXTURES, pageConfigOf, TOOLS_FILE } from "./artifact-page.mjs"
import { shapeFindings, shapeOf } from "./artifact-shapes.mjs"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * The tools a Claude artifact on Pulse calls (templates/claude-artifact), read for
 * scripts/artifact-tools.test.mjs. The template builds a page of one of three variants (VARIANT of
 * templates/claude-artifact/src/page.config.ts): the process dashboard over the Camunda 7 tools
 * (`camunda7`), the process screen of an engine of every dialect (`camunda8`), or a page of a
 * server of your own (`connector`), whose tools scripts/artifact-connector.mjs holds in place of
 * the Pulse rules below (VARIANT_SERVER marks it `"own"`). Each variant's
 * tools are an array literal of VARIANT_TOOLS in that file, and a published artifact declares its
 * `mcp` capability with exactly the tools of its variant (PAGE_TOOLS), so a call to a tool it did
 * not declare fails; the live `pnpm dev` calls these alone too
 * (templates/claude-artifact/scripts/live-calls.ts). So each name is a tool the server registers
 * (the admin golden, scripts/tool-surface.mjs), a model tool (an app-only `*_data` feed serves the
 * server's own views, never a page), on the read-only floor (what the server runs without OAuth
 * and every toolset holds; a `camunda8` page's tool also on that of a server of clusters alone)
 * and no view tool (`engine_open_cockpit`'s result is a view a host renders, not data). Each
 * recorded load (templates/claude-artifact/fixtures/*.json) names its variant (none: `camunda7`,
 * recorded before the variants), calls only that variant's tools and, with the other loads of it,
 * every one of them, so a declaration is what a load calls, no more. ESLint and tool-name-refs
 * skip templates/: this guard holds the names.
 *
 * The template's tests replay those recordings, so this guard also holds each recorded answer to
 * its tool's output golden (its kind's, where an argument decides the form: KIND_GOLDENS;
 * scripts/artifact-shapes.mjs) and its arguments to its input schema as the read-only golden lists
 * the tool, by the rule a copy's tests hold its recordings to (scripts/artifact-arguments.mjs,
 * which reads widget-shell's built `./testing`, so `pnpm build` runs first), or a published page
 * breaks; so too
 * the loads of other processes scripts/test-template.sh records a copy from
 * (templates/fixtures/claude-artifact/*.json). What page.config.ts declares, its key among it, is
 * read and held by scripts/artifact-page.mjs.
 */

export { FIXTURES, pageConfigOf, TOOLS_FILE } from "./artifact-page.mjs"

const TEMPLATE = "templates/claude-artifact"
/** The recorded loads of other processes, from which scripts/test-template.sh records a copy. */
export const OTHER_FIXTURES = "templates/fixtures/claude-artifact"
const READ_ONLY_GOLDEN = "apps/mcp-server/test/__golden__/tools-read-only.json"
/**
 * The floors a variant's tools are held to beside the read-only floor above (a server of Camunda 7
 * engines): the process screen is the page of a Camunda 8 cluster, so each of its tools is also
 * one a server of clusters alone runs without OAuth, or the page's call fails on a cluster though
 * a load recorded on a Camunda 7 engine passes.
 */
const VARIANT_FLOORS = {
  camunda8: {
    golden: "apps/mcp-server/test/__golden__/tools-c8-read-only.json",
    server: "a server of Camunda 8 clusters",
  },
}
/** A recording made before the template had variants is one of the dashboard's. */
const DEFAULT_VARIANT = "camunda7"

/** A tool whose result a host renders as a view (`showToolBinding` stamps its resource). */
const isViewTool = (tool) => typeof tool?._meta?.ui?.resourceUri === "string"

/**
 * Each variant's further floor (VARIANT_FLOORS) with the names its golden lists, for
 * pageToolFindings' `floors`.
 */
export function variantFloors() {
  return Object.fromEntries(
    Object.entries(VARIANT_FLOORS).map(([name, { golden, server }]) => {
      const tools = JSON.parse(readFileSync(path.join(REPO_ROOT, golden), "utf8"))
      return [name, { golden, server, names: new Set(tools.map((tool) => tool.name)) }]
    }),
  )
}

/** A tool of the server that `floor` (a variant's VARIANT_FLOORS entry) lacks, as a finding. */
function floorFindings(at, tools, known, floor) {
  if (floor === undefined) return []
  return tools
    .filter((tool) => known.has(tool) && !floor.names.has(tool))
    .map(
      (tool) =>
        `${at}: ${tool} is not on the read-only floor of ${floor.server} (${floor.golden}), so ` +
        "the page's call fails on a cluster",
    )
}

/**
 * What is wrong with one variant's `tools` against the server's side, one line each, each at `at`
 * (the variant's entry of VARIANT_TOOLS, or a Pulse connector's of CONNECTORS).
 */
function variantToolFindings(
  name,
  tools,
  { known, appOnly, readOnly, floors },
  at = `${TOOLS_FILE}: VARIANT_TOOLS.${name}`,
) {
  const findings = []
  const seen = new Set()
  for (const tool of tools) {
    if (seen.has(tool)) findings.push(`${at} names ${tool} twice`)
    seen.add(tool)
    if (!known.has(tool)) {
      findings.push(`${at}: ${tool} is no tool of the server (the admin golden)`)
    } else if (appOnly.has(tool)) {
      findings.push(
        `${at}: ${tool} is an app-only feed of the server's own views; a page calls model tools`,
      )
    } else if (isViewTool(known.get(tool))) {
      findings.push(`${at}: ${tool} is a view tool, whose result a host renders; a page reads data`)
    } else if (!readOnly.has(tool)) {
      findings.push(
        `${at}: ${tool} is not on the read-only floor, so a server without OAuth, or a ` +
          "toolset without it, refuses the page's call",
      )
    }
  }
  return [...findings, ...floorFindings(at, [...seen], known, floors[name])]
}

/**
 * What is wrong with `variants` (VARIANT_TOOLS' entries) and `variant` (VARIANT) against the
 * server's `surface` (the admin golden's tools), its `appOnly` feeds, its `readOnly` floor (names)
 * and a variant's further floor (`floors`, variantFloors()), and with `recordings`
 * (`{ file, variant, calls }[]`, `calls` the recorded `{ tool }`s or not an array), one line each.
 * A variant `servers` (VARIANT_SERVER's entries) marks `"own"` reads a server of your own: its
 * tools and its loads are held to scripts/artifact-connector.mjs' rules, the stand-in's `listed`
 * tools among them, never to Pulse's floor; a variant `servers` leaves out is Pulse's. These hold
 * a recording's calls of the page's own connector; its calls of another, and CONNECTORS
 * (`connectors`), are held a connector at a time (`connectorFindings`), the page's own recording
 * (`pageKey`'s) calling every tool of each.
 */
export function pageToolFindings({
  variants,
  variant,
  surface,
  appOnly,
  readOnly,
  floors = {},
  recordings: all,
  servers = /** @type {Record<string, string>} */ ({}),
  listed = /** @type {{ name: string, annotations?: { readOnlyHint?: boolean } }[]} */ ([]),
  connectors = /** @type {Record<string, import("./artifact-connector.mjs").DeclaredConnector> | undefined} */ (
    undefined
  ),
  pageKey = /** @type {string | undefined} */ (undefined),
}) {
  const known = new Map(surface.map((tool) => [tool.name, tool]))
  const own = ownVariantsOf(servers)
  const side = { known, appOnly, readOnly, floors }
  const recordings = all.map(ownCallsOf)
  const pulse = Object.fromEntries(Object.entries(variants).filter(([name]) => !own.has(name)))
  const findings = Object.entries(pulse).flatMap(([name, tools]) =>
    variantToolFindings(name, tools, side),
  )
  if (!Object.hasOwn(variants, variant)) {
    findings.push(`${TOOLS_FILE}: VARIANT is ${variant}, which VARIANT_TOOLS does not name`)
  }
  const ofOwn = (each) => own.has(each.variant ?? DEFAULT_VARIANT)
  const called = new Map(Object.keys(variants).map((name) => [name, new Set()]))
  for (const recording of recordings.filter((each) => !ofOwn(each))) {
    findings.push(...recordingFindings(recording, pulse, called))
  }
  for (const [name, tools] of Object.entries(pulse)) {
    findings.push(...coverageFindings(name, tools, recordings, called.get(name)))
  }
  const pulseNames = new Set(known.keys())
  const ofOwnServers = { own, variants, recordings, pulseNames, listed }
  const ofConnectors = { connectors, pageKey, recordings: all, pulseNames, side }
  return [...findings, ...ownServerFindings(ofOwnServers), ...connectorsFindings(ofConnectors)]
}

/**
 * What is wrong with CONNECTORS (`connectors`) and the recordings' calls of a connector beside
 * the page's own (artifact-connector.mjs' connectorFindings), a Pulse connector's tools held to
 * the read-only floor (`side`) as a variant's, the page's own recording `pageKey`'s.
 */
function connectorsFindings({ connectors, pageKey, recordings, pulseNames, side }) {
  const pageFile = pageKey === undefined ? undefined : `${FIXTURES}/${pageKey}.json`
  const pulseFindings = (id, tools) =>
    variantToolFindings(id, tools, { ...side, floors: {} }, `${TOOLS_FILE}: CONNECTORS.${id}`)
  return connectorFindings({ connectors, recordings, pageFile, pulseNames, pulseFindings })
}

/** What is wrong with one recording against its variant's tools; its calls join `called`. */
function recordingFindings({ file, variant = DEFAULT_VARIANT, calls }, variants, called) {
  if (!Array.isArray(calls)) {
    return [`${file}: no calls array of the recorded { tool, arguments, result }`]
  }
  const tools = called.get(variant)
  if (tools === undefined) {
    return [`${file}: records the ${variant} page, which VARIANT_TOOLS does not name`]
  }
  const findings = []
  for (const tool of new Set(calls.map((call) => call?.tool))) {
    tools.add(tool)
    if (!variants[variant].includes(tool)) {
      findings.push(
        `${file}: the recorded load calls ${tool}, which VARIANT_TOOLS.${variant} leaves ` +
          "out, so the published page's call fails",
      )
    }
  }
  return findings
}

/** A variant without a recorded load, and each tool of it no load of it calls. */
function coverageFindings(name, tools, recordings, called = new Set()) {
  if (!recordings.some((each) => (each.variant ?? DEFAULT_VARIANT) === name)) {
    return [`${FIXTURES}: no recorded load of the ${name} page shows what a load calls`]
  }
  return tools
    .filter((tool) => !called.has(tool))
    .map(
      (tool) =>
        `${TOOLS_FILE}: VARIANT_TOOLS.${name} declares ${tool}, which no recorded load of the ` +
        `${name} page calls: drop it, or record a load that calls it`,
    )
}

/**
 * The recorded loads of the template at `root`,
 * `{ file, variant, page, server, connectors, calls }` per fixtures/*.json (`page` the one a
 * recording names, by its process in one made before the keys; `server` whose server its variant
 * reads, VARIANT_SERVER's `"pulse"` or `"own"`, Pulse's where it names none; `connectors` whose
 * server each connector of CONNECTORS beside the page's own is, by its name, which a call that
 * names it went to), and those of other processes a copy records from.
 */
export function recordingsOf(root) {
  const config = pageConfigOf(readFileSync(path.join(root, TOOLS_FILE), "utf8"))
  const { servers = {} } = config
  const connectors = Object.fromEntries(
    Object.values(config.connectors ?? {}).flatMap(({ name, server }) =>
      name === undefined ? [] : [[name, server ?? "own"]],
    ),
  )
  return [FIXTURES, OTHER_FIXTURES].flatMap((fixtures) => {
    const dir = path.join(root, fixtures)
    if (!existsSync(dir)) return []
    return readdirSync(dir)
      .filter((name) => name.endsWith(".json"))
      .sort()
      .map((name) => {
        const file = `${fixtures}/${name}`
        const recording = JSON.parse(readFileSync(path.join(root, file), "utf8"))
        const { variant = DEFAULT_VARIANT, page = recording.process, calls } = recording
        const server = servers[variant] ?? "pulse"
        return { file, variant, page, server, connectors, calls }
      })
  })
}

// The recorded answers and arguments against the server's goldens.
/** The server's output goldens, recorded in another world, so an answer is held to their shape. */
export const OUTPUT_GOLDENS = "apps/mcp-server/test/__golden__/outputs"
/** The page tools no output golden pins, each with why; an entry whose tool has one fails. */
const WITHOUT_OUTPUT_GOLDEN = {}
/** Objects keyed by data (end event ids), held under `*`; an entry needs a map on both sides. */
/** @type {Record<string, string[]>} */
const DATA_KEYED_MAPS = { engine_process_stats: ["buckets[].endedAt"] }
/**
 * The tools whose answer's form follows an argument: each value's output goldens, each by its
 * name after the tool's (`<tool>-<name>`; the value `bare` under the tool's own name, a value
 * without goldens of its own under `<tool>-<value>`), so a page's list is held to the lists'
 * golden, never to the process screen's. A value whose answers take more than one shape names each
 * golden, and their shapes join: one version's instance list names its version, the whole engine's
 * each row's (#767); the whole engine's incident list holds the processes beside its rows, one
 * version's names its version and holds none, a process's narrowed by its filters names its
 * process and holds none (#841 M5); an instance screen on Camunda 7 and on a cluster, each with the
 * keys its engine reads (#841 U5); a task list's scope by what it narrows to, the whole engine, a
 * process or a version at an element, or an instance, and a cluster's whole list with what a
 * Camunda 7 list's goldens lack, its count's lower bound, its part and a row's due and follow-up
 * dates (#841 U6); a cause list's, the whole Camunda 7 engine's with what it leaves unread, a
 * cause's with its count at its element and its rows, and a cluster's (#671 S5).
 */
const KIND_GOLDENS = {
  engine_get_screen: {
    argument: "screen",
    bare: "process",
    goldens: {
      instances: ["instances", "instances-engine"],
      find: ["find"],
      incidents: ["incidents", "incidents-version", "incidents-filtered"],
      jobs: ["jobs", "jobs-process", "jobs-version"],
      tasks: ["tasks", "tasks-process", "tasks-version", "tasks-instance", "tasks-c8"],
      instance: ["instance", "instance-c8"],
      causes: ["causes", "causes-cause", "causes-c8"],
    },
  },
}

/**
 * The output goldens a recorded call of `tool` with `args` is held to: its kind's, else its tool's
 * (a call without its kind too, which its input schema refuses).
 */
export function goldenNamesOf(tool, args) {
  const kinds = KIND_GOLDENS[tool]
  const kind = kinds === undefined ? undefined : args?.[kinds.argument]
  if (kind === undefined || kind === kinds?.bare) return [tool]
  return (kinds.goldens[kind] ?? [kind]).map((name) => `${tool}-${name}`)
}

/** Each golden KIND_GOLDENS names that `goldens` (repoSide's) lacks, as a finding. */
export function kindGoldenFindings(goldens) {
  return Object.entries(KIND_GOLDENS)
    .flatMap(([tool, kinds]) =>
      Object.values(kinds.goldens)
        .flat()
        .map((name) => `${tool}-${name}`),
    )
    .filter((name) => !goldens.has(name))
    .map((name) => `KIND_GOLDENS names ${name}, which ${OUTPUT_GOLDENS} lacks`)
}

/** Where each variant's reads live and the server its recordings are made against. */
const RECORDED_AGAINST = {
  camunda7: { reads: "process-dashboard.ts", server: "pnpm play" },
  camunda8: {
    reads: "process-screen.ts",
    server: "a Pulse MCP server over c8:up (VARIANT camunda8)",
  },
}

/**
 * The remedies: an answer or input changed on purpose (golden:update), so the page follows and the
 * recording is recorded again, the template's own in its place, one of another process there and
 * moved.
 */
function followOf({ file, variant = DEFAULT_VARIANT }) {
  const { reads, server } = RECORDED_AGAINST[variant] ?? RECORDED_AGAINST[DEFAULT_VARIANT]
  const adapt = `adapt ${TEMPLATE}/src/data/${reads}, then`
  if (!file.startsWith(`${OTHER_FIXTURES}/`)) return `${adapt} pnpm record there against ${server}`
  const key = path.basename(file, ".json")
  return (
    `${adapt} pnpm record -- --page ${key} there against ${server} and move its ` +
    `fixtures/${key}.json to ${OTHER_FIXTURES}/`
  )
}
export const callRemedyOf = (recording) =>
  `the server refuses this call of a published page: ${followOf(recording)}`
export const answerRemedyOf = (recording) =>
  `a published page reading it breaks: ${followOf(recording)}, or add the case the recording ` +
  "shows to the golden's world (apps/mcp-server/test/engine-goldens)"

/**
 * Whether `call` of `recording` went to a Pulse server: the page's own call where the recording's
 * variant reads Pulse (`server`), one that names a connector where CONNECTORS marks that one
 * `"pulse"` (recordingsOf's `connectors`).
 */
const toPulse = (recording, call) =>
  call?.connector === undefined
    ? recording.server !== "own"
    : recording.connectors?.[call.connector] === "pulse"

/**
 * The recorded calls against the server's side; a tool off the floor is pageToolFindings'. A call
 * of a server of your own (`server` "own", recordingsOf's, or a connector CONNECTORS marks so)
 * answers no Pulse tool, so no golden of Pulse's holds it.
 */
export function recordedFindings(recordings, side = repoSide()) {
  const recordedMaps = new Set()
  const findings = recordings
    .filter((each) => Array.isArray(each.calls))
    .flatMap((recording) =>
      recording.calls
        .filter((call) => toPulse(recording, call))
        .flatMap((call) => callFindings(recording, call, side, recordedMaps)),
    )
  return [...findings, ...sideFindings(side, recordedMaps)]
}

/**
 * What one recorded call breaks: its arguments of its input schema, its answer of its output
 * golden's shape, or an answer nothing holds; the data-keyed maps its answer holds join
 * `recordedMaps`.
 */
function callFindings(recording, call, { goldens, tools, withoutGolden, dataMaps }, recordedMaps) {
  const { file } = recording
  const { tool, arguments: args, result } = call
  const argLines = listedCallFindings(call, tools.get(tool))
  const findings = argLines.map((line) => `${file}: ${tool} ${line}; ${callRemedyOf(recording)}`)
  const names = goldenNamesOf(tool, args)
  const missing = names.find((name) => !goldens.has(name))
  if (missing !== undefined) {
    if (!Object.hasOwn(withoutGolden, tool)) {
      findings.push(
        `${file}: ${tool} has no output golden (${OUTPUT_GOLDENS}/${missing}.json) and ` +
          "WITHOUT_OUTPUT_GOLDEN does not name it, so nothing holds its answer to the server's",
      )
    }
    return findings
  }
  if (result?.structuredContent === undefined) return findings
  const maps = dataMaps[tool] ?? []
  const shape = shapeOf(result.structuredContent, maps)
  maps.filter((at) => shape.get(at)?.has("object")).forEach((at) => recordedMaps.add(tool + at))
  const remedy = answerRemedyOf(recording)
  const golden = new Map()
  for (const name of names) shapeOf(goldens.get(name), maps, "", golden)
  const lines = shapeFindings(shape, golden)
  return [...findings, ...lines.map((line) => `${file}: ${tool}'s answer ${line}; ${remedy}`)]
}

/** What the server's side lists for nothing: a golden's tool excused, a map no answer holds. */
function sideFindings({ goldens, withoutGolden, dataMaps }, recordedMaps) {
  const findings = Object.keys(withoutGolden)
    .filter((tool) => goldens.has(tool))
    .map((tool) => `WITHOUT_OUTPUT_GOLDEN names ${tool}, which has an output golden: drop it`)
  for (const [tool, maps] of Object.entries(dataMaps)) {
    const golden = shapeOf(goldens.get(tool), maps)
    for (const at of maps) {
      const listed = `DATA_KEYED_MAPS lists ${tool} ${at}, where`
      if (!golden.get(at)?.has("object")) findings.push(`${listed} its output golden holds no map`)
      if (!recordedMaps.has(tool + at)) findings.push(`${listed} no recorded answer holds a map`)
    }
  }
  return findings
}

/**
 * A golden's answer as a page reads it: its `structuredContent`, else the JSON its text holds (a
 * tool without an output schema answers in its text alone).
 */
function answerOf(result) {
  if (result?.structuredContent !== undefined) return result.structuredContent
  const lines = result?.content?.[0]?.textLines
  return Array.isArray(lines) ? JSON.parse(lines.join("\n")) : undefined
}

/**
 * The server's side: its output goldens' answers and its read-only tools as listed
 * (artifact-arguments.mjs' `listedOf`), by tool.
 */
export function repoSide() {
  const read = (file) => JSON.parse(readFileSync(path.join(REPO_ROOT, file), "utf8"))
  const tools = readdirSync(path.join(REPO_ROOT, OUTPUT_GOLDENS))
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length))
  return {
    goldens: new Map(
      tools.map((tool) => [tool, answerOf(read(`${OUTPUT_GOLDENS}/${tool}.json`).result)]),
    ),
    tools: new Map(read(READ_ONLY_GOLDEN).map((tool) => [tool.name, listedOf(tool)])),
    withoutGolden: WITHOUT_OUTPUT_GOLDEN,
    dataMaps: DATA_KEYED_MAPS,
  }
}
