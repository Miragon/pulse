# CLAUDE.md (apps/web)

Rules for agents working on Pulse's web app (`@miragon/pulse-web`, private): the page a Pulse
server serves under `/app`, which shows the MCP server's views and screens of its own to a browser
signed in through the server's OAuth provider. It is an interface app of the Pulse monorepo; the
root `CLAUDE.md` holds the package rules of invariant 8, the ratchets and Verification,
`packages/core/ui/CLAUDE.md` the design rules of everything the page renders (deviations from the
guide, tones, numbers, icons, words, diagrams), `packages/core/widget-shell/CLAUDE.md` those of the
view runtime it mounts (states, lists, reads, the web session), and this file adds the web app's
own. What each address and screen shows, the frame and how the page moves are the record
`apps/web/docs/screens.md`; why, D10 of `apps/vscode/docs/adr/ui-foundation.md`. A path that does
not start at the repository's root is one of `apps/web`.

## Commands

Run them from the repository root.

```sh
pnpm --fail-if-no-match --filter @miragon/pulse-web build                 # the page into apps/web/dist
pnpm --fail-if-no-match --filter @miragon/pulse-web test                  # unit tests, build tests, coverage floors
pnpm --fail-if-no-match --filter @miragon/pulse-web third-party-licenses  # write THIRD_PARTY_LICENSES.txt again
pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server test:web       # the built page on the real server, in Chromium
```

The page imports widget-shell, pulse-ui and the engine connector's widgets: after `pnpm install`,
build them once (`pnpm exec turbo run build --filter=@miragon/pulse-web^...`, or `pnpm build`).
`test:web`'s scenarios are in `apps/mcp-server/test-host/README.md`; how the server serves the
page and the image holds it, `docs/web/architecture.md`.

## Rules

- A change to an address, the frame or what a screen shows updates `apps/web/docs/screens.md` in
  the same commit and replaces the text it supersedes, and `docs/web` where a user sees it (the
  root's Docs), so the record stays the one description of the page.
- What `src` imports is `web-is-a-page` and `web-names-screens-by-type` in
  `.dependency-cruiser.cjs`, whose messages list it; ESLint keeps the MCP Apps runtime out too.
- Every tool the page names is a read its server's forward admits a page's call to:
  `test/page-reads.test.ts` holds each tool name in `src` to a view tool, an app-only feed or a
  `forViews` tool of the admin golden of the tools/list payload, each with `readOnlyHint`.
- A new screen reads a screen feed of the engine module (`SCREEN_FEEDS`), never a write; a screen's
  diagram reads `engine_bpmn_xml_data`, and an incident the page knows by its id alone is found
  through the cockpit's `engine_incident_detail_data` (a cluster's through
  `engine_open_cockpit`, whose start opens it at its instance), each a read of every view
  (`test/page-reads.test.ts`).
- A page writes nothing (root invariant 6) and hands nothing to a chat, so the page mounts with
  `followUp: "none"` and fills no write slot of the blocks (`test/process-screen.test.tsx`,
  `test/instance-screen.test.tsx`, and test:web's `apps/mcp-server/test-host/web/page.spec.ts`).
- A screen of the page's own is no view of the engine module: it renders a screen feed with
  `@miragon/pulse-blocks`, and the router names it beside the route (`PageRoute`'s `screen`,
  `screenOf`).
- Where a screen shows a place of the cockpit's, the page claims that place (`ViewLocation.claims`,
  which the router answers from `screenOf`), so the embedded cockpit reports a move there and
  renders nothing; without the claim a drill ends in the cockpit's view of the same place
  (`test/router.test.ts`, `test/incidents-claims.test.ts`).
- A screen shows for an engine whose dialect has it on the web, decided on the frame's one read of
  the engine list (`src/screens/screen-shown.ts`, `test/screen-shown.test.tsx`), and any other
  engine keeps the cockpit's view, which says a refused profile's one state.
