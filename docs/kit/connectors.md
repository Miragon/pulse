# Your own connector

A Claude artifact on the kit charts what a read-only tool of your own MCP server answers, through
the viewer's connector to it, in the Pulse look: the template's `connector` variant. Its example
reads a support desk's tickets per day.

## Before you start

- **A remote server.** claude.ai reaches it from Anthropic's IP ranges, over HTTPS on port 443
  ([custom connectors](https://support.claude.com/en/articles/11175166)).
- **An Owner adds it.** On Team plans only Owners add a custom connector, on Enterprise also a role
  allowed to (same source). Each viewer then connects it at claude.ai/customize/connectors.
- **Artifact connectors on.** An Owner turns on **Enable artifact connectors**, and claude.ai asks
  each viewer to allow the page
  ([Claude Code artifacts](https://code.claude.com/docs/en/artifacts#pull-live-data-with-mcp-connectors)).
- **Viewers in your organization.** Connector calls run for no viewer outside it and for none who
  opens a public link without signing in (same source, "How connector calls work for viewers"),
  and no local MCP server can be called (same source).
- **Read-only tools.** Every tool the page calls carries `readOnlyHint`, or the recorder refuses it
  (`pageToolRefusals`, `packages/core/widget-shell/src/ui/record-tool-calls.ts`).
- **One connector name.** The supported audience is Team or Enterprise with a connector an Owner
  added, so every viewer knows it by one name, the one the page calls. What a viewer sees whose
  connector has another name is not known yet.

## Nine steps

[The `pulse-artifact` skill](../mcp/claude-artifacts.md#the-claude-code-plugin) follows them.

1. **Clone and install.** Copy `templates/claude-artifact` out of a clone of the release's tag, as
   [Claude artifacts](../mcp/claude-artifacts.md#start-from-the-template) shows, and run
   `pnpm install`.
2. **Set `src/page.config.ts`.** `VARIANT = "connector"`, `PAGE_KEY` (what the reads pass your
   server, which names the recording), `CONNECTOR_NAME` as claude.ai lists your connector, and your
   tools in `VARIANT_TOOLS.connector`.
3. **Write the read with a schema** in `src/data/connector-reads.ts`. A count your server may not
   know is `z.number().nullable()`, so a renamed field fails its section loud:

   ```ts
   reader.call(
     "desk_tickets_per_day",
     { queue: key, days: 14 },
     { connector: CONNECTOR_NAME, schema: TicketsPerDay, asOf: (answer) => answer.readAt },
   )
   ```

4. **Record** against a test tenant: `MCP_URL=https://… MCP_TOKEN=… pnpm record`, or a header
   credential as `MCP_HEADER_X_API_KEY=…`. The fields the page reads join
   `src/data/connector-recorded-reads.ts`; a recording keeps names as they came.
5. **Edit one section and its catalogs.** Copy a file of `src/connector-sections/`; its words go
   into `src/connector-messages.ts`, German optional, falling back to English.
6. **`pnpm shot`**, then look at every screenshot in light, dark and at 390 px.
7. **`pnpm build`, `pnpm typecheck` and `pnpm test`.** The tests hold a load to three calls per
   connector, an unknown day to "—", a refused answer to its own section, and each recorded call
   to its recorded tool list (`recordingFindings`), `pnpm record -- --check` to your server's now.
   Nothing verifies `readOnlyHint`.
8. **Publish the three files**, `dist/index.html` as the page with `dist/app.js` and
   `dist/pulse-ui.css`.
9. **Declare `mcp`**, one entry per server with exactly its tools:
   `{ "mcp": { "servers": [{ "server": "<CONNECTOR_NAME>", "tools": [...] }] } }`.

The chart shows your server's numbers as it sent them, each through `chartValueOf`, never added up
or rated against another server's ([Charts](./charts.md#data-from-any-mcp-server)). A copy may
delete the engine variants' files: the repository builds and tests such a copy on every change.

## A second connector

A page reads a connector beside its own where `CONNECTORS` in `src/page.config.ts` names it: an
id, its name, server and tools, each tool with a recorded read in
`src/data/other-recorded-reads.ts`. A read of it names it,
`{ connector: CONNECTORS.crm.name, schema }`, and its sections sit behind their own `PageGate`
beside the page's, which names `CONNECTOR_NAME`, so a failure of one connector fails its sections
alone, naming it. The recorder reaches it at `MCP_URL_CRM`, signed in by
`MCP_TOKEN_CRM` or `MCP_HEADER_CRM__X_API_KEY`, and keeps each call under its connector's name;
`pnpm dev` replays it so, and `?fail=crm/needs_reauth` fails it alone. Step 9 declares one entry
per connector, `MCP_SERVERS`.

## When Claude Data fits better

Claude Data charts your connected data in no steps; the nine steps buy what
[the introduction](./index.md#when-claude-data-fits-better) lists.
