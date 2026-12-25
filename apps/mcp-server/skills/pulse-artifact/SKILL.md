---
name: pulse-artifact
description: Build a Claude artifact on Pulse, a live page in claude.ai in the Pulse look (a dashboard, view or report) that reads a Camunda 7, Operaton or CIB seven process engine or the screens and boards of a Camunda 8 cluster through the Pulse MCP server, or charts what a read-only tool of your own MCP server answers (a support desk, a CRM, any remote server added in claude.ai as a connector), each through the viewer's connector, starting from a copy of the Pulse template on the pulse-ui components, whose agent file carries the rules and the publish checklist. Use it whenever such a page over an engine, its processes, incidents, instances or tasks, or over a connector of your own MCP server, is asked for; not for a chart of a CSV file, a spreadsheet or data pasted into the chat, which no connector serves.
---

# Claude artifacts on Pulse

A Claude artifact on Pulse is a page in claude.ai in the Pulse look: a process dashboard, a view,
a report. It reads a process engine through the viewer's own connector to the Pulse MCP server,
or, as the template's `connector` variant, charts what a read-only tool of your own MCP server
answers through the viewer's connector to that server. It reads with the viewer's sign-in and
writes nothing.

**Use this skill** for such a page, built from the template and published as an artifact.
**Not for:** an answer in the chat (call the engine tools, or open the cockpit with
`engine_open_cockpit`), changing an engine or any other system (the chat or the Pulse CLI; a page
writes nothing), a page that reads neither a process engine nor an MCP server through a connector
(a chart of a CSV file, a spreadsheet or data pasted into the chat, a timer, a game), or BPMN
modelling.

## Get the template

Every page starts from the template, `templates/claude-artifact` in the Pulse repository. This
plugin holds no copy of it: the plugin is the one of a release, which the marketplace installs
from the release's tag, and the template builds on that release's libraries on npm. Clone the
same release, never `main`:

<!-- x-release-please-start-version -->

The template of this release: https://github.com/Miragon/pulse/tree/v0.46.1/templates/claude-artifact

```sh
git clone --depth 1 --branch v0.46.1 https://github.com/Miragon/pulse
cp -r pulse/templates/claude-artifact my-dashboard && cd my-dashboard
pnpm install
pnpm dev        # the example dashboard on the recorded fixtures, no server needed
```

<!-- x-release-please-end -->

