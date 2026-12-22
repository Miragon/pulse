# Pulse web app

The web app shows the MCP server's views in a browser, as pages of the same server under `/app`: the
cockpit and the boards for people with no AI chat at hand, support and operations teams first. They
sign in through the identity provider that already protects the server (Keycloak, Microsoft Entra
ID, ADFS or any OpenID Connect provider), and every page calls it with their own token, under a
chat's toolset, engine routing and numbers. It only reads: no write control, no hand-off to a chat.

## Pages

| URL                                     | What it shows                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/app`                                  | Every engine side by side, what runs where and the server's [boards](../mcp/boards.md); with one engine and no board, that engine                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `/app/search?q=…`                       | The instances with this ID or exact business key on every engine, running and ended, one another instance called listed below and marked, read again on a return after 60 s; one hit opens its instance                                                                                                                                                                                                                                                                                                                                                     |
| `/app/incidents`                        | Every engine's open incidents by process and cause, what fails now first (`?process=…&type=…&q=…`: narrowed; `element`, `type` and `signature` name one cause and its incidents); grouped from each engine's newest, ≥ where that read stopped, **Show older** reading past it                                                                                                                                                                                                                                                                              |
| `/app/boards/<id>`                      | A board, with the tiles and numbers the chat shows, a count with incident opening the engine's incidents; a [Camunda 8](../mcp/camunda8.md) cluster's as the server reads it, an incident opening its instance with the incident in focus; a list with incident past Camunda 7's 5,000 says its rows may miss newer ones and what narrows it                                                                                                                                                                                                                |
| `/app/engines/<engine>`                 | The engine's processes (`?scope=incident&q=…`: filtered; a key in two tenants a row each, a column naming its tenant), a Camunda 8 cluster's too, or why the page shows no view of it (a refused profile)                                                                                                                                                                                                                                                                                                                                                   |
| `…/processes/<key>`, `…/instances/<id>` | A process in one version (`?tenant=…&version=…&scope=…&element=…&key=…&var=…`: the tenant a key is deployed in, none without one, a key alone its process without a tenant, else its first tenant by id, which the address then names; then the list's filter; past the 5,000 instances with incident Camunda 7 lists of a version, the list with incident holds a part of them, newest first, and a strip asks to narrow it by business key, its count exact, one at an element or by a variable a lower bound), an instance (`?tab=…`, `/incidents/<id>`) |
| `…/instances`, `…/incidents`, `…/jobs`  | The engine's instances; its jobs (`?process=<key>`: the key's in every tenant, `&tenant=<id>` in one, `&tenant=` in none; `&failed=true`: without retries); both on Camunda 7, CIB seven and Operaton and on a Camunda 8 cluster; its incidents: `/app/incidents` narrowed to the engine, with the same query                                                                                                                                                                                                                                               |
| `/app/signed-out`                       | Why a sign-in ended, and a new one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Each view you open (an entry, a row, the trail) has its own URL, stable from the release that ships
it: Back returns to the view before, a reload or a copied link (**Copy link** in a screen's bar)
shows it again, and the page never loads anew. An earlier release's `/app/cockpit?view=…` opens
the start page unless no other URL names its view (an incident's leads to its instance);
`…/instances?process=…` lists all instances; `/app/fleet`, a cause's
`…/incidents/cause?activity=…` and `/app/` are a 404. The page speaks the browser's German or
English, follows the system's light or dark theme (its diagrams too), compact, comfortable on touch.

## Navigation

The side navigation holds the search for an instance (its ID or exact business key, on every
engine), **Start**, **Incidents** (every engine's), the engines by environment, the open one with its sections (processes,
incidents, jobs; an engine's entry opens its processes), and the boards; at its foot who is signed
in and **Sign out**. A [Camunda 8](../mcp/camunda8.md) engine has all three; a refused profile
says so and opens its one state.
Every entry is a link, so Ctrl or Cmd+click and a middle click open a new tab. Under 64rem it is a
drawer behind the menu button, the first of each view's bar, closed by Back, Forward and a wider window. It shows no numbers: the views do.
**Start** lists each engine with its state and the figures of its processes page and what runs
where, counts only, never rates; an engine it could not read says why, a refused profile in the
server's words. Its bar's **Incidents** opens every engine's. An engine's state, there and in its processes' bar, is the chat overview's verdict
(Stable, Degraded, Critical: its open root incidents by the server's thresholds), a cluster's as
exported, past 10,000 processes too, a dash where it lists the server no process. Its root incidents outside any process (a batch's or the history cleanup's failed
job) count toward its state, never toward a process: a line of their own under the bar names them,
on **Start** by engine beside the table's incidents in processes, a lower bound (≥) where the
server's scan stops. An engine's processes list each with its latest version, running instances,
instances with incident and open incidents over every version, the numbers Pulse for VS Code shows
(a legend says why a caller waiting for a called instance's incident counts with incident yet holds
none); scopes and search filter in the browser, a row opens its process, **Refresh** reads again (on
its own when you return after 60 s; the server reads the engine at most every 30 s per user).
A process shows one version, picked with the running instances and those with incident of each
(an arrow key only moves through them; Enter, a click or leaving the picker shows the version),
older versions that still run, its diagram with the counts on each element (incidents in called
instances apart), **Incidents of this process** where any version holds an open one, and its instances, 50 at a time with **Load more**, by scope, element, exact
business key and variable conditions (Camunda 7: 3 at most, [why](../mcp/reference.md#variable-conditions)); a count's click filters to its element, Escape clears it
(Camunda 8: a count it stopped at reads 10k+, titled ≥ 10,000; a condition it refuses is disabled); where a filter's read fails, its bar and your place in it stay.
An instance shows where it stands and why, its diagram with what it did, where it waits and its
incidents, a multi-instance activity's own at its shape, and the tabs History, Incidents, Waiting
and Variables (the one it opened on kept through Refresh, Back and a reload; ≥ n on the tab of a list the engine cut; from 64rem on under the diagram at the
window's height, the split movable by mouse or keyboard). An incident in an instance it called
says where it lies and opens there in focus: its stack trace read in place, the root cause's line
marked, copy and wrap; **All with this cause** opens its cause in the process that holds it;
**Open caller** leads back. It is the instance Pulse for VS Code shows.
The search asks every engine at once for the instance with that ID and up to 20 with that exact
business key (never a part of one, at most 256 characters), running and ended. An engine it could
not search, refused or down, says so at once above the others' hits, and "nothing found" then speaks
of the others alone; one whose history misses running instances (Camunda 7 at history level NONE)
says so, finding a running instance all the same, an ended one not. One hit, when every engine was
searched and none misses history, opens its instance in the search's place: Back leads back.
**Incidents** reads every engine at once and says each one it could not read, with **Try again**
for that engine alone (none for a refused profile); a cause lists its incidents newest first, 50 at
a time per engine, each opening its instance, and **Where else this message fails**. An engine's
**Incidents** is the same, narrowed to that engine and current there whatever you narrow it to;
its **Engine** filter switches between it and every engine, each a new entry Back returns from.

## When something ends

- **The session ends** while a page is open (its hours are up, or the identity provider refuses to
  renew it): one notice above the view says so, and **Sign in again** comes back to the same page.
  The views keep what they show and retry nothing.
- **The server doesn't answer** when a page opens: the page says so and offers **Try again** (an
  engine that doesn't answer keeps its sections in the navigation beside the view that says so).
- **A start the server refuses for good** (a board or an engine it does not have, a board it cannot
  read, arguments `engine_open_cockpit` does not take): the page says why, links to the start page.
- **A Camunda 8 cluster below 8.9 or without secondary storage**: its screen says so with the fix.
- **A sign-in fails**: `/app/signed-out` says what happened (the identity provider refused it, it
  took too long, its token isn't meant for this server, the identity provider doesn't answer) and
  starts a new one. [Set up the sign-in](sign-in.md#when-a-sign-in-fails) lists the causes.

## Run it

The image `ghcr.io/miragon/pulse-server` holds the web app. It stays off until you name a sign-in
client beside the server's OAuth provider: [Set up the sign-in](sign-in.md) has the variables and
the provider's side, [How it works](architecture.md) the routes, the cookie and what a page may
call. To try it on your machine, run `pnpm play --web` ([locally](sign-in.md#try-it-locally)).

A server built from the [starter](../mcp/build-your-own.md) serves no page until it builds one and
hands it to `createComposedServer` with its `web` option.
