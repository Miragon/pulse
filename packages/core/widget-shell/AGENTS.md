# AGENTS.md (packages/core/widget-shell)

Rules for agents changing `@miragon/pulse-widget-shell`: the tool registrar and boot of every Pulse
server (`./server`) and the view runtime of the chat's widgets, the web app and a Claude artifact
(`./widgets`, `./claude-artifact`). The root `AGENTS.md` holds the invariants, the kit surface's
golden, the budgets and Verification; [README.md](README.md) says what the package offers,
[CONTRIBUTING.md](CONTRIBUTING.md) how each part works and what may import what.

Read the last two sections before you write a view in another package too: the engine module's
widgets and the web app's screens stand on this runtime. A block of `packages/core/blocks` never
imports it and takes its table as a slot. A path that does not start at the repository's root is one
of this package.

## The server half

- **One check of `Host` and `Origin`**: the boot's edge guard (`resolveHttpEdgePolicy`). Never add
  the SDK's `hostHeaderValidationResponse` or a transport's `allowedHosts` beside it: a second list
  knows nothing of `MCP_ALLOWED_HOSTS` and `MCP_ALLOWED_ORIGINS` and refuses what the operator
  allowed. No gate sees one.
- **Readiness never probes an engine** (`src/health.ts`): an engine's outage would take the server
  out of rotation and turn an error the tools report into silence. No gate sees such a check.
- **Metric labels stay bounded**: tool names, known routes, outcomes, never a user, an argument or a
  path as sent, since each value is its own time series. `src/metrics.test.ts` and
  `src/composed-server.paths.test.ts` hold the route label, review holds a new one.
- **The web app's session is no second identity**: its cookie is no credential at `/mcp`
  (`src/web/separation.test.ts`), and a page's call goes there with the session's own access token,
  only for a read a view calls (`src/web/forward.test.ts`, `apps/mcp-server/test/web.e2e.test.ts`).
- **Geist comes from this server, never from a font CDN**, which would learn who opens a view; no
  gate sees a `<link>` to one. The order is Geist, the host's font, the system's, and nothing waits
  for a font (`src/font-assets.test.ts`, `src/composed-server.fonts.test.ts`,
  `packages/core/ui/src/theme/theme-css.test.ts`).
- **A customer's module may bring a finished HTML document of its own** (`showToolBinding` with
  `resourceUri` and `csp`) and pays for it: no shared bundle code, no host contexts of the bundle,
  its own CSP and fonts (`docs/kit/views.md`). The boot adds none of it.

## The view runtime

- **No name of pulse-ui leaves this package**: `./widgets`, `./claude-artifact` and `./testing`
  export only what touches the host or a tool call (`src/pulse-ui-overlap.test.ts`), so a piece has
  one import path. The rest belongs in `packages/core/ui`.
- **A view follows the host's theme, without a host the system's** (`src/ui/host-context.test.ts`).
  It gets no theme switch of its own (owner decision); no gate sees a new one.
- **A composed view is one component that composes its widgets** (`ViewStack`), never a layout the
  server sends: a view tool's `structuredContent` is the view's data alone
  (`src/view-results.test.ts`), and nothing in the bundle renders a layout.

## States, lists and reads

- **Loading, error and empty go through `ViewDataState` or `QueryFallback`**, whose `onRetry` is
  required: a forgotten error branch leaves a skeleton for good, an error without a retry is a dead
  end. No gate sees a widget that uses neither.
- **Hand them the loaded content as `children`**, with `refreshing` while a new read runs: the
  content stays, `aria-busy`, and only a first load shows a skeleton, after 400 ms
  (`src/ui/view-data-state.test.tsx`, `src/ui/query-fallback.test.tsx`).
- **`describeError` words every failure**, the raw engine text only under Details. A refusal no
  retry changes (`isPermanentError`) is not retried and offers no Try again
  (`src/ui/tool-query.refusal.test.tsx`).
- **Panels that fail alike say it once.** Sections under pulse-ui's `SectionStateGroup` do
  (`packages/core/ui/src/components/SectionState.test.tsx`); elsewhere review holds it.
- **What stands in for a view's content keeps its bar and title**, or the page loses its one `h1`:
  give `useDetailView` its `title` (`src/ui/use-detail-view.test.tsx`). Any other guard is checked
  only where a test renders it.
- **A list is a `ListTable`** (in groups `GroupedListTable`): it scrolls in its own named region
  (`ariaLabel`), so the document never scrolls sideways (WCAG 1.4.10;
  `src/ui/list-table.test.tsx`, `test:host` for the views it opens). No gate sees a `<table>` of
  your own.
- **A paged list of the chat composes `usePagedListView`** (without a search box `usePagedViewData`
  or `useCursorViewData`), `PagedRows`, `ListTable` and pulse-ui's `PagedListFooter`
  (`packages/connectors/engine/engine-connector/src/inline-fit-wiring.test.ts`).
- **What you say about rows reads the answer on screen, never the request**: counts, "no match" and
  the model context come from `firstPage`, `total` and `interacted`, since the old rows still stand
  while a new search runs (the hook: `src/ui/use-paged-list-view.test.tsx`; a widget: review).
- **A page outside a chat** reads each section as the README's "A page's reads" says.
