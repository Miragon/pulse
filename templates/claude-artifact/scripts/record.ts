// Records the fixtures of one page:
// `pnpm record [-- --page <key>] [--time-zone <zone>] [--keep-text] [--from <recording>]`
// (default: PAGE_KEY of src/page.config.ts, this machine's time zone; `--process <key>` is the
// name `--page` had before, on the engine variants a page's key being its process), or checks
// the page's recording against its servers now: `pnpm record -- --check [--page <key>]`.
//
// Connects to the page's MCP server, Pulse's or your own (MCP_URL, default
// http://localhost:8400/mcp, which `pnpm play` serves in the Pulse repo; MCP_TOKEN, when set, as
// its bearer token, and each MCP_HEADER_<NAME> as a header of its own, sent over https or to a
// loopback host only: scripts/credentials.ts), and to each other connector of CONNECTORS the page
// reads (MCP_URL_<ID>, MCP_TOKEN_<ID>, each MCP_HEADER_<ID>__<NAME>: scripts/connectors.ts),
// refuses to record a page that calls a tool a server does not mark read-only (the tools of each
// connector, PAGE_TOOLS on the page's own), runs every read the page of its variant makes
// (src/data/page-reads.ts: the dashboard's three calls, the process screen's two, or the
// `connector` page's one) in ONE run through widget-shell's page reader, the one the page reads
// through, with the clock fixed at the start and the days counted in the time zone, and writes
// fixtures/<key>.json in widget-shell's recording format (`recordToolCalls`): the variant, the
// time zone, the page it records (`page`, its key), the engine an answer of the page's own
// connector names (none on a server without engines), whether it kept free text (`keepText`,
// which test/fixtures.test.ts holds), what each server listed of the page's tools on it
// (`toolLists`: their schemas and annotations, which widget-shell's `recordingFindings` holds the
// calls to in test/fixtures.test.ts) and each call with its answer, kept as the variant's recorded
// reads say (the fields the page reads; free text replaced unless --keep-text; the diagram without
// what the engine runs or evaluates), a read that names the page's own connector recorded as the
// page's own (`ownConnectorCaller`) and one of another connector under that connector's name, kept
// as src/data/other-recorded-reads.ts says. Ids are per engine boot, so a recording is never joined
// with another; record the whole page again instead. A load whose numbers contradict each other
// (scripts/settled-load.ts: an engine still settling, read at moments apart) is refused and nothing
// written, and so is a load whose answers hold a credential's value of any connector
// (scripts/credential-mask.ts), naming each tool and field that holds one; no line printed holds
// one either.
// `--from fixtures/<key>.json` records the same reads from an earlier recording of the page's
// variant instead of a server, on its clock and zone, and keeps its tool lists (none where it held
// none): a recording made before the recorded reads changed keeps then only what the page reads
// now. A copy that still sets PROCESS_KEY, the name PAGE_KEY had before, records nothing until it
// renames it.
// `--check` connects to the same servers and holds fixtures/<key>.json to what each lists now
// (widget-shell's `recordingFindings` with `listed`): a tool a server no longer lists or no longer
// marks read-only, an argument its input schema no longer takes, a field its output schema no
// longer names. It calls no tool and writes nothing, and exits 1 on a finding: the one check of a
// committed recording against a server that changed since, which its tests cannot see.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { parseArgs } from "node:util"
import { recordingFindings } from "@miragon/pulse-widget-shell/testing"
import {
  createPageReader,
  playRecording,
  recordToolCalls,
  type RecordedToolCall,
  type RecordedToolList,
  type ToolCaller,
} from "@miragon/pulse-widget-shell/widgets"
import {
  ownConnectorCaller,
  pageKeyRefusal,
  pageOf,
  variantOf,
  type Fixture,
} from "../fixtures/fixture.ts"
import { variantReads } from "../src/data/page-reads.ts"
import * as config from "../src/page.config.ts"
import { VARIANT } from "../src/page.config.ts"
import { connectServers, ownConnectorOf, PAGE_CONNECTORS, recordedReadsOf } from "./connectors.ts"
import { credentialsOf } from "./credentials.ts"
import { PulseRefusal } from "./pulse-client.ts"
import { loadContradictions } from "./settled-load.ts"

const { values } = parseArgs({
  args: process.argv.slice(2).filter((arg) => arg !== "--"),
  options: {
    page: { type: "string" },
    process: { type: "string" },
    "time-zone": { type: "string" },
    "keep-text": { type: "boolean", default: false },
    from: { type: "string" },
    check: { type: "boolean", default: false },
  },
})