With `MCP_URL` set, `pnpm dev` renders the copy live against that MCP server, the tools of
`PAGE_TOOLS` alone, its token staying in the dev server:
`MCP_URL=http://localhost:8400/mcp pnpm dev` against `pnpm play` in a clone of the Pulse
repository, or your own server's address on the `connector` variant. That is the way to see a copy
live before you publish it (the copy's README, "Your own process").

The example is a dashboard of the playground's `miraveloLeasing` process, read in three calls:
`engine_process_stats`, `engine_activity_counts` and `engine_get_process_definition_xml`. A page
of another process, or of another kind, starts from it too and keeps its sections, reads, tests
and scripts, on widget-shell's page reads; a tool it calls beyond these joins its variant's list
in `VARIANT_TOOLS` (`src/page.config.ts`) first.

## On a Camunda 8 cluster

The dashboard's tools read a Camunda 8 cluster too: `engine_process_stats` its numbers now and
per day, with the counts and durations per end event, the median and P90 and the history's time to
live `null` (named in `unread`), its open tasks `null` where a Camunda user task runs and the
cluster lists none, and a count `{ atLeast: n }` (the open incidents `incidentsAtLeast`, the jobs
without retries `failedJobsAtLeast`, the open tasks `openTasksAtLeast`) where the cluster stopped
counting;
`engine_activity_counts` every version's counts per element summed, an element's jobs without
retries a lower bound where its `failedJobsAtLeast` says so, its open tasks one where its
`openTasksAtLeast` does and `null` where a Camunda user task, or an element its diagram cannot tell,
runs and the cluster lists none, a called instance's latest incident `null`, an `undivided` row's
split too (its incidents together, its running a lower bound). Until the dashboard's reads are
measured on a medium cluster with Elasticsearch, a cluster takes the template's other variant: set
`VARIANT = "camunda8"` in `src/page.config.ts` and `PAGE_KEY` to the cluster's BPMN process id, and
the page is the process screen, the JSON form of the web app's process screen (`engine_get_screen`,
`screen` `process`, its `formatVersion` checked) with the diagram of the version it shows
(`engine_get_process_definition_xml` of `data.selected.id`, a cluster's process definition key), two
calls a load. Its numbers are the web app's process screen's: each version's running instances and
those with incident, the shown version's counts per element on its diagram and in its tables. Its
example is `pulse-order`, recorded from a local cluster (`fixtures/pulse-order.json`); record your
own with `pnpm record` against a Pulse MCP server with a `camunda8` profile. The server serves both
tools for every engine, so this variant reads a Camunda 7 engine too. A page of an engine's
processes, an instance, an instance list, a search, the open incidents, the jobs or the open user
tasks, or a board reads `engine_get_screen` (`screen` `engine`, `instance`, `instances` with its
`scope`, one version's `processDefinitionId` (the process screen's `data.selected.id`) or none for
the whole engine, `find` with its `text`, `incidents`, one version's or the whole engine's beside
the processes that hold them, narrowed by `processInstanceId`, `activityId`, `incidentType`,
`incidentTimestampAfter` and `incidentTimestampBefore` (a filtered page counts no process), `jobs`,
its open jobs or with `failedOnly` those without retries, of an element (`activityId`) or an
instance (`processInstanceId`) too, beside the counts of both, or `tasks`, its open user tasks, the
oldest first, of a version, a process, an element (`activityId`) or an instance
(`processInstanceId`), beside their count (`totals`, a lower bound named in
`openTasksAtLeast`; `part: true` where its rows may miss some), which a page shows and never counts
from the rows) or `engine_get_board` the same way, and every version's counts per element of a
process read `engine_activity_counts`: the tool joins its variant's list in `VARIANT_TOOLS` and
`src/data/recorded-reads.ts` first.

## Over your own connector

A page of your own MCP server's data, a server that is not Pulse, takes the template's `connector`
variant: it charts what a read-only tool of that server answers, through the viewer's connector to
it, in the Pulse look. Its example reads a support desk's tickets opened and solved per day
(`desk_tickets_per_day`) from the template's stand-in for that server.

Before you start, check these with the person, and say which one fails before you clone:

- **A remote server.** claude.ai reaches it from Anthropic's IP ranges over HTTPS on port 443; a
  local MCP server, or one on another port, cannot be called.
- **An Owner adds it.** On Team and Enterprise an Owner adds the custom connector (Organization
  settings, Connectors) and turns on **Enable artifact connectors**; each viewer connects it at
  claude.ai/customize/connectors and allows the page.
- **Viewers in the organization.** No connector call runs for a viewer outside it, or for one who
  opens a public link without signing in.
- **Read-only tools.** Every tool the page calls carries `readOnlyHint`, or the recorder and the
  live `pnpm dev` refuse it. Ask whoever runs the server to mark a tool that only reads, and never
  call one that writes.
- **One connector name.** The supported audience is Team or Enterprise with the connector an Owner
  added, so every viewer knows it by the one name the page calls. What a viewer sees whose
  connector has another name is not known yet: say so to whoever publishes the page.

Then the nine steps of the UI kit's page https://miragon.github.io/pulse/kit/connectors, under
the rules of the copy's `AGENTS.md`, "Your own connector":

1. Clone the release's tag and install, as above.
2. In `src/page.config.ts` set `VARIANT = "connector"`, `PAGE_KEY` (what the reads pass the server,
   which names the recording), `CONNECTOR_NAME` as claude.ai lists the connector (ask for it), and
   the server's tools in the `connector` list of `VARIANT_TOOLS`.
3. Write each read in `src/data/connector-reads.ts` with a zod schema, naming the connector:
   `reader.call(tool, args, { connector: CONNECTOR_NAME, schema, asOf })`. A count the server may
   not know is `z.number().nullable()`, so a renamed field fails its section loud.
4. Record against a test tenant, `MCP_URL=https://… MCP_TOKEN=… pnpm record`, or with a header
   credential as `MCP_HEADER_X_API_KEY=…`. The fields a section reads join
   `src/data/connector-recorded-reads.ts`; delete the examples' recordings.
