# The web app's screens

- Status: accepted
- Last reviewed: 2026-12-11 (the cockpit's query of a place with an address of its own and
  `instances?process=…` are no longer read, owner decision of 2026-12-10); 2026-12-10
  (`/app/fleet` and a cause's old address leave the pages, the server's 404 there, #671 S10);
  2026-12-09, last (the start page's, the process screen's and an incident's ways into the
  incident screen, #671 S8); 2026-12-09, later (an engine's incidents and a cause in the
  incident screen, #671 S7b); 2026-12-09 (the incident screen over every engine, #671 S7a; moved here from the
  web app's agent file on 2026-12-08, #838: what the page shows and how it moves, as built)

## Context

The web app (`apps/web`, `@miragon/pulse-web`, private) is the page a Pulse server serves under
`/app`, which shows the MCP server's views to a browser signed in through the server's OAuth
provider, in a frame of its own with screens of its own. Why each part is so is D10 of the UI
foundation record (`apps/vscode/docs/adr/ui-foundation.md`, decided on 2026-11-19); this record
says what the page does as built: its addresses, how it moves, its frame, each screen, the reads
across engines and its session. The rules an agent follows here, each with its gate or its
reason, are the agent file's (`apps/web/CLAUDE.md`); how the server serves the page, its session
and its forward, `docs/web/architecture.md`; the scenarios `test:web` runs,
`apps/mcp-server/test-host/README.md`. A path that does not start at the repository's root is
one of `apps/web`.

## Decision

### Addresses

One page, `index.html`, serves every route of the server that serves it, each the canonical
address of a view (`src/pages.ts`):

- `/app`: the page's start page (below), every engine side by side and the server's boards, at
  the place of the cockpit's landing, `view: "landing"`, which it claims, as it claims the
  cross-engine overview's, `view: "fleet"`, which the start page replaced; with one engine and no
  board that engine.
- `/app/search?q=…`: the page's search across engines (below), `q` what it searches, trimmed; a
  place of the page's alone, no view of the cockpit's (`src/router/search-address.ts`).
- `/app/incidents`: the incident screen over every engine (below);
  `?process=<key>&tenant=<id>&element=<id>&type=<word>&signature=<text>&before=<instant>&q=…`:
  its filter, a tenant beside a process alone, the search trimmed, a cause's incidents where
  element, type and signature name one; a value the feed would refuse (a search longer than it
  takes, a time that is no ISO 8601 date, no day of the calendar such as 2026-02-30 or no clock
  time such as 24:00) is left out, and so is a time in a form the page never writes (no seconds,
  a `+0200` offset) although the feed takes it, which costs nothing, since every time the page
  writes keeps its form (`test/search-limits.test.ts` holds the times the address keeps to the
  feed's schema over its samples, both ways in the page's forms); a place of the page's alone,
  `{ view: "all-incidents" }`, which no view of the cockpit has, reports or claims
  (`src/router/incidents-address.ts`, read beside the search's address through
  `src/router/own-addresses.ts`); narrowed to an engine at the engine's incidents (below).
- `/app/boards/<id>`: a board, the tool refusing an id the server shows no board for.
- An engine's views under `/app/engines/<engine>`:
  - its processes at the engine's own address, the page's own engine screen (below;
    `?scope=incident&q=…`: its list's filter; a Camunda 8 engine's too); a refused profile shows
    its one state there instead, the cockpit's, started on the landing, which every server's tool
    takes, and an engine the server does not configure the page's refused start:
    `src/unknown-engine.tsx` says it in the view's place where the landing's start data does not
    name the engine (the engine connector's `cockpitNamesEngine`), so the cockpit never falls
    back from it and the address stays;
  - `processes/<key>`: the page's process screen (below);
    `?tenant=<id>&version=<n>&scope=incident|ended|all&element=<id>&key=<key>&var=<name~operator~value>`:
    the process's tenant (a process is a key in one tenant, F17: only where it has one, so a
    process without a tenant keeps its address; the screen's `ScreenProcess`,
    `src/screens/process/screen-process.ts`; a key alone reads as engine-core's `ProcessTenants`
    names it, and where that is a tenant's process the address gives way to its `?tenant=` in
    its entry, `src/screens/process/tenant-address.ts`), the version, the instance list's scope,
    element, exact business key and variable conditions (a date as its instant with its
    offset), `scope=incident` also the address of the cockpit's process view with its incidents in
    focus; the page claims that view and the cockpit's list of a process's instances, both written
    to this address (`urlOf`, the list's tenant the process's, its exact business key and variable
    conditions the list's); under `/app/cockpit` the cockpit's `variables` are their JSON;
  - `instances`: the engine's instances, the cockpit's view, which reads no process (an old
    `?process=<key>&tenant=<id>` is dropped as any parameter it does not read);
  - `instances/<id>`: the instance screen (below); `?tab=history|incidents|waiting|variables`:
    its tab, `?tab=history` the cockpit's history;
  - `instances/<id>/incidents/<id>`: the instance screen with that root incident in focus;
  - `incidents`: the incident screen narrowed to the engine (#671 S7b), with `/app/incidents`'
    query, at the place of the engine's section Incidents, `{ view: "incidents", engine }`,
    whatever it is narrowed to; the page claims that place and a cause's, `{ view:
"cluster-detail", engine, activityId, incidentType, messageSignature }`, both written to this
    address (`urlOf`, the `activityId` the element as it is, which the cause list's feed reads as
    its element where it names a Camunda 7 multi-instance body);
  - `jobs` (`?process=<key>&tenant=<id>&failed=true`): the cockpit's jobs, a process's where
    `process` names its key, in the tenant `tenant` names beside it (the cockpit's `onlyTenant`,
    which a process whose key is in other tenants too narrows its jobs to; `tenant=` the jobs in
    none, since an empty id is no tenant's; read beside a process alone, as the incident screen
    reads a tenant, `src/router/query-params.ts`), so the list reopens as it was on a load and a
    reload (owner decision of 2026-12-11); `failed=true` those without retries.
- The server's own `/app/signed-out?reason=…`.

Ids are path segments (`encodeURIComponent`), the query carries a view's state alone, its
defaults left out. The addresses are public and stay stable from the first release that ships
them: a change keeps the old address readable and replaces it by the new one in its entry for the
transition period (owner decision of 2026-11-19), and the old one leaves one minor version after
the release that replaced it (owner decision of 2026-12-10). `/app/fleet`, the cross-engine
overview's old address, and `incidents/cause?activity=…&type=…&signature=…`, a cause's, left
`src/pages.ts` so (#671 S10), and the server answers them with 404, as any address under `/app`
that names no page. The old addresses under a page that stays left in 0.41.0, the last of them in
0.42.0, and the server still serves the page there (`test/addresses-left.test.ts`): the cockpit's
query of a place with an address of its own (below) and the engine's instances narrowed to a
process, which the process screen has shown at the process's own address since 0.30.0 (its tenant
since 0.35.0), though the cockpit's drill to them still wrote the old address until 0.40.0.

A place no address names whole keeps the cockpit's query under `/app/cockpit` (one argument of
`engine_open_cockpit` per parameter, so the tool refuses one it does not take and the page shows
why): an id that can be no segment (empty, `.`, `..`) for good, an argument no address carries
(one without a value, null, that its address does not carry, as the jobs' carries their tenant in
none, is left out, so the place is named without it), and an incident the
cockpit names without its instance, which the page then leads on to the instance that holds its root, the entry
named anew (`src/screens/instance/incident-resolve.tsx`: through `engine_incident_detail_data`,
Camunda 7's, a copy at a call activity to its root in the instance it called; a Camunda 8
cluster's through the cockpit's start of its incident view, which opens at the instance that
holds it, `INCIDENT_AT_INSTANCE`). The page reads `/app/cockpit`'s query only where it is the
place's own address (`readCockpit`): a query of a place with an address of its own, every view's
address before the page's own (0.30.0), names no page, so the
page reads it as the start page at `/app`, in its entry before the session is read and on Back
and Forward. The last to leave was the jobs of a key in a tenant: their address came in 0.41.0
(owner decision of 2026-12-11), when the cockpit's query the page wrote for them from 0.35.0 to
0.40.0 (`view=jobs&…&processDefinitionKey=<key>&onlyTenant=<id>`, which the tool refused then)
still named them, replaced by their address in its entry; it left in 0.42.0, one minor version
later, and names no page since (`test/addresses-left.test.ts`). `/app/cockpit` leaves
`src/pages.ts` only once the places it still names have another address.

`src/router/routes.ts` reads a route and writes a place's address (`urlOf`);
`test/routes.test.ts` leads every place of the cockpit's routes through its address and back. The
build writes `src/pages.ts` into `dist/pages.json`, which the server reads at boot, and
`test/pages-manifest.test.ts` boots a server over the build to hold both to each other.

### Navigation and history

The page navigates itself (`src/router/router.ts`): the view reports each place it reaches, a
drill or a section a new entry of the browser's history, its first place and a move inside a view
the current one, the cockpit's memo of its trail kept in the entry's state, the same place keeping
the address the reader is on. Back, Forward and a link of the page (`src/router/page-link.tsx`: a
real `<a href>`, which Ctrl or Cmd, Shift, Alt and the middle button leave to the browser) hand the
view the entry's place, and an entry it does not go to itself starts the view anew there
(`PageView` under a new key), never a reload, with the memo that entry kept (`location.start`), so
Back from a screen of the page's or a reload keeps the way back to the board and the crumbs'
names. A screen keeps state of its own the address leaves out in its entry (the router's `kept`
and `keep`).

Each of the page's own moves (a link of its navigation, Back, Forward) hands focus to the new
view's `h1` (the router's `moves`, pulse-ui's `NavigationFocus`), as does a drill the view
reports to a place the page claims (its engine screen), which the page shows anew; never another
move the view reports. A move inside a view or a screen (a filter, a tab, a version the process's
picker picks; the router's `refine`, in the entry or a new one) leaves it where it is. The incident
screen stays one screen whatever it narrows to: a cause, a process alone and a way on are new
entries that move the focus to the heading (`navigate`), an engine (which moves the address
between `/app/incidents` and the engine's incidents) or a process picked in its filter bar a new
entry that leaves the focus at the select (`refine` with `push`), a type, a chip, Show older, the
search and Clear filters name the entry anew (`refine`).

A page's one `h1` (a view's, the view frame's failure in its place, a state page's reason) titles
the document, `<h1> · Pulse` in the page's language, and the title follows it as the user moves on
inside the page (`src/frame/layout.tsx`, WCAG 2.4.2); before a view shows its heading the route's
title stands (a board's page names the board's id from the URL, its title arriving with the view's
heading; any other Pulse).

A page with a session starts with a skip link to the content's heading, seen only while it has
focus, which writes no fragment into the address: the tab order is the skip link, the side (its
search, then the navigation), the content.

### The frame

The frame of a page with a session (`src/frame`) is the editors' look, one bar per view and no
app bar above it: a side navigation (`src/frame/navigation.tsx`, pulse-ui's `SideNav` in a `nav`
landmark named Pulse, 15rem beside the view from 64rem on), above it the search for an instance
across engines (`src/frame/search-form.tsx`: a `search` landmark with one field, its hint that the
search is exact; Enter goes to the search's address, nothing searches while typing and no single
key starts it, WCAG 2.1.4; a text longer than the search's feed takes, `SEARCH_TEXT_MOST`, which
`test/search-limits.test.ts` holds to the feed's schema, is said next to the field it marks
invalid and searches nothing, never cut; on the search's page it shows what was searched), with
the start page (every engine side by side) and under it Incidents, the incident screen over every
engine (Lucide's `TriangleAlert`, no count; current at `/app/incidents` whatever its filter and
nowhere else, not at the cockpit's incidents without an engine: `allIncidentsAt` of
`src/frame/nav-sections.ts`), the
engines by environment (where the server names environments) with the open one's sections, the
boards, and at its foot who is signed in and the sign-out.

The sections an engine opens are its dialect's on the web (`src/frame/nav-sections.ts`: Camunda
7's processes, the page's engine screen at the engine's own address where the cockpit's head had
its overview, then its incidents and jobs; Camunda 8's processes since 2026-11-21, since the
page's screens read the engine contract in every dialect, its incidents since 2026-12-01, the
cockpit's incidents route reading a cluster (#767 C2); since #671 S7b either dialect's incidents
are the incident screen narrowed to the engine, its section Incidents current there whatever it
is narrowed to, which `test/nav-sections.test.tsx` holds to the cause list's feed the server
registers for the dialect; and its jobs since 2026-12-07, the
cockpit's jobs route reading a cluster (#841 J4), `?failed=true` too; an incident known by its id
alone follows `INCIDENT_BY_ID`, the dialects `engine_open_cockpit` opens the incident view on (a
cluster's at its instance, `INCIDENT_AT_INSTANCE`, #767 C7); `test/nav-sections.test.tsx` holds
the table to the routes `engine_open_cockpit` offers each dialect alone, to the screen feeds the
server registers for it, both ways, and to the sections the cockpit's head shows an engine of
each dialect, rendered; a dialect the page knows no screen of says it shows on boards only). A
refused profile shows the warning mark of a refused profile and says refused, and opens its one
state, which stands under a bar of its own on the page, the engine's name its h1 and the
cockpit's Refresh its action.

An engine's entry opens its processes, its address the same wherever the page is: the chat's
engine switch, which keeps the open section and a process the other engine deploys (N7), is the
head's, which the page hides. Every entry is a real `<a href>` of the router
(`src/router/page-link.tsx`), the current place `aria-current="page"` with the 2 px edge in
`--interaction`. The navigation carries no counts: it reads the engine list once
(`engine_list_engines` under the cockpit's own cache key, so the page and its cockpit share one
read per page view) and no engine.

Under 64rem a drawer holds it (`src/frame/drawer.tsx`, pulse-ui's `Dialog` from the left: its
scrim, its focus trap, Escape) behind a menu button, the first element of every view bar (the
page's chrome, `PageView`'s `chrome`, which makes the cockpit leave its head to the frame: the
sections and the engine switch are the navigation's, the way across engines the start page's, the
Refresh the view bar's) and of the page's own row where a view shows no bar (its frame's states, a
refused start). An entry, Back and Forward close it and the focus goes to the new view's heading,
never back to the menu; a window grown to 64rem closes it too, and that or any other close
(Escape, a sign-out from it that did not go through, so its notice shows) gives the focus to the
first of these that shows: the menu that opened it, the page's menu that shows now, the
navigation's entry of the current place, else the navigation's search field, never the body
(`src/frame/drawer-focus.ts`).

The view takes the width beside the navigation on a sheet 16 px off its edges (edge to edge under
40rem), as high as the window; the session's notice stands once above the view's bar.

### Reads across engines

The reads across engines, the start page's engine screens, the search's finds and the incident
screen's cause lists (a cause's later pages too; narrowed to an engine, its alone), go one call per engine at a time (`src/engine-lanes.ts`, around the page's caller in `src/start.ts`;
`test/engine-lanes.test.tsx`): the next once the one before answered or failed, across the page's
moves too, so an engine that hangs holds one connection, never one per read (the browser's cap
and a proxy's HTTP/2: `docs/web/architecture.md`), and the other engines' rows show beside it; a
call that asks what a queued one asks joins it.

A read no reader waits for any more (the reader left the page or searched anew: TanStack's
signal, which widget-shell's reads hand the caller, `test/engine-lanes.abort.test.ts`) leaves its
lane unsent where it was queued and is aborted where it was sent (`webToolCaller` aborts its
request, the server answers 499), so the call behind it goes out at once and the read shows no
failure. A drill from the start page into an engine's screen, or Back to it, reads the engine
once: the screen it goes to reads the same and takes the read under way over (widget-shell's reads
hold a call their last reader left one macrotask, `test/drill-reads.test.tsx`).

Every other call of the page goes out at once, the verdict too (the start page reads it after its
engine's figures), so a screen of one engine reads its feeds side by side.

### The start page

The page's start page (`src/screens/start`, D10 of 2026-11-19, since 2026-11-21) stands at `/app`,
in the place of the cockpit's landing and of its cross-engine overview, which it claims
(`ViewLocation.claims`: the cockpit, where a drill or its trail leads to either, reports the place
and renders nothing, and the page shows its start page).

It shows every engine of the frame's one read of the engine list side by side, a row each from
that engine's engine screen (`engine_screen_processes_data`, the engine screen's own read under
its own cache key, so the start page and an engine's screen show one read; one call per engine,
all at once, as the search reads each engine, each engine's failure its own), summed in the
browser with the blocks' `useFleetSums` (the screens' `FleetSums`, which a page names by type
alone: counts only, never a rate): the blocks' `EngineTable` (the engine, its state, its product,
its processes, running instances, instances with incident and open root incidents, each the
figure its engine screen shows, the incidents its rows' summed, a lower bound where a cluster
stopped counting; under 40rem the engine, its state, with incident and incidents), Camunda 8's
clusters among them.

The column State (`withVerdict`) is an engine's live verdict as the server decides it (the
contract's `Verdicts` over its open root incidents by `ENGINE_HEALTH_*`, the chat's overview's, a
Camunda 8 cluster's as exported, #767), read per engine through the app-only feed
`engine_screen_verdict_data` (`src/screens/engine/verdict-feed.ts`: `hasVerdict` names the
dialects the server decides one for, Camunda 7's and 8's, which `test/nav-sections.test.tsx`
holds to the feeds it registers per dialect), once the engine screen's read answered and again
after each new answer of it, never started while the screen reads (a retry of it paused in a
hidden tab included) nor after a failed read of it (`judges` and `useVerdictsAfterScreens` in
`start-reads.ts`, `test/start-verdicts.test.tsx`), so an engine that hangs holds one connection
and the verdict reads its root incidents from the screen's list of processes on the server's
floor, never a second statistics; but past a Camunda 8 cluster's cap of 10,000 processes, where
the screen's feed fails under its own code (`[PAST_THE_CAP]`, `isPastTheCap` in
`src/screens/engine/engine-feed.ts`) and the server judges the cluster as its status does (owner
decision B of #941), the verdict reads once that failure stands, its retries done, and again after
each new one, its row "not read" with its strip and the verdict beside (`test/cap-verdict.test.tsx`); a verdict's read under way, its retries included, goes on
beside the screen's new read (a Refresh or the reader's return during it), its answer shown at
once, and counts for the screen's answer (the connections that takes:
`docs/web/architecture.md`).

The State shows its mark of its own shape in the kit's verdict tone (an ok engine's dot, a
degraded one's triangle, a critical one's crossed circle, the mark alone under 28rem of the
table) and its word (Stable, Degraded, Critical, Empty for an ok engine with nothing deployed, as
the chat's overview badge says it), a failed read's icon and word in the engine module's words
of a failed read (`readFailureOf`) and pulse-ui's name and tones of one (`ReadFailure`,
`READ_FAILURE_TONES`), never the verdict read before it, its figures kept; a cluster that lists
the server no process a dash that says there is no process to judge (the feed's `status` null,
the blocks' `unjudged`, `test/cluster-verdict.test.tsx`), never Stable or Empty; a page's ended
session a quiet dash. The page never decides a verdict.

The root incidents outside any process a verdict judged (the feed's `outsideAnyProcess`,
`outsideOf`) show under the bar, one strip per engine named by it (the blocks'
`OutsideAnyProcessNotice`, `src/screens/start/start-outside.tsx`), never summed into the table's
incidents, which are its processes' and then say so (each row's `outside`, the column "Incidents
in processes").

Below the table: what runs where on the engines read where the server has more than one, once
every engine settled (the blocks' `ProcessesByEngine`: each process's running instances per
engine, its instances with incident over all of them, the note that engines run different
processes so the view shows counts, never rates, the engines not read named under it); the
server's boards (`start-boards.tsx`: a row per board, its title and engines, opening its page;
the files that give no board with their count of problems).

Its bar: All engines as the h1, how many engines the server configures and refused, the Refresh
(the engine list and every engine again), Incidents (the incident screen over every engine, a link
of the page in a new entry, whether an engine holds an open incident or none, since under 64rem the
navigation's entry sits in the drawer; #671 S8), when the numbers were read (the oldest answer). An
engine whose read failed keeps its row (not read, a dash per figure) and a strip under the bar
says why in the kit's words (`src/screens/engine-failure.tsx`, which the search's strips take
too), from its first failed attempt while the query client retries behind it; a refused profile
is read nothing of, its row says so and its strip the server's refusal in the server's words
(`refusalOf` in `src/engine-list.ts`, the engine module's `ENGINE_PROFILE_REFUSED` text from the
list's reason, which the search says too). A row opens its engine's screen (a refused profile's
one state), a board row its page, by the one row convention.

A server of one engine (or one refused profile) and no board shows that engine in its place
(`onlyEngineOf`, the router's `refine` with `replace`, so the focus stays where the page starts
and the skip link the first stop), reading nothing itself, as the cockpit's landing did. An engine
read over 60 s ago runs again when the reader comes back (each by its own last read, once for
both of a return's events, `test/start-return.test.tsx`), and nothing polls; the frame's list is
read again by a screen that mounts only where it went stale, never where a read met a refusal no
retry changes (`useEngineList`). What runs where says it reads while an engine still reads, with
its skeleton (widget-shell's `QueryFallback`). It writes nothing and hands nothing to a chat; the
page scrolls (no `fill`).

### The engine screen

The page's own screens (`src/screens`, owner decision D10 of 2026-11-19) start with the engine
screen (`src/screens/engine`): at an engine's own address an engine's processes, each with its
latest version, its running instances, its instances with incident and its open root incidents
over every version (the column Incidents, the contract's `incidents`, a lower bound as one where a
cluster stopped counting; the legend of the counts beside the search), the blocks the editors'
engine tab renders (`ListFilterBar`, `ProcessTable` and `useProcessList` of
`@miragon/pulse-blocks`, worded by their own catalog) over the engine screen's feed
(`engine_screen_processes_data`, an app-only read of the engine contract in every dialect, the
numbers the editors' adapters build of the same answers), with the page's slots
(`src/screens/slots.tsx`: widget-shell's `ListTable` with a `ListRow` per row, which links to what
it opens, `NamedId`, the router's address of a target).

The scopes and the search derive the rows in the browser and read nothing, and ride in the
address (`?scope=incident&q=…`, the defaults left out): each pick names the entry anew through the
router's `refine`, which keeps the screen and the focus where they are, and Back, Forward and a
reload show the list as it was left (a move between two entries of the screen keeps it, with the
entry's filter). A row opens its process (the page's process screen, a new entry), Ctrl or Cmd
with a click or Enter and a middle click open it in a new tab, Ctrl or Cmd with C copies its BPMN
process ID.

Its bar names the engine (its h1) and its product (an em dash where the engine did not say it),
the page's menu first, the Refresh, Copy link and the engine's own web app where the profile or
the provider knows its address (`ScreenActions` of `src/screens/screen-chrome.tsx`, which the
process and instance screens' bars take too: Copy link puts the address bar's address, which the
router keeps canonical, with the screen's state on the clipboard and says so in a toast, or that
the browser refused it, `test/copy-link.test.tsx`), and when the numbers were read. A read older
than 60 s runs again when the reader comes back to the page, its window focused or its tab shown
again (`src/screens/read-on-return.ts`, since TanStack's own refetch on focus follows the tab
alone; a page of several reads decides per read), once for both, never for a refusal no retry
changes, and nothing polls.

An engine's bar shows its live state as the header's badge (the blocks' `EngineVerdictBadge` over
the verdict feed, the start page's column State in a badge: its read apart once the numbers show,
so its failure never hides them and a first load that fails says so once, in the screen's state,
read again with the screen's Refresh and on the reader's return; past a cluster's cap, as on the
start page, once the screen's failure there stands, the failure shown beside it), and under the bar the root
incidents outside any process that verdict judged (`OutsideAnyProcessNotice`); a cluster's shows
none where the server could decide none. It writes nothing.

Its states follow `packages/core/widget-shell/CLAUDE.md`, a refused profile and an engine whose
dialect the server does not read among the refusals no retry changes, and a failed refresh over the
numbers on screen a strip under the bar; a Camunda 8 cluster the screen cannot read as it is set up
(below 8.9, without secondary storage: c8-core's words after the contract's `[misconfigured]`) in
the page's own words with its fix, on a first load and in a refresh's strip alike, the server's
under Details (`src/screens/cluster-problem.tsx`, `ScreenState`, which the process and instance
screens take too, and `RefreshNotice`), and a token endpoint's refusal as a refused login, as
Camunda 7's (the kit reads the contract's `[unauthorized]`).

`src/screens/engine/engine-route.tsx` decides on the frame's one read of the engine list: the
screen for an engine of a dialect that has it on the web (Camunda 7's and Camunda 8's), else the
cockpit's view the page starts there, which shows a refused profile its one state, as before the
screen. A screen is never a view of the `ViewMap`: the router names it beside the route
(`PageRoute`'s `screen`, `screenOf`) and claims its place for the page (`ViewLocation.claims`), so
the cockpit, wherever it is embedded on the page, reports a move to an engine's overview and
renders nothing there, and the page shows the screen; Back or Forward to it from another place
starts the screen anew, never the cockpit. The page names the place by its navigation's word
(`ViewLocation.nameOf`), so a cockpit's trail back to it says Processes, never Overview.

### The instance screen

The instance screen (`src/screens/instance`) stands at an instance's own address and, with one of
its root incidents in focus, at the address of that incident under it: the instance from the
instance screen's feed (`engine_screen_instance_data`, an app-only read of the engine contract in
every dialect, the instance screen of `@miragon/pulse-screens` the editors' adapters build of the
same answers, beside it the instance in the engine's web app where its provider knows the address
(a Camunda 7 engine's) and each card's cause, on Camunda 7 and on a Camunda 8 cluster since #767
C7), rendered with the instance's blocks of `@miragon/pulse-blocks` the webview renders.

Its bar: the business key as the h1 (else the short id, the whole id to copy beside it), its
state, its facts (`InstanceFacts`: the version as a link, the caller, when it started or ended)
and the engine, the Refresh, Copy link, the instance in the engine's web app, when it was read.
Under it the strips: who called it and as what (`src/screens/instance/instance-head.tsx`, an em
dash where the caller's read failed) with Open caller, where it stands (`HeadlineStrip`), an
incident in focus the instance does not hold (with a link to the instance), a cut list. An
instance whose engine cut one of its lists (its `cut`, the strip "Some lists are cut off") counts
that list's tab alone as a lower bound (`≥ n`), every other tab exact, as Pulse for VS Code's tabs
do (`test/instance-tabs.test.tsx`).

Then its diagram (`instance-diagram.tsx`: pulse-ui's `useBpmnViewer` on the canvas that follows
the theme, the screen's markers, the kit's for an element that waits and an incident, the page's
own for an incident in a called instance and an element already done and the focus's glow,
`src/styles.css`; each call activity's way to what it called, one instance a link, several the
blocks' `CalledInstanceMenu`, a version it starts a link; a failed read of it read again by the
Refresh and on the reader's return) and its details in the editors' tabs and order
(`instance-details.tsx`: History, Incidents, Waiting, Variables with their counts, the markers'
legend at the bar's end), the tab in the address (the router's `refine`), none there the screen's
pick at the first visit to the entry, which keeps it (`keep`), so a Refresh, Back, Forward or a
reload never switches it: its incidents where it has some, else where it waits while it runs,
else its history.

From 64rem on the diagram and the details split the window's height (`split-pane.tsx`: a
`separator` the reader moves by mouse, touch, the arrows, Home and End, the share kept in this
browser's guarded storage, its one column as wide as the screen, so a stack trace opened scrolls
in its own box), under it the diagram takes the viewer's height above the details and the page
scrolls (`src/screens/use-wide.ts`).

Its incident cards (`incident-cards.tsx`, `IncidentCard` over the root incidents of the tree, its
own and those of the instances it called) lead to their incident in focus at the address under
the instance that holds it ("Located in" and Open incident); the card in focus opens its text at
once, its element selected and in the middle of the diagram (the call activity it lies under
where it lies in a called instance), and leads to every incident with its cause (the incident
screen's cause narrowed to the engine since #671 S7b, a Camunda 8 cluster's too; since #671 S8 in
the process and tenant of its root incident, its element as the contract names it, so a Camunda 7
multi-instance body's incident names the activity it repeats and the page never meets the body's
suffix). A card's text (`IncidentText`) is read only
when it opens, through `engine_screen_incident_text_data`, once, its root cause's line marked by
the index the contract gives (`RootCauses.lineOf`), a stack trace offered wherever an incident has
a job; a text the engine no longer has (the feed's `UNKNOWN_INCIDENT`, `isUnknownIncident`) or
another refusal no retry changes is said in the card without Try again (the blocks' `refused`
read), an ended session there only as a quiet line.

The slots (`instance-slots.tsx`): widget-shell's `ListTable` at the height its tab leaves it with
plain rows, the router's link, the clipboard with a toast. An instance the engine does not know is
a refusal no retry changes (the feed's `UNKNOWN_INSTANCE`, `isUnknownInstance`): asked once, said
in the view's place with the way to the engine's processes, no Try again, not read again on
return. It writes nothing (every write slot of the blocks empty) and hands nothing to a chat.

`src/screens/instance/instance-route.tsx` decides on the frame's one read of the engine list as
the engine screen does (`src/screens/screen-shown.ts`: Camunda 7's and Camunda 8's engines, the
cockpit's view of any other; an incident known by its id alone where `INCIDENT_BY_ID` says, which
the cockpit's incident feed finds on Camunda 7 and its start on Camunda 8, which opens it at its
instance, #767 C7); the page claims the cockpit's instance view, its history and an incident
(`ViewLocation.claims`), so a drill of the embedded cockpit to one of them shows the screen.

A board's drill onto a Camunda 8 engine, whose incidents the cockpit's incident view does not
read, names the instance and the incident it holds (the engine module's `engineTargetOf`, an
instance view with `incidentId`), which the page claims and writes to that incident's address
under its instance, the incident in focus, read back as the place that address always named
(`test/board-drills.test.ts`); a chat opens it in the cockpit's own instance view, which reads a
cluster (#767 C5). A board's count with incident opens its engine's incidents (in a chat the
cockpit's, on the page the incident screen narrowed to the engine, which claims the place), in a
chat and on the page, a cluster's too since #671 S9 (the cockpit's incidents read a cluster since
#767 C2).

### The process screen

The process screen (`src/screens/process`) stands at a process's own address: the process in one
version (the address's `version`, else the latest) from the process screen's feed
(`engine_screen_process_data`, an app-only read of the engine contract in every dialect, the
process screen of `@miragon/pulse-screens` the editors' adapters build of the same answers, beside
it the version in the engine's web app), rendered with a process's blocks of
`@miragon/pulse-blocks` the webview's definition view renders (D10, a pair with Pulse for VS Code
since 2026-11-20).

Its bar: the process's name as the h1, the engine its fact, its actions in the webview's order,
the version picker with each version's running instances and those with incident
(`VersionPicker`) first, the Refresh, Copy link, Incidents of this process, the version in the
engine's web app, then when it was read. Incidents of this process (#671 S8,
`process-incidents.ts`) opens the incident screen narrowed to the engine and the process in its
tenant (every tenant of a key without one, as that address reads it) in a new entry, where the
process holds an open root incident: where the version shown outlines an element for one of its
own (the blocks' `useDiagramDecorations`, so an undivided row's incidents together never decide),
reading nothing more; else where the engine screen counts one at the process over every version,
a lower bound too (the engine screen's feed under its cache key, which the start page and the
engine's screen share, read only where a version holds an instance with incident, again on the
reader's return and with the Refresh), since the screen's own feed counts root incidents per
element of the version shown alone; where it counts none, failed or still reads, the bar offers
nothing, never a disabled control. Under it the strips: a version the address names that the engine lacks (the latest
shown), older versions that still run with the way to the newest of them
(`OlderVersionsNotice`), a history that misses running instances (`MissingHistoryNotice` over the
screens' `HistoryGaps`: the version's running instances, which the runtime counts, against the
list's count over every lifecycle, which the history answers, read in that order: the list's
first page is sent only once the versions answered, and its counts count only where read no
earlier than that (`versionsAnsweredAt`), never a floor's answer of an earlier read; the owner's
decision of 2026-11-19, no fallback to the runtime), and what it could not read beside its
versions (the counts on its diagram, the processes it calls; never a 0).

Its diagram (`process-diagram.tsx`: pulse-ui's `BpmnDiagram` on the canvas that follows the
theme, the one badge scheme) draws the blocks' decorations (`useDiagramDecorations`): each
element's counts apart, its root incidents, the incidents in the instances it called (quiet, never
part of the incident count) and its running instances (`BadgeCluster` with the kit's
`CanvasBadge`), the outline of an element with a root incident, each call activity's link to the
version it calls (`CallButton` with its address, worded by `useCallLabel`: a plain click in place,
Ctrl or Cmd, Shift, Alt and the middle button the browser's; a process the engine lacks a button
that opens nothing), and the element the list is filtered to ringed; a count's click filters the
list to its element and scope, Escape clears the element (not from a field, nor with a dialog
open), and a ring, a count or a call target changes in place (each overlay reads its data at each
render), so the reader's zoom stays.

Its instance list (`instance-list.tsx`, `instance-pages.ts`): the blocks' `InstanceFilterBar` (the
scopes with their counts, a lower bound where the engine stopped counting, the element's chip, the
exact business key, the variable conditions with their dialog, the kinds the engine refuses
offered disabled with their reason, the variable names read through
`engine_screen_variable_names_data` once the dialog opens, a date the dialog writes as this
browser's wall clock sent as its instant; the badges' legend at its end; it stays once the
version's list answered or refused its conditions, so a filter whose read fails keeps it and the
focus of the control that set it, its counts unknown, the failure in the list's place with Try
again) and `InstanceTable`
over `engine_screen_instances_data` (under 40rem its id and state, the business key and the start
dropped, so its region never scrolls sideways on a phone), pages of 50 by cursor with `LoadMore`
under the rows (`InstanceTable`'s `more`: it waits `aria-disabled` and keeps the focus, which goes
on to the first new row once the page shows; a further page that failed said beside it, its Try
again putting the focus back on Load more, an ended session left to the frame's notice), each
later page after the rows shown without a row shown already (`useInstanceRows`), the scopes'
counts from the first page, which a Refresh, a filter or the reader's return reads anew, after the
versions, and so starts the list over; a failed read of it over the rows on screen is the strip
under the bar; a row opens its instance. A condition the engine refuses (the feed's
`REFUSED_CONDITION`) is said in the list's place with the way to clear the conditions, no Try
again. The dialog takes as many conditions as the engine's list does, by the dialect the engine
list names (`variableConditionsMostOf`: 3 on Camunda 7, 5 on a cluster, #980); an address that
names more keeps its conditions, the list's place says how many the engine takes, and the bar above
it removes them one by one (`test/process-screen.conditions-most.test.tsx`).

The version, the scope, the element, the key and the conditions ride in the address (a date as the
instant it names, read on this browser's clock, so a shared link lists the same instances in
another time zone): another version is a new entry, the variable conditions kept as in the
editors, the screen kept (the router's same subject), a pick in the picker leaving the focus there
(`refine` with `push`, WCAG 3.2.2) and the notice's way moving it to the h1, the bar keeping the
version before while the next one reads; a filter names the entry anew (the router's `refine`).

From 64rem on the diagram and the list split the window's height (`split-pane.tsx`, its share in
this browser's guarded storage per screen), under it the diagram takes 240 to 560 px with three
rows of the list under it in the window, beside the strips under the bar as measured
(`--process-strips`), and the page scrolls. A process the engine has no version of (the feed's
`UNKNOWN_PROCESS`) is asked once and said in the view's place with the way to the engine's
processes, no Try again. It writes nothing, selects nothing (every write slot of the blocks empty)
and hands nothing to a chat. The page claims the cockpit's process view and its list of a
process's instances (`ViewLocation.claims`), so a drill of the embedded cockpit to one shows the
screen.

### The search across engines

The search across engines (`src/screens/search`) stands at `/app/search?q=…`: the instance with the
text as its id and those with it as their exact business key, running and ended, up to 20 per
engine, from the search's feed (`engine_screen_find_data`, an app-only read of the engine contract
in every dialect, the screens' `Finder`), one call per engine of the frame's one read of the
engine list, all at once, as the start page reads each engine, so each engine's failure is its
own, said from its first failed attempt while the query client retries behind it, as on the start
page, which settles the engine for what the search shows until a later answer replaces it; a
refused profile is read nothing of, its refusal the list's reason in the server's words
(`search-reads.ts`, `refusalOf`).

Its bar: what was searched as the h1 (none: "Find an instance" and how to search, nothing read),
once every engine settled how many instances were found on how many engines and that the search
is exact, the Refresh (every engine again), Copy link, the oldest read an engine's answer stands
on (its hits', or the one that told whether its history misses running instances, which the
server keeps 30 s for every text); an engine searched over 60 s ago is read again when the reader comes back
(`useReadsOnReturn`, each engine by its own last read: one still being read is left to that read,
one refused for good is never read again, and neither holds back nor hurries the others;
`test/search-return.test.tsx`).

Under it a strip per engine that could not be searched, refused or failing, in the kit's words
with its hint (`src/screens/engine-failure.tsx`, a Camunda 8 cluster's problem with its fix, an
ended session left to the frame's notice), and the blocks' `FindHistoryNotice` of an engine whose
history misses running instances (Camunda 7 at history level NONE, where the search asks the
runtime for the running instances with the text as their id or exact business key and says an
ended one cannot be found, `searchedRuntime`, the search's fallback alone: the process screen's
lists keep none), beside the hits of the others: the blocks' `FindResults` with the page's slots,
those no instance called before those another one called by a business key (a Camunda 8 cluster
hands its caller's business id on), each of these quietly marked, a row opening its instance
screen by the one row convention, shown as they arrive, under the rows the engines that hold more
instances with the business key than they list (the newest of the history, else in the engine's
order where the runtime added some, `runtimeHits`).

While no hit is on screen it says it searches until every engine settled, so it never calls
missing what a slower engine may hold; an empty table says what was searched and that the search
is exact, of the engines that could be searched alone where one was refused or failed
(`FindResults`' `partial`); a search no engine answered says no engine could be searched (a page's
ended session only the quiet line), never that no instance exists. A text longer than
`SEARCH_TEXT_MOST` reads nothing and says so.

Exactly one hit on every engine that could be searched (a refused profile counts as searched; an
engine that failed for a reason a retry may change keeps the search, and so does one whose history
misses running instances, whose notice stays to be read) replaces the address by its instance's
(the router's `navigate` with `replace`), so Back leads to where the search started; it is decided
once per entry, once every engine answered or failed with no retry left (`searchedOut`: an engine
said down at its first failed attempt holds the decision while it is retried, its retry paused
while the tab is hidden too, so a retry that answers still opens the one hit), and the router
marks the entry (`seen`, `markSeen`, in the entry's state), so neither a Refresh nor a return to
the entry (Back, Forward, a reload) leaves it. Another search is a new entry and starts the screen
anew. It writes nothing and hands nothing to a chat.

### The incident screen

The incident screen (`src/screens/incidents`, D10's point 11, #671 S7a) stands at `/app/incidents`:
the open root incidents of every engine of the frame's one read of the engine list, Camunda 7's and
Camunda 8's alike, by process and cause, from the cause list's feed (`engine_screen_causes_data`,
an app-only read of the engine contract in every dialect, the screens' `CauseList`), one call per
engine, all at once, as the start page reads each engine, with the same filter: a type one dialect
names (a Camunda 7 cause, a type picked) holds no incident on the other's engines, which the feed
answers so and which count as read. Merged in the browser by the blocks (`useCauseLists`, the
screens' `CauseLists.merged`: counts only, never a rate, once while the answers stay) and rendered with the
blocks' `IncidentsByCause` over the page's `InboxSlots` (`incident-slots.tsx`: widget-shell's
`GroupedListTable` with a `ListRow` per row, linked to what it opens). Each group is grouped from
its engine's newest open root incidents, a lower bound (`≥ n`) where that read stopped, and the
process heads are the engine screen's counts; a refused profile is read nothing of, its refusal the
list's reason in the server's words.

Where the address names a cause's element, type and signature (the blocks' `namesCause`) it shows
the cause: the blocks' `CauseIncidents` over the engines' first pages at it, their rows newest
first across the engines, Load more reading each engine's next page in its lane (`cause-view.tsx`,
a later page that failed said beside it with Try again), a row opening its instance with the
incident in focus; its bar's search finds a row by a part of its instance's or incident's id, and
its ways on are View process (where it lies in one process on one engine) and Where else this
message fails (`/app/incidents?signature=…`).

An engine's section Incidents shows the same screen narrowed to the engine (#671 S7b) at the
engine's incidents, with the same query, list and cause mode: it reads that engine alone, in its
lane, and a row, a process alone and a cause keep that scope, as rows opened across engines
keep theirs; the page shows it for an engine whose dialect has the section on the web, decided on
the frame's one read of the engine list (`src/screens/screen-shown.ts`), and a refused profile or
an engine the server does not configure keeps the cockpit's view there, its one state. The page
claims the cockpit's places of an engine's incidents (a process too) and of a cause
(`ViewLocation.claims`), so the cockpit embedded elsewhere (a board's tiles and its drills)
renders nothing there and the page shows the screen, a new entry with the focus on its heading;
an argument such a place leaves empty or out narrows nothing (a cause without its message's
signature is its element and type).

Its bar: Incidents as the h1, narrowed to an engine `<engine> · Incidents` as its other sections
title theirs (a cause's element by its name, else its id, the engine then its fact), Refresh (the
engine list and every read again), Copy link, narrowed to an engine the engine's own web app where
its profile or provider knows the address (the engine screen's feed under its cache key, read once
the engine's causes answered, never beside them), and when the numbers were read (the oldest
answer); across engines no web app. Under it a strip per engine that could not be read (`EngineFailure`, a
cluster's problem with its fix), with a Try again that reads that engine's lane alone for a
failure the kit does not call permanent, none for a refused profile or another refusal
`isPermanentError` names; then each Camunda 7 engine's incidents outside any process
(`OutsideAnyProcessNotice`, its verdict feed read once the engine's causes named them unread, never
beside its read); then the filter bar (`incident-filter-bar.tsx`, shown from an engine's first
answer on, so a filter whose read runs keeps its control and its focus): the engine (All engines,
then each engine whose navigation opens Incidents, in the navigation's order; a pick moves the
address between `/app/incidents` and that engine's incidents, the filter kept), the processes and
the incident types read (each dialect's own word an option of its own, in the blocks' words), the
search (it narrows the causes, never a count), the chips of an element, a message and a time a
drill set (Escape clears the last, not from a field nor with a dialog open), Clear filters (every
filter but the engine), and the legend of the counts beside the search. A search longer than the feed takes is said next to its
field, which it marks invalid, and searches nothing, never cut.

An engine still reading is named in a quiet line, in a cause's head too, where it counts among the
engines in view ("Counted on 1 of 2 engines") until it answers, and its rows join then; before any
engine answered a skeleton after 400 ms, its words naming the engine the view is narrowed to; where
none could be read, that no engine could be read (narrowed to one, its strip alone), never that no
incident is open; empty and filtered empty are the blocks'. The elements show by
their names from one diagram per distinct newest version of the causes shown (`readBpmnNames` over
`engine_bpmn_xml_data`, under the diagram's cache key, fresh while the page holds it), by their id
until a name comes. A read older than 60 s runs again when the reader comes back, and nothing polls.
It writes nothing and hands nothing to a chat.

### Height

A screen of the page's fills the window's height from 64rem on (`SessionLayout`'s `fill`, which
bounds the sheet; widget-shell's `WidgetShell` and `ListTable` `fill`; pulse-ui's
`NavigationFocus` `className`): the engine screen's list, the search's finds, the incident screen's
table and the process and instance screens' splits scroll in their own regions; under 64rem, and for every view of the cockpit, the page
scrolls.

### A page's start

`src/start.ts` starts a page: the signed-out page needs no session; any other names its view
canonically, reads the session (`readWebSession`) and mounts the page's app with widget-shell's
`mountApp` (`src/app.tsx`: the frame around the view, which `PageView` shows at the router's
start), its caller `webToolCaller` (every call a POST to `/app/api/call` with the session's CSRF
token; no token ever reaches the page), its frame the app's own (`src/frame/session-frame.tsx`,
above). A page without a session (the signed-out page, a session that ended before its first read
or could not be read) shows the product's name in a 40 px bar above its sheet
(`src/frame/layout.tsx`).

A page writes to no engine and posts to no chat (`followUp: "none"`), so no write control and no
hand-off show, and the kit's words of a failure are a page's (`BrowserViewHost` brings
widget-shell's `PAGE_HINTS`, which the chat's bundle never carries; the screens take them through
`useErrorWords`). A start that failed for its engine (an unreachable one, say) keeps the cockpit
on that engine over the route that says so, and the navigation keeps the engine open with its
sections: `PageView`'s `failedStart` takes the engine connector's `cockpitAfterFailedStart`, and a
refusal no retry changes stays the frame's.

### The session

No silent redirect: a call that finds the session gone shows a notice whose sign-in comes back to
the page; a call that finds it replaced by another tab's sign-in under another name (the caller
goes on by itself under the same one, `session_changed`, and a call that goes through on the
renewed token withdraws either notice, `onSessionRenewed`) shows a notice that offers a reload; a
page whose session ended before it read one, or whose session could not be read, says so
(`src/page-states.tsx`), neither handing `mountApp` a caller.

The sign-out is a fetch to the logout route (its token read again after another tab's sign-in,
and sent without a session too, so the provider's session ends), then the place its answer names
(`src/sign-out.ts`, never a script URL). The signed-out page says per reason what happened and
what to do (`src/signed-out.tsx`), `signed_out_local` that the provider's session may go on,
naming the provider where the query names one of widget-shell's `WEB_PROVIDERS` (`idp`).

The notice is the one place that says the session ended or changed: a view's read that meets it is
a refusal no retry changes (widget-shell's `isPermanentError`), asked once, with no Try again and
no "Updating…"; a view's state shows a quiet line that its content is missing, a list keeps its
rows with no footer alert, and an engine's row on the start page says it read nothing, a quiet
row without a tone (the blocks' `EngineTable` state `unread`), no strip beside it
(`isSessionEnded`).

### Fonts, theme, language and density

Geist comes from the server's own font route (`publicBase`), the theme follows the OS or a
`data-cd-theme` on `<html>`, the language the browser (German or English), the density is compact,
comfortable on touch: all of it the view runtime's, which the frame shares.

## Consequences

- This record is the one description of the page's addresses, frame and screens; the agent file
  keeps the rules they follow, each with its gate or its reason, and the root `CLAUDE.md` the
  rules of every surface. A change to an address, the frame or what a screen shows updates this
  record in the same commit and replaces the text it supersedes; Git keeps the history.
- The incident screen of D10's point 11 (#671, decided on 2026-12-08) stands over every engine at
  `/app/incidents` (S7a) and, narrowed to an engine, in the place of the cockpit's incidents and
  cause, which the page no longer embeds (S7b); the start page's and the process screen's ways
  into it and the instance screen's cause in its process came with S8, a cause's old address
  left `src/pages.ts` with S10, beside `/app/fleet`, the cockpit's query of either in 0.41.0, and
  each step updates this record. The bar narrowed to an
  engine still offers the engine's web app and not a named process's page there, which only the
  process screen's feed answers on the server (open, #671).
