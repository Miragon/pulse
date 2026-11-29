// The published page's entry (dist/app.js): the page of its variant (src/page.tsx) as a Claude
// artifact over the viewer's Pulse connector, which widget-shell's caller alone speaks to. Its
// stylesheet is pulse-ui's own (dist/pulse-ui.css, linked by src/page.html).
import { mountClaudeArtifact } from "@miragon/pulse-widget-shell/claude-artifact"
import { Page } from "./page.tsx"
import { CONNECTOR_NAME } from "./page.config.ts"

mountClaudeArtifact(Page, { connector: CONNECTOR_NAME })
