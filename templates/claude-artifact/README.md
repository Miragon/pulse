# Claude artifact on Pulse

A template for a live page in claude.ai, a Claude artifact, that reads a process engine through
the Pulse MCP server: the viewer has added the server in claude.ai as a connector, and the page
calls its tools, signed in as the viewer. The page is React on `@miragon/pulse-ui`, in the Pulse
look, light and dark, English and German.

The example is a dashboard of the playground's `miraveloLeasing` process: its key figures, the
diagram with its badges, started and ended per day, the end events reached, open incidents by
activity and open tasks, the numbers of the cockpit's process detail in three calls. A second
variant reads a Camunda 8 cluster ([On a Camunda 8 cluster](#on-a-camunda-8-cluster)): the web
app's process screen of `pulse-order`, in two calls. A third charts a read-only tool of an MCP
server of your own ([Your own connector](#your-own-connector)): a support desk's tickets per day,
in one call. `CLAUDE.md` holds the rules for an AI agent
working on a copy, and the Claude Code plugin `pulse-artifact` starts Claude on one
([Claude artifacts](https://miragon.github.io/pulse/mcp/claude-artifacts)).

## Start in under 10 minutes

You need Node.js 22.22.2 or later and pnpm 10.32.1. Copy the folder out of a clone of the release
its pins name: the template builds on that release's libraries from npm, which `main` may already
have moved past.

<!-- x-release-please-start-version -->

```sh
git clone --depth 1 --branch v0.38.0 https://github.com/Miragon/pulse
cp -r pulse/templates/claude-artifact my-dashboard
cd my-dashboard
pnpm install
pnpm dev
```

<!-- x-release-please-end -->

Commit the `pnpm-lock.yaml` the first install writes, so every later install, and the page you
publish, builds from the same packages.

`pnpm dev` serves the page on the recorded answers in `fixtures/`, replayed in place of the
artifact's connector (`fixtures/dev.tsx`), so it needs no engine and no server. `?lang=de` shows
it in German, `?fail=engine_process_stats` fails that tool with a server's error,
`?fail=needs_reauth` refuses every call with that code, `?fail=engine_process_stats:unavailable`
refuses one tool, and `?delay=800` shows the loading states. The codes are the page's, onto which
widget-shell's README maps the runtime's (see [Publish](#publish)). On a page that reads a second
connector ([A second connector](#a-second-connector)), its id and a slash fail on that one:
`?fail=crm/needs_reauth` (`fixtures/replay.ts`).

With `MCP_URL` set, `pnpm dev` renders the page live, the way to see a copy live before you
publish it: `MCP_URL=http://localhost:8400/mcp pnpm dev` against the Pulse MCP server that
`pnpm play` serves in a clone of the Pulse repository, or any other (`MCP_TOKEN` when it asks for
a bearer token, a header as [Your own process](#your-own-process) says). The dev server answers
the page's calls through the recorder's client of that server, the tools of `PAGE_TOOLS` only
(`fixtures/live.tsx`, `scripts/live-calls.ts`), a second connector's at its own address
(`MCP_URL_<ID>`), and the credentials stay in the dev server; the page counts on this machine's
clock and time zone.

| Command                       | What it does                                                                          |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm dev`                    | The page on the fixtures, reloading on every change; live with `MCP_URL` set          |
| `pnpm record`                 | One load's calls against a Pulse MCP server, kept to what the page reads              |
| `pnpm shot`                   | Screenshots in light, dark and the OS's dark, at 1240 and 390 px, into `shots/`       |
| `pnpm build`                  | `dist/index.html`, `dist/app.js` and `dist/pulse-ui.css`, the three files you publish |
| `pnpm typecheck`, `pnpm test` | Types, the data rules, the page on the fixtures, the bundle and the brand gates       |

## Your own process

1. Set `PAGE_KEY` in `src/page.config.ts` to your process's key, its BPMN process id as
   `engine_list_process_definitions` lists it (the playground's other process is
   `assessCreditworthiness`), and the page's title in `src/page.html`. The key names the page's
   recording, `fixtures/<PAGE_KEY>.json`. A copy that still sets `PROCESS_KEY`, its name before,
   renames it: `pnpm dev`, `pnpm build`, `pnpm test`, `pnpm record` and `pnpm shot` stop until
   then and say so, and `pnpm typecheck` names the missing `PAGE_KEY`.
2. Record your engine's answers. In a clone of the Pulse repository, `pnpm play` starts the
   playground's engine and serves the Pulse MCP server at `http://localhost:8400/mcp`; for another
   server set `MCP_URL`, and `MCP_TOKEN` when it asks for a bearer token:

   ```sh
   pnpm record                      # the key of src/page.config.ts
   pnpm record -- --page orders     # another key
   ```

   A server that signs in by a header of its own takes it as `MCP_HEADER_<NAME>`, an underscore
   of the name for each hyphen: `MCP_HEADER_X_API_KEY=… pnpm record` sends `x-api-key`. The
   recorder sends `MCP_TOKEN` and each header over https or to a loopback host only, and never
   prints one or writes it into a recording: a load whose answers or tool lists hold one is
   refused, nothing written, and the recorder names each tool and field that holds it
   (`scripts/credentials.ts`).
   A value of fewer than 8 characters, a tenant's id say, counts only whole, as a string of an
   answer or a word of a line, so the answers' numbers, dates and names stay as they came
   (`scripts/credential-mask.ts`).

   The recorder (`scripts/record.ts`) refuses a page that calls a tool the server does not mark
   read-only, then runs every read once, the clock fixed at its start and the days in this
   machine's time zone (`--time-zone Europe/Berlin` names another), and writes
   `fixtures/<key>.json`, which names the page it records (`page`), the engine an answer names
   (`engine`, none from a server without engines) and what each server lists of the tools the page
   calls (`toolLists`: their schemas cut to what the check below reads, and `readOnlyHint`); delete
   the example's,
   `fixtures/miraveloLeasing.json`. Record a settled engine: the playground seeds its engine for a
   minute or two after it first answers, until `docker logs pulse-cibseven-1` says
   `Seed orchestrator done.`, and the recorder refuses a load whose numbers contradict each other
   (the open incidents, or the instances that ended, counted twice apart), saying to record again
   in a minute. Ids change with every start of an engine: record the whole dashboard again rather
   than join two recordings. A
   recording keeps only the fields the page reads (`src/data/recorded-reads.ts`): an incident's
   message, the diagram's documentation and an annotation's text replaced or dropped unless
   `pnpm record -- --keep-text`, which the recording then says (`keepText`); the diagram always
   without its extension elements and attributes and the bodies of its scripts, conditions, timers
   and expressions, whom a task assigns among them.
   Ids, names and numbers stay as they came, and a copy commits its recordings: record against a
   test engine or a test tenant, never one that holds a person's data.
   `pnpm record -- --from fixtures/<key>.json` records the reads again from an earlier recording,
   kept to what the page reads now. `pnpm record -- --check` holds `fixtures/<key>.json` to what
   its servers list now, calling no tool and writing nothing: whether a server changed a tool the
   page calls since it was recorded, which the tests cannot see.

3. Edit the sections in `src/sections/` where your process asks for it: a section with nothing to
   show says so on its own; `MCP_URL=http://localhost:8400/mcp pnpm dev` shows them live. Their
   reads live in `src/data/process-dashboard.ts`, which the recorder runs too: record again after
   you change a read (in the Pulse repository also
   `templates/fixtures/claude-artifact/assessCreditworthiness.json`, recorded here with
   `pnpm record -- --page assessCreditworthiness` against `pnpm play`, then moved there). A
   field a section starts to read joins `src/data/recorded-reads.ts`, and `pnpm typecheck` names
   one that does not.
4. Look at the page: `pnpm exec playwright install --with-deps chromium` once, then `pnpm shot`
   (and `pnpm shot -- --locale de`), and check every screenshot in `shots/`; a page that scrolls
   sideways fails the run. Where Playwright cannot download its Chromium,
   `CHROME_PATH=/usr/bin/google-chrome pnpm shot` takes yours.
5. `pnpm build`, `pnpm typecheck` and `pnpm test`.

## On a Camunda 8 cluster

The dashboard's tools read a Camunda 8 cluster too. Its numbers per day (`engine_process_stats`)
count running instances and those with incident as the web app's process screen shows them, open
incidents as its engine screen counts them (a lower bound where `incidentsAtLeast` says so), and
the instances started and ended in each day, each a count of the cluster's, a lower bound
(`{ atLeast: n }`) where it stopped counting, a day older than the cluster's retention missing
what it removed; its jobs without retries and open tasks counted in each tenant, a lower bound
where `failedJobsAtLeast` and `openTasksAtLeast` say so, the open tasks unknown (`null`) where a
Camunda user task runs and the cluster lists none; the counts and durations per end event, the
median and P90 and the history's time to live are unknown (`null`), each named in the answer's
`unread`. The
dashboard's types (`src/data/process-dashboard.ts`) hold Camunda 7's answer: a copy for a cluster
widens `openTasks` to `null` and adds `incidentsAtLeast`, `failedJobsAtLeast`, `openTasksAtLeast`
and `unread`, and shows each count such a flag marks as a lower bound (`{ atLeast: n }`), never as
exact. Its counts per activity (`engine_activity_counts`) sum every version, an element's jobs
without retries a lower bound where its `failedJobsAtLeast` says so, its open tasks one where its
`openTasksAtLeast` does and `null` where a Camunda user task, or an element its diagram cannot tell,
runs and the cluster lists none, a called instance's latest incident unknown (`null`), an
`undivided` row's split too (its incidents together, its running a lower bound). Whether the
dashboard serves a cluster stays open until its reads are measured on a medium cluster with
Elasticsearch: the request-count golden of the Pulse repository's MCP server
(`apps/mcp-server/test/__golden__/request-counts-c8.json`) counts its requests on a loopback cluster
of that size, 89 for 14 days by day of a process of 19 versions, 32 of them counts of instances and
one of its jobs without retries, but not how long the cluster takes to answer them. Until then a
cluster takes the template's other variant, the process screen (`src/screen-app.tsx`, its sections
in `src/screen-sections/`), reads the JSON form of the web app's process screen
(`engine_get_screen`, `src/data/process-screen.ts`) and the diagram of the version it shows
(`engine_get_process_definition_xml`), which the server serves for an engine of every dialect, so
its numbers are the web app's process screen's: each version's running instances and those with
incident, and the shown version's counts per element, on its diagram and in its tables. Its example
is `pulse-order` of a local cluster, `fixtures/pulse-order.json`.

1. In `src/page.config.ts` set `VARIANT = "camunda8"` (`PAGE_TOOLS` follows it) and `PAGE_KEY`
   to the cluster's BPMN process id (`pulse-order` shows the example), and the title in
   `src/page.html`.
2. Record against a Pulse MCP server with a `camunda8` profile. In a clone of the Pulse
   repository, `pnpm --fail-if-no-match --filter @miragon/pulse-c8-adapter c8:up` starts a local
   cluster with its example processes (`pulse-order`, `pulse-dispatch`) and prints its profile;
   after `pnpm build` start the server with it on a port of its own, and record in the copy:

   ```sh
   ENGINES_JSON='{"profiles":{"c8-local":{"url":"http://localhost:18088/v2","flavor":"camunda8"}}}' \
     PORT=8410 pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server dev:server
   MCP_URL=http://localhost:8410/mcp pnpm record
   ```

   Delete the examples' recordings, `fixtures/miraveloLeasing.json`, `fixtures/pulse-order.json`
   and `fixtures/first-line.json`.
   The cluster's numbers do not move once it is seeded, and its ids change with every start.

3. Then as for the dashboard: edit the sections, `MCP_URL=… pnpm dev`, `pnpm shot`, `pnpm build`,
   `pnpm typecheck` and `pnpm test`. After you change a read, record again (in the Pulse
   repository also `templates/fixtures/claude-artifact/pulse-dispatch.json`, recorded so with
   `pnpm record -- --page pulse-dispatch`, then moved there).

## Your own connector

The third variant charts a read-only tool of an MCP server that is not Pulse, through the
viewer's connector to it: `src/connector-app.tsx`, its sections in `src/connector-sections/`, its
reads in `src/data/connector-reads.ts`, each with a zod schema that checks the answer and names
the connector, and its words in `src/connector-messages.ts`, German optional. The example reads a
support desk's open tickets and its tickets opened and solved on each of the last 14 days
(`desk_tickets_per_day`), one day of which the desk does not know: it shows as unknown, never as 0.
Its recording, `fixtures/first-line.json`, is of the template's stand-in for that server,
`test/support-desk.ts`, which `node test/support-desk.ts` serves. The page shows your server's
numbers as it sent them, and never adds up or rates numbers of two servers.

Before you start: the server is remote, reachable from Anthropic's IP ranges over HTTPS on port
443; on Team and Enterprise an Owner adds it as a custom connector and turns on artifact
connectors, and each viewer connects it at claude.ai/customize/connectors and allows the page;
every tool the page calls is marked read-only (`readOnlyHint`). A viewer outside the organization,
or one who opens a public link without signing in, sees the page without its sections' data. The
page names the connector by the name the Owner gave it, so it serves the viewers of one
organization.

1. In `src/page.config.ts` set `VARIANT = "connector"`, `PAGE_KEY` to what the reads pass your
   server (the example's queue), `CONNECTOR_NAME` to the connector's name as claude.ai lists it,
   and your server's tools in `VARIANT_TOOLS.connector`; the title in `src/page.html`.
2. Write each read in `src/data/connector-reads.ts` with its schema, and the fields it keeps in
   `src/data/connector-recorded-reads.ts`.
3. Record against a test tenant of your server, `MCP_URL` its address with `MCP_TOKEN` or a
   header as [Your own process](#your-own-process) says: `pnpm record`. Delete the examples'
   recordings, `fixtures/miraveloLeasing.json`, `fixtures/pulse-order.json` and
   `fixtures/first-line.json`.
4. Edit a section and its words in English and German on `pnpm dev`, then `pnpm shot`,
   `pnpm build`, `pnpm typecheck` and `pnpm test`, and publish the three files with your server's
   tools in the `mcp` capability ([Publish](#publish)).

A copy of this variant may delete the engine variants' files, `src/app.tsx`, `src/screen-app.tsx`,
`src/sections/`, `src/screen-sections/`, `src/messages.ts` and their reads and tests: the Pulse
repository builds and tests such a copy on every change. The UI kit's docs take the same steps:
[Your own connector](https://miragon.github.io/pulse/kit/connectors).

## A second connector

A page of any variant may read a connector beside its own: Pulse's numbers beside your CRM's, say,
or two of your servers. `CONNECTORS` in `src/page.config.ts` lists every connector the page reads
by an id of yours, `page` its own; add one beside it, its name as claude.ai lists it, whose server
it is and the tools the page calls there:

```ts
export const CONNECTORS = {
  page: { name: CONNECTOR_NAME, server: VARIANT_SERVER[VARIANT], tools: PAGE_TOOLS },
  crm: { name: "Acme CRM", server: "own", tools: ["crm_deals_per_day"] },
} as const satisfies Readonly<Record<string, Connector>>
```

1. A read of it names it, `reader.call(tool, args, { connector: CONNECTORS.crm.name, schema })`,
   and its tool takes a recorded read in `src/data/other-recorded-reads.ts`, whatever the variant:
   `pnpm typecheck` fails while one is missing. Put its sections behind a gate of their own,
   `<PageGate connector={CONNECTORS.crm.name}>`, beside the page's gate, which covers the page's
   own connector alone (`connector={CONNECTOR_NAME}`), so a refusal of one connector closes its
   sections alone.
2. Record: the recorder reads the page's own connector at `MCP_URL` and this one at
   `MCP_URL_CRM`, its id in capitals, signed in by `MCP_TOKEN_CRM` or a header as
   `MCP_HEADER_CRM__X_API_KEY` (two underscores before the header's name), under the same rules as
   the page's own. It refuses a connector whose server does not mark its tools read-only, sends
   each credential to its own server alone, and keeps each call under its connector's name, so one
   tool on two connectors stays two answers (`scripts/connectors.ts`).
3. `pnpm dev` replays each connector on its own (`?fail=crm/needs_reauth`), and live with
   `MCP_URL_CRM` set reads it there.
4. Publish with one entry of `mcp`'s servers per connector, `MCP_SERVERS` ([Publish](#publish)).

The page shows each connector's numbers as it sent them, and never adds up or rates the numbers of
two connectors. The tests that run the recorder start a stand-in of each connector beside the
page's own (`test/other-connectors.ts`), and `test/fixtures.test.ts` records each recording again
connector by connector, so a copy that adds one passes its own `pnpm test` once it records.
`test/connector-two-servers.record.test.ts` and `test/connector-two-servers.replay.test.tsx`
record and replay such a page over two stand-ins of the support desk (`test/two-desks.ts`), and
`test/connector-two-servers.bar.test.ts` runs that page's own typecheck and tests; the three run
while a copy keeps the `connector` example and reads no connector beside its own.

## How the page reads

The page reads through widget-shell's page reads, which its README describes ("A page's reads"
and "A Claude artifact" in `node_modules/@miragon/pulse-widget-shell/README.md`).
`src/artifact.tsx` mounts the page with `mountClaudeArtifact`, whose caller alone knows the
artifact runtime: it calls a tool on the viewer's connector named `CONNECTOR_NAME`. Each section
reads with `useSectionRead`, its key naming what it reads, so sections with one key share one read;
a call is kept 30 seconds and shared among the sections that show it, and a failure is worded in
English and German. `PageGate` says a refusal of the connector once for the page, and
`usePageReads` gives the bar its Refresh and freshness. `src/page.config.ts` lists `PAGE_TOOLS`,
every tool the page calls (its variant's of `VARIANT_TOOLS`), `src/data/process-dashboard.ts` the
dashboard's three reads, `src/data/process-screen.ts` the process screen's two and
`src/data/connector-reads.ts` the `connector` page's two, which share one call.

`engine_process_stats` counts the last 14 days of the viewer's time zone, a bucket a day. The page
names no engine, so the server reads its default one; on a server with several and no default, name
`engine` in each read's arguments. The server reads with the cockpit's builders, the process screen
with the web app's, and keeps each answer 30 seconds per caller (a Camunda 8 cluster's per engine,
for every caller). Every read of the engine variants serves an engine of every dialect.

## Publish

1. Set `CONNECTOR_NAME` in `src/page.config.ts` to the display name of the page's connector, as
   claude.ai lists it under Customize, Connectors.
2. `pnpm build`, then publish `dist/index.html` as the artifact's page with `dist/app.js` and
   `dist/pulse-ui.css` as its files.
3. After the first publish, declare the `mcp` capability as
   `{ "mcp": { "servers": [{ "server": "<CONNECTOR_NAME>", "tools": [<PAGE_TOOLS>] }] } }`, with
   exactly the tools of `PAGE_TOOLS` in `src/page.config.ts`, and one entry more for each
   connector beside the page's own: `MCP_SERVERS` holds them all, built from `CONNECTORS`. The
   runtime refuses a call to a tool its connector's entry does not name.

The runtime's refusals reach the page as pulse-ui's page error codes, which `?fail=` takes too.
Which runtime code becomes which page code, and what the viewer is told for each, is the table of
widget-shell's README, "A Claude artifact"
(`node_modules/@miragon/pulse-widget-shell/README.md`, the version this copy pins). A tool's own
error and any other code reach the page as the server's error, which widget-shell's
`describeError` words; `?fail=<tool>` fails a tool so.

## Geist

The page renders in the viewer's system font. For Geist, the font of the Pulse look, add Google
Fonts' stylesheet to `src/page.html`, before `pulse-ui.css`; the artifact's content security
policy lets no other host serve a font, and `test/bundle.test.ts` refuses any other host:

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link
  rel="stylesheet"
  href="https://fonts.googleapis.com/css2?family=Geist:wght@400;600;700&family=Geist+Mono:wght@400;600&display=swap"
/>
```

Every viewer's browser then loads the font from Google, and Google receives the viewer's IP
address with it: check that against your privacy policy (in the EU, the GDPR) before you publish.

## Rules the tests hold

ESLint does not reach a template, so `test/brand.test.ts` runs pulse-ui's brand gates over
`src/`: colours by role only, Lucide icons at 16 or 24 px, the type scale, the voice rules, the
product's words in the engine variants' catalogs, and no class beyond `pulse-ui.css`. The theme's
contrast in light and dark is pulse-ui's to hold, since a page cannot change it.
`test/app.test.tsx`, `test/screen-app.test.tsx` and `test/connector-app.test.tsx` mount each
variant's page as the artifact does on a recording of it (the page's own, else the template's
example while the copy keeps it) and hold a load to at most three calls (on `connector` to each
connector), the process screen's numbers to its form's, a day your server does not know to
unknown and a schema's refusal to its own sections, `test/connector-render.test.tsx` a section
whose content throws to itself, `test/connector-record.test.ts` the example's recording to what
`pnpm record` writes against the stand-in,
`test/bundle.test.ts` `dist/app.js` to one classic script without the MCP client
or the fixtures and `dist/index.html` to no host but Google Fonts', and `test/fixtures.test.ts` each
recording to what recording it again (`--from`) keeps: the fields the page reads, nothing the
diagram's engine runs, and an incident's message or the diagram's documentation as it came only
where the recording says `keepText`. It also holds each call to the tool list its server gave the
recorder (widget-shell's `recordingFindings`): a tool the list lacks or does not mark read-only,
arguments its input schema refuses or does not name, an answer its output schema refuses or a field
it does not name, by key paths and JSON types alone, so no `$ref`, no bound and no answer's
required key is checked, and a server that marks a writing tool read-only is not caught (MCP calls
annotations untrusted). Those lists come from the run that recorded the calls, so this catches a
recording edited by hand, not a server that changed since: `pnpm record -- --check` does
(`test/record-check.test.ts`). A recording made before the lists holds none, and its check shows as
skipped; `test/connector-record.test.ts` holds the example's to the desk's list now as well.
`test/settled-load.test.ts` holds each recording to numbers
that agree, and `test/live-dev.test.ts` the live `pnpm dev` to the tools of `PAGE_TOOLS` and its
credentials to the dev server, against a fake server. Against one too, `test/record.test.ts`
holds the recorder to a recording named by its page, from a server without engines, and to no
credential in a line or a recording, and refuses a copy that still sets `PROCESS_KEY`, which
`test/page-key.test.ts` holds `pnpm dev` and `pnpm build` to as well;
`test/credentials.test.ts` holds the credentials' rules, `test/credentials-connectors.test.ts`
each connector's variables and `MCP_SERVERS`, `test/live-dev-connectors.test.ts` the live
`pnpm dev` over two connectors, `test/credential-mask.test.ts` how a
value is found in a line and an answer, and `test/text-answers.test.ts` reads an answer in text
alone, or a top-level array, as the page's reads do. How a section reads, the
gate, the Refresh, the recorder and the runtime's caller are widget-shell's, held by its own
tests. `CLAUDE.md` names the rules a test cannot hold.