/**
 * The credentials of the environment, every connector's: `mask` keeps their values out of every
 * line the recorder prints, `heldIn` says where an answer the recording would keep holds one.
 */
const { mask, heldIn } = credentialsOf(process.env)

/**
 * Where the answers come from, with what the servers listed of the page's tools: the live servers,
 * or an earlier recording (`--from`).
 */
interface Source {
  readonly callTool: ToolCaller
  readonly asOf: Date
  readonly timeZone: string | undefined
  readonly page: string | undefined
  readonly toolLists: readonly RecordedToolList[] | undefined
  readonly close: () => Promise<void>
}

function fail(lines: readonly string[]): never {
  for (const line of lines) console.error(mask(line))
  process.exit(1)
}

/** An earlier recording of the page's variant, replayed on its clock and in its zone. */
function recordingSource(file: string): Source {
  const earlier = JSON.parse(readFileSync(file, "utf8")) as Fixture
  if (variantOf(earlier) !== VARIANT) {
    fail([
      `${file} answers the ${variantOf(earlier)} page, and this page is the ${VARIANT} one (VARIANT of src/page.config.ts): record it against the server.`,
    ])
  }
  const played = playRecording(earlier)
  const asOf = new Date(earlier.asOf)
  const close = async () => undefined
  return {
    callTool: played.callTool,
    asOf,
    timeZone: earlier.timeZone,
    page: pageOf(earlier),
    toolLists: earlier.toolLists,
    close,
  }
}

/** The servers' tools, each answer as it came (a tool's `isError` answer too), checked first. */
async function serverSource(): Promise<Source> {
  const servers = await connectServers(process.env, "pulse-claude-artifact-recorder").catch(
    (error: unknown) => fail(error instanceof PulseRefusal ? error.lines : [String(error)]),
  )
  return {
    callTool: servers.callTool,
    asOf: new Date(),
    timeZone: undefined,
    page: undefined,
    toolLists: servers.toolLists,
    close: servers.close,
  }
}

/**
 * `--check`: the recording of the page `key` held to what its servers list now, none of its tools
 * called and nothing written; exits 1 on a finding, as on a server that refuses the page.
 */
async function check(key: string): Promise<never> {
  const name = `fixtures/${key}.json`
  const file = new URL(`../${name}`, import.meta.url)
  if (!existsSync(file)) fail([`${name} is missing: record the page first (pnpm record).`])
  const recording = JSON.parse(readFileSync(file, "utf8")) as Fixture
  const servers = await serverSource()
  await servers.close()
  const findings = recordingFindings(recording, { listed: servers.toolLists ?? [] })
  if (findings.length > 0) {
    fail([
      `${name} no longer fits what its servers list now:`,
      ...findings.map((line) => `  ${line}`),
      "Adapt the page to what the server lists now, then record it again (pnpm record).",
    ])
  }
  console.log(mask(`${name} fits what its servers list now, by key paths and JSON types.`))
  process.exit(0)
}

// A copy that still sets PROCESS_KEY, or two keys on the command line, say so before it connects.
const refusal = pageKeyRefusal(config)
if (refusal !== null) fail([refusal])
if (values.page !== undefined && values.process !== undefined && values.page !== values.process) {
  fail(["--page and --process name two pages: give one (--process is --page's earlier name)."])
}
if (values.check) {
  if (values.from !== undefined) {
    fail(["--check reads the servers and --from an earlier recording: give one."])
  }
  await check(values.page ?? values.process ?? config.PAGE_KEY)
}
const source = values.from === undefined ? await serverSource() : recordingSource(values.from)
/** The page's key: `--page` (or `--process`), else the earlier recording's, else PAGE_KEY. */
const key = values.page ?? values.process ?? source.page ?? config.PAGE_KEY
/** The reads of the page's variant and what its recording keeps of each tool, per connector. */
const { reads, ...recorded } = await variantReads(VARIANT)
const { callTool, calls, lacking } = recordToolCalls(source.callTool, {
  ...recordedReadsOf(recorded),
  keepText: values["keep-text"],
})

// Without --time-zone the reader counts in the recording's zone, else in this machine's, the one
// its dates render in.
const own = ownConnectorOf(PAGE_CONNECTORS)
const others = PAGE_CONNECTORS.filter((connector) => connector !== own).map(({ name }) => name)
const reader = createPageReader(ownConnectorCaller(callTool, own.name, others), {
  now: () => source.asOf,
  timeZone: values["time-zone"] ?? source.timeZone,
})
const outcomes = await Promise.allSettled(
  Object.entries(reads).map(async ([section, read]) => {
    await read(reader, key)
    return section
  }),
)
await source.close()