- An engine's sections, the incidents the page finds by id and the dialects with a verdict are
  tables (`src/frame/nav-sections.ts`, `hasVerdict`) that `test/nav-sections.test.tsx` holds both
  ways to what the server offers each dialect: the routes of `engine_open_cockpit`, the screen
  feeds it registers and the sections the cockpit's head shows, rendered.
- The navigation carries no counts and reads the engine list once, under the cockpit's own cache
  key, and no engine, so every number has one place and a page costs no read per engine (D10's
  point 1; `test/frame.test.tsx`).
- Every place of the cockpit's routes has an address `src/router/routes.ts` writes (`urlOf`) and
  reads back, ids as path segments and the query a view's state alone without its defaults:
  `test/routes.test.ts` fails on a view or an id of `engine_open_cockpit` without one. A screen
  of the page's own that no engine's view decides alone (the search, the incident screen across
  engines or narrowed to one) reads and writes its address in
  `src/router/own-addresses.ts`, never in a branch of `routes.ts`, which has used up its ESLint
  suppressions (`test/incidents-address.test.ts`, `test/incidents-claims.test.ts`).
- Every route the server serves the page under is a pattern of `src/pages.ts`, which the build
  writes into `dist/pages.json` for the server's boot (`test/pages-manifest.test.ts` boots a
  server over the build to hold both to each other).
