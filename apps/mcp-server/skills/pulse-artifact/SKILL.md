---
name: pulse-artifact
description: Build a Claude artifact on Pulse, a live page in claude.ai (a dashboard, view or report on a Camunda 7, Operaton or CIB seven process engine, or on the screens and boards of a Camunda 8 cluster) that reads the engine through the Pulse MCP server as the viewer's connector, starting from a copy of the Pulse template on the pulse-ui components, whose agent file carries the rules and the publish checklist. Use it whenever such a page over an engine, its processes, incidents, instances or tasks is asked for.
---

# Claude artifacts on Pulse

A Claude artifact on Pulse is a page in claude.ai that reads a process engine through the
viewer's own connector to the Pulse MCP server and shows it in the Pulse look: a process
dashboard, a view, a report. It reads with the viewer's sign-in and toolset and writes nothing.

**Use this skill** for such a page, built from the template and published as an artifact.
**Not for:** an answer in the chat (call the engine tools, or open the cockpit with
`engine_open_cockpit`), changing an engine (the chat or the Pulse CLI), a page unrelated to a
process engine, or BPMN modelling.

## Get the template

Every page starts from the template, `templates/claude-artifact` in the Pulse repository. This
plugin holds no copy of it: the plugin is the one of a release, which the marketplace installs
from the release's tag, and the template builds on that release's libraries on npm. Clone the
same release, never `main`:

<!-- x-release-please-start-version -->

The template of this release: https://github.com/Miragon/pulse/tree/v0.35.0/templates/claude-artifact

```sh
git clone --depth 1 --branch v0.35.0 https://github.com/Miragon/pulse
cp -r pulse/templates/claude-artifact my-dashboard && cd my-dashboard
pnpm install
pnpm dev        # the example dashboard on the recorded fixtures, no server needed
```

<!-- x-release-please-end -->

With `MCP_URL` set, `pnpm dev` renders the copy live against that Pulse MCP server, the tools of
`PAGE_TOOLS` alone, its token staying in the dev server:
`MCP_URL=http://localhost:8400/mcp pnpm dev` against `pnpm play` in a clone of the Pulse
repository. That is the way to see a copy live before you publish it (the copy's README, "Your
own process").

The example is a dashboard of the playground's `miraveloLeasing` process, read in three calls:
`engine_process_stats`, `engine_activity_counts` and `engine_get_process_definition_xml`. A page
of another process, or of another kind, starts from it too and keeps its sections, reads, tests
and scripts, on widget-shell's page reads; a tool it calls beyond these joins its variant's list
in `VARIANT_TOOLS` (`src/page.config.ts`) first.

## On a Camunda 8 cluster

The dashboard's tools read a Camunda 8 cluster too: `engine_process_stats` its numbers now and
per day, with jobs without retries, open tasks, the counts and durations per end event, the median
and P90 and the history's time to live `null` (named in `unread`) and a count `{ atLeast: n }`
(the open incidents `incidentsAtLeast`) where the cluster stopped counting;
`engine_activity_counts` every version's counts per element summed, its open tasks, jobs without
retries and a called instance's latest incident `null`, an
`undivided` row's split too (its incidents together, its running a lower bound). Until the
dashboard's reads are measured on a medium cluster with Elasticsearch, a cluster takes the
template's other variant: set `VARIANT = "camunda8"` in `src/page.config.ts` and
`PROCESS_KEY` to the cluster's BPMN process id, and the page is the process screen, the JSON form
of the web app's process screen (`engine_get_screen`, `screen` `process`, its `formatVersion`
checked) with the diagram of the version it shows (`engine_get_process_definition_xml` of
`data.selected.id`, a cluster's process definition key), two calls a load. Its numbers are the web
app's process screen's: each version's running instances and those with incident, the shown
version's counts per element on its diagram and in its tables. Its example is `pulse-order`,
recorded from a local cluster (`fixtures/pulse-order.json`); record your own with `pnpm record`
against a Pulse MCP server with a `camunda8` profile. The server serves both tools for every
engine, so this variant reads a Camunda 7 engine too. A page of an engine's processes, an
instance, an instance list, a search or the open incidents, or a board reads `engine_get_screen`
(`screen` `engine`, `instance`, `instances` with its `scope`, one version's `processDefinitionId`
(the process screen's `data.selected.id`) or none for the whole engine, `find` with its `text`, or
`incidents`, one version's or the whole engine's beside the processes that hold them) or
`engine_get_board` the same way, and every version's counts per element of a process read
`engine_activity_counts`: the tool joins its variant's list in `VARIANT_TOOLS` and
`src/data/recorded-reads.ts` first.

## Then read the copy

Read the copy's `CLAUDE.md`, then its `README.md`, before you change anything. They are written
for the release the copy pins: where they differ from this skill or from what you remember of
another version, they win.

- `CLAUDE.md`: the artifact runtime's rules, the values a copy sets (the process, the connector
  and the tools the page calls), the data rules, which tool feeds which section, the look, where
  the components are documented, and the checklist from the recording to the publish.
- `README.md`: the commands, recording your own process, how the page reads, the font and what
  the tests hold.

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
