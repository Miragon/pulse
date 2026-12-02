// The live dev entry (`MCP_URL=http://localhost:8400/mcp pnpm dev`): the page with its calls
// answered by the dev server, which calls the Pulse MCP server at MCP_URL through the recorder's
// client for the tools of PAGE_TOOLS alone, and another connector of CONNECTORS at its
// MCP_URL_<ID> for its own tools alone, the credentials staying in the dev server
// (fixtures/live-caller.ts, scripts/live-calls.ts). On this machine's clock and time zone, as a
// viewer's; `?lang=de` renders German. Never part of dist/app.js; without MCP_URL, `pnpm dev`
// serves fixtures/dev.tsx on the recording.
import { mountClaudeArtifact } from "@miragon/pulse-widget-shell/claude-artifact"
import { Page } from "../src/page.tsx"
import { CONNECTOR_NAME } from "../src/page.config.ts"
import { liveToolCaller } from "./live-caller.ts"

const params = new URLSearchParams(location.search)
mountClaudeArtifact(Page, {
  connector: CONNECTOR_NAME,
  locale: params.get("lang") ?? undefined,
  callTool: liveToolCaller({ connector: CONNECTOR_NAME }),
})