- An address is public and stable from the first release that ships it (owner decision of
  2026-11-19): a change keeps the old one readable and replaces it by the new one in its entry
  for the transition (`test/routes.test.ts`, `test/router.test.ts`), and the old one leaves one
  minor version after the release that replaced it (owner decision of 2026-12-10). A path that
  leaves goes from `src/pages.ts`, and the server answers it with 404 as any address no page names
  (`/app/fleet`, a cause's `incidents/cause`, #671 S10; `test/pages-manifest.test.ts`); an old
  query under a page that stays is no longer read: the cockpit's query of a place with an address
  of its own names no page (the jobs of a key in a tenant too since 0.42.0), and
  `instances?process=…` is the engine's instances (`test/addresses-left.test.ts`). `/app/cockpit`
  leaves `src/pages.ts` only once the places it still names (an id no segment takes, an argument
  no address carries, an incident by its id alone) have another address.
- A link of the page is a real `<a href>` through `src/router/page-link.tsx`, so Ctrl or Cmd,
  Shift, Alt and the middle button stay the browser's, and the page moves by its router, never by
  a reload (D10's point 6; `test/page.test.tsx`, `test/router.test.ts`).
- Only the page's own moves (a link, Back, Forward) and a drill onto a place it claims hand the
  focus to the new view's `h1` (the router's `moves`, pulse-ui's `NavigationFocus`), while a
  filter, a scope, a tab or a version names the entry anew through the router's `refine` and
  leaves the focus where it is (WCAG 3.2.2; `test/router.test.ts`, `test/frame.test.tsx`).
- The page's one `h1` titles the document, `<h1> · Pulse` in the page's language, and the title
  follows it (`src/frame/layout.tsx`, WCAG 2.4.2; `test/page-states.test.tsx`).
- A close of the drawer never leaves the focus on the body: it goes to the first place that shows
  in the order of `src/frame/drawer-focus.ts` (`test/drawer-focus.test.ts`,
  `test/drawer.test.tsx`).
- No character key alone is a shortcut and nothing searches while typing (WCAG 2.1.4, D10's point
  6), and a search text longer than its feed takes (`SEARCH_TEXT_MOST`, the incident screen's
  `INCIDENTS_SEARCH_MOST`) is said next to its field and searches nothing, never cut
  (`test/search-limits.test.ts` holds each to its feed's schema).
- The reads across engines (the start page's engine screens, the search's finds, the incident
  screen's cause lists) go one call per engine at a time through `src/engine-lanes.ts`, and every
  other call at once, so an engine that hangs holds one of the browser's connections, never one per
  read (`docs/web/architecture.md`; `test/engine-lanes.test.tsx`,
  `test/engine-lanes.abort.test.ts`); the incident screen reads a Camunda 7 engine's verdict only
  once its causes answered and named incidents outside any process
  (`test/incidents-screen.test.tsx`).
- The start page reads an engine's verdict only once its engine screen's read answered, never
  beside it nor after it failed, so the verdict reads the root incidents on the floor that read
  filled, never a second statistics (`test/start-verdicts.test.tsx`); past a Camunda 8 cluster's
  cap the feed's own code (`isPastTheCap`) lets the start page and the engine's bar read it after
  that failure, since the server judges the cluster all the same (owner decision B of #941,
  `test/cap-verdict.test.tsx`).
- The page never decides a verdict and never sums a rate: it shows the server's verdict feed
  (`src/screens/engine/verdict-feed.ts`) and sums counts alone (the blocks' `useFleetSums`; the
  root's Contracts, "Never aggregate a RATE across engines").
- The root's honest numbers (invariant 7) hold on the page too: a figure it cannot know is a
  dash or a lower bound (`≥ n`), never 0 nor a verdict it did not read
  (`test/cluster-verdict.test.tsx`, `test/instance-tabs.test.tsx`).
- Nothing polls: a read older than 60 s runs again when the reader comes back
  (`src/screens/read-on-return.ts`, since TanStack's own refetch on focus follows the tab alone),
  never for a refusal no retry changes (`test/engine-screen.test.tsx`,
  `test/start-return.test.tsx`, `test/search-return.test.tsx`).
- A screen words a failure through `useErrorWords`, which takes the page's hints `BrowserViewHost`
  brings (`PAGE_HINTS`), so the chat's bundle never carries them
  (`apps/mcp-server/test/view-bundle.test.ts`).
- Every tool call of the page is `webToolCaller`'s POST to `/app/api/call` with the session's CSRF
  token, so no token ever reaches the page (root invariant 7, Caller identity; test:web's
  `apps/mcp-server/test-host/web/security.spec.ts`).
- No silent redirect: a session that ended or changed is said once, by the frame's notice, whose
  sign-in comes back to the page, and a view's read that meets it is a refusal no retry changes
  (`isPermanentError`; `test/session-change.test.tsx`, `test/page-states.test.tsx`).
- The sign-out goes only to a web address its answer names, never a script URL (`src/sign-out.ts`,
  `test/sign-out.test.ts`).
- `src/router/routes.ts`'s `COCKPIT_FLAGS` copies the cockpit tool's boolean arguments, which
  `test/cockpit-flags.test.ts` holds to the tool's input schema as the engine module registers it.
- The page's words live in `src/messages` (`en.ts`, `de.ts`; `test/messages.test.ts`), its brand
  gates in `test/brand-gates.test.ts` (root invariant 6).
- A case that converts between this browser's wall clock and an instant (`src/router/wall-clock.ts`
  and what calls it) runs on every clock (`onEveryClock` of `test/time-zones.test-support.ts`: the
  runner's, Berlin's and Los Angeles'), and `test/wall-clock.test.ts` pins the instants on both
  sides of each zone's change to summer time, because CI and the agent VMs run in UTC, where a
  conversion that drops the offset passes.
- Only files under the build's `assets/` are served: anything the page loads is imported, so Vite
  emits it there under a hashed name; nothing is inlined (`assetsInlineLimit: 0`), no script runs
  inline (the server's Content Security Policy allows the page's own scripts only), and `public/`
  stays empty.
- `vite.config.ts` spreads widget-shell's `VIEW_BUNDLE_DEDUPE` whole (root invariant 4):
  `test/bundle-graph.test.ts` holds the page to one copy of each, to the app root and its page view
  without the chat's root, to the screens' blocks and format without a screen's builder or the
  engine contract, and to no MCP Apps runtime, no server half of widget-shell and no transport.
- The page's gzip ceilings are `test/__golden__/bundle-budget.json` (`test/bundle-budget.test.ts`),
  its licence list `THIRD_PARTY_LICENSES.txt` (`test/third-party-licenses.test.ts`, written by the
  `third-party-licenses` script), its coverage floors `vitest.config.ts`: the root's Contracts and
  ratchets.
