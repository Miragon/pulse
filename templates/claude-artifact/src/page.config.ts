/**
 * The values a copy of the template sets: the page's variant, its key, the connector and the tools
 * the page calls. Plain TypeScript without imports, so the page, the tests and the scripts
 * (`pnpm record`, `pnpm shot`, which Node runs with its type stripping) read the same values, and
 * publishing declares the page's `mcp` capability from this one file.
 */

/**
 * The page the template builds, after the engine it reads:
 *
 * - `"camunda7"`: the process dashboard (src/app.tsx) over the Camunda 7 tools, a process's
 *   numbers now and per day, its counts per activity and its diagram, on CIB seven, Operaton and
 *   Camunda 7.
 * - `"camunda8"`: the process screen (src/screen-app.tsx), the JSON form of the web app's process
 *   screen with its version's diagram, which the server serves for an engine of every dialect: a
 *   Camunda 8 cluster's, and a Camunda 7 engine's too.
 *
 * A copy that switches sets `PAGE_KEY` to a process of that engine and records its fixtures
 * (`pnpm record`); `PAGE_TOOLS` follows the variant.
 */
export const VARIANT: Variant = "camunda7"

/**
 * The page's key, which names its recording: `pnpm record` writes `fixtures/<PAGE_KEY>.json`, which
 * `pnpm dev`, `pnpm shot` and the tests replay. On both variants it is the process the page shows,
 * its BPMN process id: a page of another process changes this key, records its fixtures and edits
 * the sections. A copy made before this name still sets `PROCESS_KEY`, which nothing reads any
 * more: `pnpm dev`, `build`, `test`, `record` and `shot` refuse it, saying to rename it to
 * `PAGE_KEY`.
 */
export const PAGE_KEY = "miraveloLeasing"

/**
 * The display name of the viewer's connector to the Pulse MCP server, the name the viewers gave it
 * in claude.ai: the page calls its tools by this name, and publishing declares the page's `mcp`
 * capability for it.
 */
export const CONNECTOR_NAME = "Pulse"

/**
 * The tools each variant calls, by their exact names on the Pulse MCP server: model tools of the
 * read-only floor only, never a `*_data` feed (app-only, for the server's own views) and never a
 * view tool. One load calls each once:
 *
 * - `camunda7`: a process's numbers now and per day (`engine_process_stats`), its counts per
 *   activity with the diagram's decorations (`engine_activity_counts`) and the XML of the diagram
 *   those counts name (`engine_get_process_definition_xml`).
 * - `camunda8`: the process screen's JSON (`engine_get_screen`, screen `process`) and the XML of
 *   the version it shows (`engine_get_process_definition_xml`).
 */
export const VARIANT_TOOLS = {
  camunda7: ["engine_process_stats", "engine_activity_counts", "engine_get_process_definition_xml"],
  camunda8: ["engine_get_screen", "engine_get_process_definition_xml"],
} as const

/** A variant of the page: which engine it reads, and so which tools it calls. */
export type Variant = keyof typeof VARIANT_TOOLS

/**
 * Every tool the page calls, the variant's. Publishing the artifact declares exactly these in its
 * `mcp` capability, `{ "mcp": { "servers": [{ "server": CONNECTOR_NAME, "tools": PAGE_TOOLS }] } }`,
 * so a call to a tool missing here fails as `not_allowed`. Add a tool to the variant's list before
 * a section calls it.
 */
export const PAGE_TOOLS: readonly ToolName[] = VARIANT_TOOLS[VARIANT]

/** A tool a page of either variant calls: its reads name only these (`PageReader<ToolName>`). */
export type ToolName = (typeof VARIANT_TOOLS)[Variant][number]
