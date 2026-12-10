# MCP App views

A view is what an MCP host draws in the chat for one call of a tool
([MCP Apps](https://apps.extensions.modelcontextprotocol.io/api/)). Your own MCP server shows one
on the kit, in the Pulse look and with its states and charts, beside Pulse's views. On the starter
the server's views share one bundle; a server in any other language serves a finished HTML document
per view instead.

## On the starter

A server on the starter ([Build your own server](../mcp/build-your-own.md)) builds its views into
one Vite bundle, whose entry mounts every view by the name of its tool (`mountViews`), and its boot
serves the document of each: the bundle inlined, a prelude that names the view, the server's own
origin in its CSP and Geist from it. The starter's `add-widget` skill walks through a view, its
tools and its test.

## A server in any language

A server in Python, say, ships one HTML document per view, built from an entry that calls
`mountView` of `@miragon/pulse-widget-shell/widgets`:

```tsx
import { mountView } from "@miragon/pulse-widget-shell/widgets"
import { TicketsView } from "./tickets-view"
import "./view.css"

mountView({ name: "desk_tickets_view", view: TicketsView })
```

`name` is the tool that shows the view: no prelude names it, and a host that drops the result's
`structuredContent` gets that tool run once more. Then the server:

- lists that tool with `_meta.ui.resourceUri`, the document's own `ui://` URI
  (`ui://desk/tickets.html`; the starter's boot serves `ui://views/`), and the flat
  `ui/resourceUri` older hosts read, for an Apps SDK host also `openai/outputTemplate` with the
  same URI, `openai/widgetAccessible: true` and `openai/widgetCSP` with the origins of the
  resource's CSP, and marks it `readOnlyHint`, since a host may run it again;
- lists the read the view calls on Refresh as a tool of its own, `desk_tickets_per_day` say, with
  no `resourceUri` (a host draws the result of a tool bound to a view instead of handing it back),
  marked `readOnlyHint`, with `_meta.ui.visibility` `["app"]` (`["model", "app"]` where the model
  reads it too), which lets the view call it, and `openai/widgetAccessible: true` for a call
  through the older `window.openai.callTool`;
- answers `resources/read` of the URI with the document, MIME type `text/html;profile=mcp-app`,
  `_meta.ui.prefersBorder: true`, since the kit's cards draw no frame of their own, and
  `_meta.ui.csp`, whose `resourceDomains` name the origins it loads from (your fonts', say), none
  for a document that inlines everything;
- answers the view's tool with the data in `structuredContent` and a sentence for the model in
  `content`, and the read with the data as JSON in its text.

A module on the starter brings such a document as its own resource, bound with
`showToolBinding(name, title, { resourceUri, csp })`, its read marked `appOnly` or `forViews`. On
either server it pays for that:

- **No shared bundle code.** The document carries its own React, kit and stylesheet, and every
  render loads them.
- **No host contexts of the bundle.** It runs its own copy of the view runtime, and nothing of the
  boot's document reaches it: no prelude, no origin added to its CSP, no fonts.
- **Its own CSP and fonts.** It serves Geist's two files (`GEIST_FONT_FILES`) itself, declares
  them with `fontFaces({ baseUrl })` and names their origin in `resourceDomains`; never
  `@miragon/pulse-ui/fonts.css`, which an inlining build embeds in every view. Without them it
  writes in the host's font, else the system's.

A test of Pulse's renders such a view from a server written by hand, with no part of Pulse's
boot (`apps/mcp-server/test-host/kit-view.spec.ts`).

## The build

The Vite config spreads `VIEW_BUNDLE_DEDUPE` of `@miragon/pulse-widget-shell/server` whole into
`resolve.dedupe`. React, TanStack Query, the kit, the view runtime and lucide-react must exist once:
a package manager installs a package once per set of peers, and each copy holds its own React
context, so a view that reads through another copy than its root's finds no host and no query
client and waits on "Loading…" for good. Never trim the list; a package of your own with a React
context goes after it.

The build writes one script and one stylesheet, every asset inlined, as the starter's
`templates/composed-server/server/vite.config.ts` does: `assetsInlineLimit` far above any asset,
`cssCodeSplit: false` and `codeSplitting: false` in `rolldownOptions.output`. A step after it, or
the server, writes both into the document, a `<script type="module">` and a `<style>`, with
`</script` and `</style>` escaped; `apps/mcp-server/test-host/kit-view-document.ts` does it. A document that sets
`html, body, #root { background: transparent }` shows the host's ground.

The stylesheet runs Tailwind v4 over the kit's compiled classes, never its browser bundles, and
over your sources, then takes pulse-ui's theme:

```css
@import "tailwindcss";
@source "../node_modules/@miragon/pulse-ui/dist";
@source not "../node_modules/@miragon/pulse-ui/dist/browser";
@source "../node_modules/@miragon/pulse-widget-shell/dist";
@source not "../node_modules/@miragon/pulse-widget-shell/dist/browser";
@import "@miragon/pulse-ui/theme.css";
```

## The view's data

The view gets its tool's `structuredContent` as `data`; `mountView` says waiting, a failed call and
a cancelled one, so the view draws its data alone. A read inside the view seeds from it,
`useViewData(data, key, "desk_tickets_per_day", args, true)`, and calls that read through the
host on Refresh or a retry. Loading, a failure and no data go through `ViewDataState`, whose retry
is required: a failure in the kit's words with the raw text under Details, and no Try again where
no retry helps. A section of a page runs in a view too: `useSectionRead` reads through the host,
its states in `SectionState`.

## What a view may not do

- **Read another server.** A view reads the server that shows it alone. A read that names another
  connector fails in its section before anything is sent, with no Try again; `mountView` takes
  `connector`, the name a section's reads give that server.
- **Write past the host.** A write is another tool of your server, which the view calls through
  the host as it reads, so the CSP names no `connectDomains`. The view's own tool stays a read. A
  destructive or bulk write of the starter's registrar answers a plan, which `useConfirmedWrite`
  shows in the view's dialog before it writes; it sends a write without one at once.

## What stays Pulse's

- **Engine data.** The cockpit and `@miragon/pulse-blocks` and `@miragon/pulse-screens` show a
  process engine's data only; your view shows yours with the kit's components and charts.
- **The boot.** The prelude, the view config, the font route and the origin in the CSP serve the
  views of a server on `createComposedServer` and its bundle.
- **The rest of the chat half.** `mountViews`, the view host, the hand-offs and
  `useConfirmedWrite` change with Pulse's chat views. `mountView`, `useViewData`, `ViewDataState`
  and their types are in the [kit surface](./index.md#the-kit-surface) instead.
