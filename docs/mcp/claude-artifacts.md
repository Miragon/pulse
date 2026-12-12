# Claude artifacts

A Claude artifact is a live page in claude.ai. A page on Pulse reads your engine through the Pulse
MCP server, which the viewer has added in claude.ai as a connector: it calls the tools the chat
calls, signed in as the viewer, writes nothing, and shows the numbers in the Pulse look, light or
dark, English or German. Every page starts from the template `templates/claude-artifact`, which
gets a process dashboard running on recorded answers in minutes, and the Claude Code plugin
`pulse-artifact` starts Claude on a copy of it. The kit it builds on, the other paths to a page
of your own and its charts: [UI kit](../kit/index.md); a page of your server:
[Your own connector](../kit/connectors.md).

## Start from the template

[`templates/claude-artifact`](https://github.com/Miragon/pulse/tree/main/templates/claude-artifact)
holds a dashboard of the playground's `miraveloLeasing` process (key figures, diagram, per day,
end events, open incidents and tasks: the cockpit's process detail in three calls) and, as its
`camunda8` variant, the web app's process screen of a local Camunda 8 cluster's `pulse-order`.
Copy the folder out of a clone of the release its pins name on npm; you need Node.js 22.22.2 or
later and pnpm 10.32.1:

<!-- x-release-please-start-version -->

```sh
git clone --depth 1 --branch v0.42.0 https://github.com/Miragon/pulse
cp -r pulse/templates/claude-artifact my-dashboard
cd my-dashboard
pnpm install
pnpm dev
```

<!-- x-release-please-end -->

`pnpm dev` serves the page on the recorded `fixtures/` with no server, or live with `MCP_URL` set.
The template's [README](https://github.com/Miragon/pulse/tree/main/templates/claude-artifact#readme)
takes it from there: your own process, recorded with `pnpm record` from a test engine (only the
fields the page reads, signed in by a bearer token or a header), the screenshots, the publish of
the three files `pnpm build` writes and the `mcp` capability the artifact then declares. The page
renders in the system font; Geist from Google Fonts is an opt-in there. The template's
`CLAUDE.md` holds the rules an AI agent follows on a copy.

The page reads through widget-shell's page reads (`useSectionRead`, `PageGate`) and mounts with
its Claude artifact entry (`mountClaudeArtifact`), whose caller alone speaks to the artifact
runtime, so a copy keeps only its sections, reads, tests and scripts. The dashboard's
`engine_process_stats` reads a Camunda 8 cluster, durations and outcomes `null` there; until its
cost on a medium cluster is measured, a cluster takes `VARIANT = "camunda8"`: the web app's process
screen (or any engine's), `engine_get_screen` and
`engine_get_process_definition_xml`. On every engine, `engine_get_screen` also lists instances
(`instances`), open incidents (`incidents`, by instance, element, type and time), jobs (`jobs`),
open user tasks (`tasks`) and open incidents by process and cause (`causes`) and finds one
(`find`), and
`engine_activity_counts` sums each version's counts per element.

## The Claude Code plugin

The plugin `pulse-artifact` sits in the plugin marketplace `pulse` of this repository, next to
[the CLI's](../cli/agents.md#claude-code-plugin):

```text
/plugin marketplace add Miragon/pulse
/plugin install pulse-artifact@pulse
```

Its skill loads when you ask Claude for a Claude artifact on a process engine or on your own MCP
server. The marketplace installs it from the latest release's tag, so the skill names only what
that release's template holds: it clones the template from that tag and hands over to the copy's
`CLAUDE.md` and README. The plugin lives in
[`apps/mcp-server/skills/pulse-artifact`](https://github.com/Miragon/pulse/tree/main/apps/mcp-server/skills/pulse-artifact)
and carries the server's version. Claude Code does not update third-party plugins on its own: after
a release, run `claude plugin marketplace update pulse`, then
`claude plugin update pulse-artifact@pulse`.

## Without a build, an option

A page of a few panels can skip the template and ship no file: one module script loads pulse-ui's
browser bundle, its stylesheet and widget-shell's page reads from jsDelivr. Claude Code's artifact
tool loads only a version at least 14 days old, so `<version>` is the newest both packages
published that long ago (npm's `time` field), never `latest` or a range. The page runs from 0.35.0
on; on an older version, or without the dates, use the template.

```js
import * as ui from "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui.js"
import "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui-css.js"
import {
  mountClaudeArtifact,
  PageGate,
  usePageReads,
  useSectionRead,
} from "https://cdn.jsdelivr.net/npm/@miragon/pulse-widget-shell@<version>/dist/browser/claude-artifact.js"
```

`claude-artifact.js` takes React and the kit from that `pulse-ui.js`: load all three from one CDN
at one version. At its tag, `v<version>`, the widget-shell
[README](https://github.com/Miragon/pulse/tree/main/packages/core/widget-shell#use-in-a-page-without-a-build)
shows the whole page, the pulse-ui
[README](https://github.com/Miragon/pulse/tree/main/packages/core/ui#use-in-a-page-without-a-build)
what the bundle and the stylesheet hold. A page declares a second connector beside the first and
names it in its reads, `reader.call(tool, args, { connector, schema })`, whose schema checks the
answer; a failure names the connector.
