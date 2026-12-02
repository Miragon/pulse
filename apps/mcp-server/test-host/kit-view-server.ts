import type { CallToolResult } from "@modelcontextprotocol/client"
import { KIT_VIEW_READ, KIT_VIEW_TOOL, KIT_VIEW_URI } from "./engines.js"
import type { PlainServer } from "./plain-server.js"

/** The MIME type MCP Apps reads a view document under. */
const VIEW_MIME_TYPE = "text/html;profile=mcp-app"

const DESK_INPUT = {
  type: "object",
  properties: { desk: { type: "string" } },
  additionalProperties: false,
} as const

/**
 * A desk's tickets opened per day: one day the desk does not know (`null`, which the chart shows
 * unknown, never 0), and a last day that `lastDay` sets: the view tool's answer and the later one
 * its read gives, so a Refresh shows anew. Neither depends on an earlier call, so the server is
 * only ever read and a test may run in any order, or again.
 */
function ticketsOf(desk: string, lastDay: number) {
  return {
    desk,
    days: [
      { day: "2026-11-28", opened: 4 },
      { day: "2026-11-29", opened: null },
      { day: "2026-11-30", opened: lastDay },
    ],
  }
}

const deskOf = (args: Record<string, unknown>) =>
  typeof args.desk === "string" ? args.desk : "all desks"

/**
 * The support desk's server of kit-view.spec.ts, on the plain server, with the `_meta` that
 * docs/kit/views.md gives a server in any language: a view tool that binds the document by hand (no
 * `showToolBinding`) and answers its data in `structuredContent` with a sentence for the model; the
 * read the view calls on Refresh, apart and app-only, answering JSON in its text (no
 * `buildDataFeedResult`); and the document as its own resource, framed by the host, under a CSP
 * that names nothing (no boot).
 */
export function kitViewServer(document: string): PlainServer {
  return {
    tools: [
      {
        name: KIT_VIEW_TOOL,
        title: "Desk tickets",
        description: "Shows the tickets a desk opened per day.",
        inputSchema: DESK_INPUT,
        annotations: { readOnlyHint: true },
        _meta: {
          ui: { resourceUri: KIT_VIEW_URI },
          "openai/outputTemplate": KIT_VIEW_URI,
          "openai/widgetAccessible": true,
        },
        answer: (args): CallToolResult => {
          const data = ticketsOf(deskOf(args), 7)
          return {
            content: [{ type: "text", text: `Tickets of ${data.desk}, per day.` }],
            structuredContent: data,
          }
        },
      },
      {
        name: KIT_VIEW_READ,
        description: "The tickets a desk opened per day.",
        inputSchema: DESK_INPUT,
        annotations: { readOnlyHint: true },
        _meta: { ui: { visibility: ["app"] }, "openai/widgetAccessible": true },
        answer: (args): CallToolResult => ({
          content: [{ type: "text", text: JSON.stringify(ticketsOf(deskOf(args), 8)) }],
        }),
      },
    ],
    resources: [
      {
        uri: KIT_VIEW_URI,
        mimeType: VIEW_MIME_TYPE,
        text: document,
        _meta: { ui: { csp: {}, prefersBorder: true } },
      },
    ],
  }
}
