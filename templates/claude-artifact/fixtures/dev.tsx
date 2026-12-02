// The dev and screenshot entry (`pnpm dev`, `pnpm shot`): the page on its recording, the one
// PAGE_KEY names (fixtures/<PAGE_KEY>.json), replayed by widget-shell's `playRecording` in place of
// the artifact runtime's caller, on the recording's clock and time zone, each connector of
// CONNECTORS with its own tools (fixtures/replay.ts). Never part of dist/app.js.
// `?fail=engine_process_stats,engine_activity_counts` fails those tools with a server's error,
// `?fail=needs_reauth` refuses every call with that code (`?fail=engine_process_stats:unavailable`
// one tool; the codes are pulse-ui's page error codes, onto which widget-shell's README maps the
// runtime's), each on the page's own connector, and `?fail=crm/needs_reauth` on the connector
// `crm` of CONNECTORS; `?delay=800` slows every answer, `?lang=de` renders German.
import { mountClaudeArtifact } from "@miragon/pulse-widget-shell/claude-artifact"
import { playRecording } from "@miragon/pulse-widget-shell/widgets"
import { Page } from "../src/page.tsx"
import * as config from "../src/page.config.ts"
import { CONNECTOR_NAME } from "../src/page.config.ts"
import { pageKeyOf, type Fixture } from "./fixture.ts"
import { replayOptionsOf } from "./replay.ts"

const key = pageKeyOf(config)
const recorded = import.meta.glob<Fixture>("./*.json", { eager: true, import: "default" })
const fixture = recorded[`./${key}.json`]
if (fixture === undefined) {
  throw new Error(`No fixtures for ${key}: record them (pnpm record -- --page ${key}).`)
}

const params = new URLSearchParams(location.search)
mountClaudeArtifact(Page, {
  connector: CONNECTOR_NAME,
  locale: params.get("lang") ?? undefined,
  ...playRecording(fixture, replayOptionsOf(params)),
})