const failed = outcomes.flatMap((outcome, i) =>
  outcome.status === "rejected" ? [`${Object.keys(reads)[i]}: ${String(outcome.reason)}`] : [],
)
/**
 * The engine the server read, as the dashboard's answers name it, or a screen's form does: of the
 * page's own connector, whose engine the recording names.
 */
const engineOf = (call: RecordedToolCall) => {
  if (call.connector !== undefined) return undefined
  const answer = call.result.structuredContent as
    { engine?: unknown; data?: { engine?: unknown } } | undefined
  return answer?.engine ?? answer?.data?.engine
}
const engine = calls.map(engineOf).find((id): id is string => typeof id === "string")
/** A call's place in the recording: by tool, its connector (the page's own first), its arguments. */
const byCall = (a: RecordedToolCall, b: RecordedToolCall) =>
  a.tool.localeCompare(b.tool) ||
  (a.connector ?? "").localeCompare(b.connector ?? "") ||
  JSON.stringify(a.arguments).localeCompare(JSON.stringify(b.arguments))
const fixture: Fixture = {
  variant: VARIANT,
  asOf: source.asOf.toISOString(),
  timeZone: reader.timeZone,
  page: key,
  ...(engine === undefined ? {} : { engine }),
  keepText: values["keep-text"],
  ...(source.toolLists === undefined ? {} : { toolLists: source.toolLists }),
  calls: calls.sort(byCall),
}
/** A call's tool in a line, with the connector it went to where it is not the page's own. */
const named = ({ tool, connector }: { tool: string; connector?: string }) =>
  connector === undefined ? tool : `${tool} on ${connector}`
// A load whose numbers contradict each other was read while the engine still changed.
const contradictions = loadContradictions(calls)
if (contradictions.length > 0) {
  fail([
    values.from === undefined
      ? "The engine is still settling: this load's numbers contradict each other, so the page would show two numbers for one thing. Nothing was written: record again in a minute."
      : `${values.from} contradicts itself: it was recorded while its engine was still settling. Nothing was written: record it again against the server.`,
    ...contradictions.map((line) => `  ${line}`),
  ])
}
// A credential goes to its server only: a recording whose answers or tool lists hold one, which a
// server sent back (an error's text, a field the page reads, a schema), is never written,
// whichever connector's it is. The recorder's own values (the clock, the zone, the page's key, the
// arguments) are no answer, so a short value they hold, a tenant's id say, refuses nothing.
/** A server's tool list in a line, by its connector where it is not the page's own. */
const listNamed = ({ connector }: RecordedToolList) =>
  `the tool list${connector === undefined ? "" : ` of ${connector}`}`
const held =
  values.from === undefined
    ? [
        ...calls.flatMap((call) => heldIn(call.result).map((at) => ({ at: named(call), ...at }))),
        ...(source.toolLists ?? []).flatMap((list) =>
          heldIn(list.tools).map((at) => ({ at: listNamed(list), ...at, path: `tools${at.path}` })),
        ),
      ]
    : []
if (held.length > 0) {
  fail([
    "An answer or a tool list holds a credential's value, so the recording would hold it. Nothing was written: a credential never goes into a recording.",
    ...held.map(({ at, path, variable }) => `  ${at}, ${path}: ${variable}`),
    "Find out why the server answers with it, an error that quotes the request say, and record again once it does not.",
  ])
}
const file = new URL(`../fixtures/${key}.json`, import.meta.url)
writeFileSync(file, `${JSON.stringify(fixture, null, 2)}\n`)
const text = values["keep-text"] ? "free text kept" : "free text replaced (--keep-text keeps it)"
// The engine is the one value of the line an answer named.
const on = engine === undefined ? "" : ` on ${mask(engine)}`
console.log(
  `Recorded ${String(calls.length)} calls of ${key}${on} (${fixture.timeZone}) into ${file.pathname}, ${text}`,
)
for (const { tool, path, connector } of lacking) {
  console.warn(
    `  the page reads ${path} of ${named({ tool, connector })}, which its answer lacks: adapt the page's types`,
  )
}
for (const failure of failed) console.warn(mask(`  a section fails on the fixtures: ${failure}`))