5. Edit one section of `src/connector-sections/` and its words in `src/connector-messages.ts`:
   English holds every key, German is optional and falls back to English.
6. `pnpm shot`, then look at every screenshot in light, dark and at 390 px.
7. `pnpm build`, `pnpm typecheck` and `pnpm test`.
8. Publish `dist/index.html` as the page with `dist/app.js` and `dist/pulse-ui.css`.
9. Declare `mcp`, one entry per server with exactly its tools.

The data rules hold as on Pulse's variants: a chart's points come through `chartPointsOf` and
`chartValueOf`, never `Number`, so a count the server does not know shows as unknown, never 0; a
load makes at most three calls to each connector; and no number is added up, averaged or rated
across two servers, Pulse's and yours included. The words follow the voice rules, while Pulse's
glossary and its situation tones stay with engine data: your page's own alarm is `alarm` on a
`CountFigure` or `CountBadge` or an `AlarmLabel`, danger or warning in your words, never green,
and on a chart one series of `kind: "alarm"`, always red, never a tone. A copy of this variant
may delete the engine variants' files. Where the person wants a dashboard of connected data with
no code, Claude Data builds one in claude.ai
(https://support.claude.com/en/articles/17454700-get-started-with-claude-data); the template buys
the Pulse look, a table behind each chart and tested code in their own repository.

## Then read the copy

Read the copy's `AGENTS.md`, then its `README.md`, before you change anything. They are written
for the release the copy pins: where they differ from this skill or from what you remember of
another version, they win.

- `AGENTS.md`: the artifact runtime's rules, the values a copy sets (the process, the connector
  and the tools the page calls), the data rules, which tool feeds which section, the rules of a
  page over your own connector, the look, where the components are documented, and the checklist
  from the recording to the publish.
- `README.md`: the commands, recording your own process or your own server, how the page reads,
  the font and what the tests hold.

Follow the checklist to its end: the page reads nothing until its `mcp` capability is declared
after the first publish.

## Without a build, an option

Offer a page without a build only when one is asked for. Such a page loads pulse-ui's browser
bundle, its stylesheet and widget-shell's page reads for a Claude artifact from jsDelivr, and
Claude Code's artifact tool loads a library only at a version published at least two weeks
before, which no release is on the day it ships. So pick the version: the newest version that
`@miragon/pulse-ui` and `@miragon/pulse-widget-shell` both published at least 14 days ago, one
version for both (`claude-artifact.js` loads the `pulse-ui.js` of its own version), as the npm
registry's `time` field dates them (the `time` object of https://registry.npmjs.org/@miragon/pulse-ui
and of https://registry.npmjs.org/@miragon/pulse-widget-shell, or `npm view <package> time --json`),
never `latest` and never a range. If the publish dates cannot be read, build from the template.
Write it for `<version>` in all three imports:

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

These imports and the whole page of widget-shell's README run from 0.35.0 on, the first release
whose page reads do what that README says (a refused connector's gate stays closed, a refusal no
retry changes offers no Try again, a read the page left drops its answer) and whose `pulse-ui.js`
holds lucide-react's context: while the version you pick is older, build from the template.

The whole page and its rules are in the READMEs of the version you picked: widget-shell's,
https://github.com/Miragon/pulse/tree/v<version>/packages/core/widget-shell#use-in-a-page-without-a-build,
and pulse-ui's for what its modules hold,
https://github.com/Miragon/pulse/tree/v<version>/packages/core/ui#use-in-a-page-without-a-build.

Each section reads with `useSectionRead(key, (reader) => reader.call(tool, args))` and renders
through pulse-ui's `SectionState`, `PageGate` around the sections says a refused connector once,
and `mountClaudeArtifact(App, { connector: "<the connector's display name>" })` mounts the page.
`pulse-ui-css.js` puts the kit's stylesheet into the page, so the page links none and renders in
the viewer's system font. Take React and the kit from that `pulse-ui.js` only, and load all three
from one CDN at the version you picked. After the first publish, declare `mcp` for that connector
with exactly the tools the page calls, and load the `artifact-capabilities` skill before you
declare. The template's data rules and its look hold here too; its three files and its classic
script do not.
