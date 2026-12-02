import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import type { ListedTool } from "@miragon/pulse-widget-shell/widgets"
import { type FakeMcpServer, startFakeMcpServer } from "./fake-mcp-server.ts"

/**
 * The `connector` example's server: a support desk's MCP server, a server of your own as the
 * template stands one in, on loopback. It lists its tools as test/support-desk.tools.json says,
 * with their schemas, each read-only where its `readOnlyHint` says so (the Pulse repository's guard
 * holds the variant's tools to that listing, and the example's recording keeps what it lists of
 * them), and answers `desk_tickets_per_day`, as its output schema says, with one queue's tickets
 * now and per day, the same every time: a day whose numbers the desk lost (`null`) among them, and
 * the tickets waiting on the customer unknown. The example's recording,
 * `fixtures/first-line.json`, is what `pnpm record` writes against it with `VARIANT = "connector"`,
 * `PAGE_KEY = "first-line"` and `CONNECTOR_NAME = "Support desk"`: `node test/support-desk.ts`
 * serves it and prints its MCP_URL.
 */

// A path, not a URL: under happy-dom a module's URL is no file URL.
/** The desk's tools as it lists them, each with its schemas and annotations. */
export const DESK_TOOLS = JSON.parse(
  readFileSync(join(import.meta.dirname, "support-desk.tools.json"), "utf8"),
) as readonly ListedTool[]

/** The queue's days, the oldest first: tickets opened and solved, `null` where the desk lost them. */
const DAYS: readonly (readonly [date: string, opened: number | null, solved: number | null])[] = [
  ["2026-11-17", 42, 39],
  ["2026-11-18", 38, 41],
  ["2026-11-19", 45, 40],
  ["2026-11-20", 36, 38],
  ["2026-11-21", 9, 6],
  ["2026-11-22", 4, 0],
  ["2026-11-23", 51, 44],
  ["2026-11-24", 47, 49],
  ["2026-11-25", null, null],
  ["2026-11-26", 40, 43],
  ["2026-11-27", 33, 37],
  ["2026-11-28", 7, 5],
  ["2026-11-29", 3, 2],
  ["2026-11-30", 49, 41],
]

/** The desk's answer to `desk_tickets_per_day` for `args`: more than the page reads, as servers do. */
export function deskAnswer(args: unknown): unknown {
  const { queue = "first-line" } = (args ?? {}) as { queue?: unknown }
  return {
    queue,
    queueName: queue === "first-line" ? "First-line support" : null,
    readAt: "2026-11-30T16:00:00.000Z",
    open: 37,
    waitingOnCustomer: null,
    escalated: 4,
    days: DAYS.map(([date, opened, solved]) => ({ date, opened, solved, reopened: 0 })),
  }
}

/** The desk on loopback: its tools as listed, its answers as `deskAnswer` gives them. */
export function startSupportDesk(): Promise<FakeMcpServer> {
  return startFakeMcpServer({
    tools: DESK_TOOLS.map((tool) => tool.name),
    listing: DESK_TOOLS,
    answer: (_name, args) => deskAnswer(args),
  })
}

// `node test/support-desk.ts`: the desk until Ctrl+C, to record the example against it.
if (import.meta.url.startsWith("file:") && process.argv[1] === fileURLToPath(import.meta.url)) {
  const desk = await startSupportDesk()
  console.log(`MCP_URL=${desk.url}`)
}
