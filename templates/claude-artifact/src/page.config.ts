/**
 * The values a copy of the template sets: the page's variant, its key, the connector and the tools
 * the page calls, and any connector it reads beside its own (`CONNECTORS`). Plain TypeScript
 * without imports, so the page, the tests and the scripts
 * (`pnpm record`, `pnpm shot`, which Node runs with its type stripping) read the same values, and
 * publishing declares the page's `mcp` capability from this one file.
 */

/**
 * The page the template builds, after what it reads:
 *
 * - `"camunda7"`: the process dashboard (src/app.tsx) over the Camunda 7 tools, a process's
 *   numbers now and per day, its counts per activity and its diagram, on CIB seven, Operaton and
 *   Camunda 7.
 * - `"camunda8"`: the process screen (src/screen-app.tsx), the JSON form of the web app's process
 *   screen with its version's diagram, which the server serves for an engine of every dialect: a
 *   Camunda 8 cluster's, and a Camunda 7 engine's too.
 * - `"connector"`: a page of an MCP server of your own (src/connector-app.tsx), charting what a
 *   read-only tool of it answers; the example is a support desk's tickets opened and solved per
 *   day.
 *
 * A copy that switches sets `PAGE_KEY` to a page of what that variant reads and records its
 * fixtures (`pnpm record`); `PAGE_TOOLS` follows the variant. A build holds the variant's page
 * alone (vite.config.ts), so a copy may delete the other variants' files.
 */
export const VARIANT: Variant = "camunda7"

/**
 * The page's key, which names its recording: `pnpm record` writes `fixtures/<PAGE_KEY>.json`, which
 * `pnpm dev`, `pnpm shot` and the tests replay. On the engine variants it is the process the page
 * shows, its BPMN process id: a page of another process changes this key, records its fixtures and
 * edits the sections. On `connector` the reads pass it to your server, the example's queue. A copy
 * made before this name still sets `PROCESS_KEY`, which nothing reads any more: `pnpm dev`,
 * `build`, `test`, `record` and `shot` refuse it, saying to rename it to `PAGE_KEY`.
 */
export const PAGE_KEY = "miraveloLeasing"

/**
 * The display name of the viewer's connector the page reads, as claude.ai lists it under
 * Customize, Connectors (the name an Owner gave it): the Pulse MCP server's on the engine variants,
 * your server's on `connector`. The page calls its tools by this name, and publishing declares the
 * page's `mcp` capability for it.
 */
export const CONNECTOR_NAME = "Pulse"

/**
 * The tools each variant calls, by their exact names on the server it reads. On Pulse's, model
 * tools of the read-only floor only, never a `*_data` feed (app-only, for the server's own views)
 * and never a view tool; on yours, tools it marks read-only (`readOnlyHint`), none named as a Pulse
 * tool is. One load calls each once:
 *
 * - `camunda7`: a process's numbers now and per day (`engine_process_stats`), its counts per
 *   activity with the diagram's decorations (`engine_activity_counts`) and the XML of the diagram
 *   those counts name (`engine_get_process_definition_xml`).
 * - `camunda8`: the process screen's JSON (`engine_get_screen`, screen `process`) and the XML of
 *   the version it shows (`engine_get_process_definition_xml`).
 * - `connector`: the example support desk's tickets now and per day (`desk_tickets_per_day`); a
 *   page of your own names your server's tools here.
 */
export const VARIANT_TOOLS = {
  camunda7: ["engine_process_stats", "engine_activity_counts", "engine_get_process_definition_xml"],
  camunda8: ["engine_get_screen", "engine_get_process_definition_xml"],
  connector: ["desk_tickets_per_day"],
} as const

/** A variant of the page: what it reads, and so which tools it calls. */
export type Variant = keyof typeof VARIANT_TOOLS

/**
 * Whose MCP server each variant reads: `"pulse"`, the Pulse MCP server, or `"own"`, a server of
 * your own. The Pulse repository's guards hold a Pulse variant's tools to the server's read-only
 * floor, and an own variant's to names no Pulse tool has, each recorded load calling every one of
 * them and the example's server listing them read-only.
 */
export const VARIANT_SERVER = {
  camunda7: "pulse",
  camunda8: "pulse",
  connector: "own",
} as const satisfies Record<Variant, "pulse" | "own">

/** A tool a page of any variant calls on its own connector. */
type VariantTool = (typeof VARIANT_TOOLS)[Variant][number]

/**
 * Every tool the page calls on its own connector, the variant's: its entry of `MCP_SERVERS`, so a
 * call to a tool missing here fails as `not_allowed`. Add a tool to the variant's list before a
 * section calls it.
 */
export const PAGE_TOOLS: readonly VariantTool[] = VARIANT_TOOLS[VARIANT]

/**
 * A connector the page reads: its display name as claude.ai lists it, whose server it is
 * (`"pulse"` or `"own"`, as `VARIANT_SERVER` says of the variants) and the tools the page calls on
 * it, each one that server marks read-only.
 */
export interface Connector {
  readonly name: string
  readonly server: "pulse" | "own"
  readonly tools: readonly string[]
}

/**
 * Every connector the page reads, by an id of yours in lower-case letters and digits, words joined
 * by one underscore: `page`, the page's own (`CONNECTOR_NAME` with `PAGE_TOOLS`), and any you add
 * beside it, none in the template, say
 * `crm: { name: "Acme CRM", server: "own", tools: ["crm_deals_per_day"] }`. A read of another
 * names it, `reader.call(tool, args, { connector: CONNECTORS.crm.name, schema })`, its sections
 * sit behind a `PageGate` of their own beside the page's, and each of its tools takes a recorded
 * read in src/data/other-recorded-reads.ts. `pnpm record` and the live `pnpm dev` reach the
 * page's own at `MCP_URL` and another at `MCP_URL_<ID>`, its id in capitals (`MCP_URL_CRM`),
 * signed in by `MCP_TOKEN_<ID>` or a header `MCP_HEADER_<ID>__<NAME>`
 * (`MCP_HEADER_CRM__X_API_KEY`); they refuse a connector whose server does not mark its tools
 * read-only, and a recording keeps each call under its connector's name. Publishing declares one
 * entry of `mcp`'s servers each (`MCP_SERVERS`).
 */
export const CONNECTORS = {
  page: { name: CONNECTOR_NAME, server: VARIANT_SERVER[VARIANT], tools: PAGE_TOOLS },
} as const satisfies Readonly<Record<string, Connector>>

/** The id of a connector of `CONNECTORS`, `page` the page's own. */
export type ConnectorId = keyof typeof CONNECTORS

/**
 * The servers of the page's `mcp` capability, one entry per connector of `CONNECTORS` with exactly
 * its tools: after the first publish, declare `{ "mcp": { "servers": MCP_SERVERS } }`, the page's
 * own `{ "server": CONNECTOR_NAME, "tools": PAGE_TOOLS }` first. The runtime refuses a call to a
 * tool its connector's entry leaves out.
 */
export const MCP_SERVERS = Object.values(CONNECTORS).map(({ name, tools }) => ({
  server: name,
  tools,
}))

/**
 * A tool the page calls on a connector of `CONNECTORS` beside its own, none in the template: each
 * takes its recorded read in src/data/other-recorded-reads.ts.
 */
export type OtherToolName = (typeof CONNECTORS)[Exclude<ConnectorId, "page">]["tools"][number]

/**
 * A tool a page of any variant calls, on its own connector or another of `CONNECTORS`: its reads
 * name only these (`PageReader<ToolName>`).
 */
export type ToolName = VariantTool | OtherToolName
