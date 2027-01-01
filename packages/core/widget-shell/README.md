# @miragon/pulse-widget-shell

[![npm](https://img.shields.io/npm/v/@miragon/pulse-widget-shell)](https://www.npmjs.com/package/@miragon/pulse-widget-shell)
[![CI](https://github.com/Miragon/pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/Miragon/pulse)](LICENSE)

The server boot and the view runtime your own MCP server, its modules and its widgets build on,
as the Pulse connectors and the [pulse-starter](https://github.com/Miragon/pulse-starter) do. A
page outside a chat reads through it as well, a Claude artifact included.
Below 1.0: pin the exact version and update all `@miragon/pulse-*` packages together.

## Install

```sh
npm install @miragon/pulse-widget-shell zod
npm install react react-dom @miragon/pulse-ui lucide-react@1.94.0 @tanstack/react-query
```

The second line is for the view bundle (a view that draws a BPMN diagram adds `bpmn-js@18.33.1`
for pulse-ui's `./bpmn` entry); the official MCP TypeScript SDK comes with this package
(`@modelcontextprotocol/server` 2.4, `@modelcontextprotocol/node` 2.1,
`@modelcontextprotocol/ext-apps` 2.0). The fastest start is the
[pulse-starter](https://github.com/Miragon/pulse-starter), which wires all of the below:
[Build your own server](https://miragon.github.io/pulse/mcp/build-your-own).

## Minimal use

A server composes its modules in one boot. `runComposedServer` serves it, drains on SIGTERM and
SIGINT, and prints a refused setting as one line before it exits 1:

```ts
import { createComposedServer, runComposedServer } from "@miragon/pulse-widget-shell/server"
import { engineModule } from "@miragon/pulse-engine-connector"

await runComposedServer(() =>
  createComposedServer({
    info: { name: "acme-mcp", title: "Acme MCP", version: "0.1.0" },
    modules: [engineModule],
    bundle: { jsPath: "dist/mcp-app.js", cssPath: "dist/mcp-app.css" },
  }),
)
```

The view bundle is one Vite build whose entry mounts every view by its tool's name:

```ts
import { mountViews } from "@miragon/pulse-widget-shell/widgets"
import { engineViews } from "@miragon/pulse-engine-connector/widgets"

mountViews({ views: { ...engineViews } })
```

Its `vite.config.ts` spreads `VIEW_BUNDLE_DEDUPE` (`./server`) into `resolve.dedupe`
(`dedupe: [...VIEW_BUNDLE_DEDUPE]`) and never trims it, and its stylesheet takes
`@miragon/pulse-ui/theme.css` after Tailwind over the kit's compiled classes, as and for the
reasons the UI kit's [MCP App views](https://miragon.github.io/pulse/kit/views#the-build) gives.
Under `vite build --watch` next to `tsx watch`, add `viewBundleWatchPlugin()` to the plugins, so
the server restarts only for a new bundle. The stylesheet overrides role variables only; the
widgets follow the host's theme, then the OS.

## What it provides

| Part            | Entry               | What you get                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------- | ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server boot     | `./server`          | `createComposedServer` and `runComposedServer`: module selection (`MCP_ACTIVE_MODULES`, `module:toolset`), OAuth from `MCP_OAUTH_*`, the web app under `/app` (`MCP_WEB_*`), the Host/Origin guard, `/mcp`, `/health/*`, `/metrics`, the served fonts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Module port     | `./server`          | `ComposableModule`, `ModulePlugin`, `ModuleEntry`, `ModuleServer` (the official SDK's `registerTool`/`registerPrompt`/`registerResource`), `createToolsetVocabulary` for toolsets that fail closed (`ToolsetVocabulary`, its `EffectiveSelection` and `ToolsetSource`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Tool authoring  | `./server`          | The registrar (`createToolRegistrar`, its `ToolConfig` (over an input `ToolShape`) with a handler's `ToolArgs` and the SDK's `ToolAnnotations` and `ServerContext`, with each write's audit line and its `audit` config, a destructive or bulk write, or a call its `plan.when` names, answering its plan first (`needsPlan`; its token comes back as `planToken`, signed with `MCP_PLAN_KEYS`; such a tool declares no `outputSchema`), `withToolErrors`), `showToolBinding`, `OwnViewBinding`, `AppResourceCsp` and its Apps SDK spelling `WidgetCspMeta`, `appOnly`, `forViews`, `strictToolInput`, `buildViewResult` and `buildDataFeedResult` (each takes any object as its data), `decodeToolResult`, `createTranslator`                                                                                                                                                                                                                      |
| Server helpers  | `./server`          | The BPMN-name readers (`readBpmnNames`, `parseBpmnNames`), the per-caller request info (`callerCacheKey`, `getMcpRequestInfo`, `runWithMcpRequestInfo`), the tool call under way (`currentMcpCall`), the reference of a write under way (`currentOperationReference`), whether a failed write may have applied (`mayHaveApplied`), so a module can drop the reads it kept that the write changes, `composedEnvVars`, `viewResourceUri`, `viewPrelude`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Bundle build    | `./server`          | `VIEW_BUNDLE_DEDUPE`, `viewBundleWatchPlugin`, and the served fonts (`installFontAssets`, `fontAssetsCsp`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| View runtime    | `./widgets`         | `mountViews`, `mountView` for one view in a document of its own, `mountApp`, `PageView` and `mountPage` for a page outside a chat (its words of what to do on a page outside Pulse: `NEUTRAL_PAGE_HINTS`), the view host (`useViewHost`, `HostModelContext`), the query hooks (`useToolQuery`, `useToolQueries`, `useToolMutation`, `useViewData`), `TestViewHost` for tests (what its `host` reports: `ShellHost`), a page's reads (`useSectionRead`, `usePageReads`, `PageGate`, `describePageFailure`, `createPageReader`) and its recordings (`playRecording`, `recordToolCalls`, `recordedRead`, `pageToolRefusals`, `recordedToolList`)                                                                                                                                                                                                                                                                                                       |
| Host-bound UI   | `./widgets`         | `WidgetShell` and `ListTable` (each with `fill`: on a page's screen it takes the height its flex column leaves it and scrolls in its own region; a chat's view never fills), `GroupedListTable` for a page's rows in groups (pulse-ui's `GroupedDataTable` with the columns a narrow region drops, which leave a group's head and foot whole; it neither caps nor pages its rows), `PagedRows` with `ListRow` (a row that opens on a click or Enter and copies its id, or what `copyLabel` names, which `ListTable`'s `copyHint` tells a screen reader; on a page a link to what it opens, `href`, a new tab with Ctrl or Cmd or a middle click), `IdCell`/`IdText`, `TextBlock` (engine text to scroll by keyboard and copy whole), `describeError`, `useActionFeedback`, `ConfirmDialog`, the hand-offs (`HAND_OFF_ACTIONS`, `AskAiButton` for one it does not list) and `useDiagramMaxHeight` (a chat card's budget for pulse-ui's BPMN diagram) |
| Claude artifact | `./claude-artifact` | `mountClaudeArtifact` for a page in claude.ai, its caller over the artifact runtime (`claudeToolCaller`, `CLAUDE_RUNTIME_CODES`) and its words of what to do there (`ARTIFACT_PAGE_HINTS`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Browser bundle  | `dist/browser/`     | `claude-artifact.js`: a page's reads and the Claude artifact's entry as one ES module for a page without a build, on pulse-ui's browser bundle beside it on a CDN (below, Use in a page without a build)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Module tests    | `./testing`         | `recordingModuleServer` and `testServerContext` for a module's tools, prompts and resources; `recordingFindings` for a page's recording against the tools its servers listed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Sign-in tests   | `./testing/oidc`    | `startFakeOidc`: a fake OpenID Connect provider with Keycloak's paths, ADFS's (`flavor: "adfs"`) or an Entra ID tenant's (`flavor: "entra"`), on a loopback port (discovery, its signing key, a login page per user, the code grant with PKCE, refresh, revocation, the end of a session), for a server's sign-in tests; Node only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

`WidgetShell` is a view's card and pads nothing itself: its `header` (the kit's `WidgetHeader`,
the `StatusStrip`s under it and a list's filter `Toolbar` right under the bar) runs from edge to
edge, and its children sit in the gutter of the density roles, 12 px above and below, their
sections the section gap apart; a bar further down, inside the content, reaches the card's edges
with `-mx-gutter`. A shell whose children are views of their own (a cockpit's routes, each a
shell with its bar) is `flush`. `useDetailView`'s `notice` is a `StatusStrip` for the header: a
failed refresh in the kit's words, the engine's raw text under its Details. A refusal no retry
changes that the kit does not know but the view does (a code its feed leads a text with) is its
`isRefusal` (`useToolQuery`, `useViewData`, `useDetailView`): never retried, and no Try again in the
notice; the view says it in its own state. A hand-off in a table
row is `size="xs"` (`HandOffButton`, `AskAiButton`), the 24 px button the kit's row actions take,
so the row keeps its 28 px. A chat host posts a hand-off only where it advertises MCP Apps'
`message` capability, and otherwise offers its prompt to copy (`followUp: "copy"`). A view re-runs
its own tool only with the arguments its host passed (`ui/notifications/tool-input`), never with
none: without them its frame asks for the view again in the chat.

A widget's write through a registrar tool that plans first (a destructive or bulk one, or one
whose `plan.when` names the call, `needsPlan`) runs on
`useConfirmedWrite(tool, { feedback, invalidateKeys })` from `./widgets`: `run(args)` sends the first call, which answers the plan and sends nothing, the plan waits in
`plan` for the person's yes in a `ConfirmDialog`, which may show what it says (`plan.targets`,
`plan.environment`), and `confirm()` sends the same arguments with its `planToken`, whose answer
is the write's outcome. The hook says the outcome once: a toast after the write, after a first
call that failed or whose ask the person's chat app handed back, and after a token the server
refused (one expires after five minutes), which ends the plan, so the person starts the change
again; the dialog's `error` after any other failure of the yes. The ask handed back and the refused
token each say that nothing was sent (`describeError`). The person's no where their chat app asked
them sends nothing and says nothing, as a dismissed dialog, the way the cockpit takes it:
`useActionFeedback`'s failure toast shows nothing for it. Only the first call's answer is read so,
in the server's own shapes (its no names the plan declined), so a write's own answer that says
`declined` stays its outcome. A write that plans nothing runs on `run`, as `useToolMutation` runs
it, which suits only a write that never plans: a plan fails its call with no `onSuccess`, says
that nothing was sent, and names `useConfirmedWrite` on the console and under Details; the
person's no and an ask handed back fail it as this hook's first call, so its toast says nothing
on the no as well.

Every write hook, the cockpit's too, sends its call through `writeCall`. A call that fails without
an answer (the view stops waiting after a minute, the host loses the server) may have run, so its
failure says that it may have worked and to check first, never to try again at once. A refusal (by
its JSON-RPC code or its words) and a call never sent keep their own words.

Views render in German for a host locale whose language is `de` and in English otherwise; the
design kit itself (primitives, tones, formatters) comes from `@miragon/pulse-ui`, and so do the
brand gates and the product glossary every widget package checks its catalogs against
(`@miragon/pulse-ui/testing`). No module renders another's widget, and the view root keeps no map
for one. Without an OAuth provider the boot runs unauthenticated with one warning, and a module
with toolsets runs its read-only floor: one above it fails the boot without
`MCP_ALLOW_UNAUTHENTICATED_WRITES=true`; the providers and what fails the boot are under
[Security](https://miragon.github.io/pulse/mcp/operations#security), and what to set up at
Keycloak, Microsoft Entra ID, ADFS, Okta and the other identity providers under
[Identity providers](https://miragon.github.io/pulse/mcp/identity-providers).

| OAuth provider | Variables                                                                                                                                                                                                                                                                                      |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The table      | Keycloak (`MCP_OAUTH_KEYCLOAK_SERVER_URL`, `MCP_OAUTH_KEYCLOAK_REALM`), Auth0 (`MCP_OAUTH_AUTH0_DOMAIN`)                                                                                                                                                                                       |
| OpenID Connect | Any other provider that issues JWT access tokens (ADFS, Okta, authentik, Zitadel, PingOne): `MCP_OAUTH_OIDC_ISSUER` exactly as its discovery names it, and optionally `_AUDIENCE`, `_SCOPES` (required), `_SUBJECT_CLAIM` (default `sub`), `_ALGORITHMS`, `_CLIENT_IDS` and `_REQUIRED_CLAIMS` |
| Entra ID       | Microsoft Entra ID, one tenant: `MCP_OAUTH_ENTRA_TENANT_ID` (a GUID) and `_API_CLIENT_ID` (the API registration's), and optionally `_SCOPE` (default `user_impersonation`), `_APP_ID_URI` (App ID URIs, default `api://<API client id>`), `_AUTHORITY` (the cloud) and `_CLIENT_IDS`           |

The boot refuses an `MCP_OAUTH_*` variable the server does not read, naming the one meant where one
is close.
The Keycloak provider takes only a signed-in user's token: one without `sid` or `auth_time` (a
service account's, by client credentials, which anyone may get where clients register themselves,
with a `sid` where its client keeps a session for it; a password grant's) gets 401.
The generic provider reads its key set and its access tokens' issuer (ADFS's `access_token_issuer`)
from the provider's discovery at the first token, so `/mcp` answers 503 until the discovery
answers (a failed read held 5 s, a document it cannot use a minute), and keeps what it found when a
later read fails, for a day after its last good read. The boot refuses a caller claim whose
value can change (`email`, `upn`, `unique_name`, `preferred_username`, `name`), an `HS*` or `none`
algorithm and an audience that is no https URL (a client's or a project's id, Okta's `api://default`)
without a required scope beyond OpenID Connect's own, since an ID token or another app's token
carries such an audience (ADFS's `microsoft:identityserver:<identifier>` of a Web API needs none,
only that Web API's access tokens carry it); `MCP_WEB_CLIENT_ID` joins a client allowlist, and
`_REQUIRED_CLAIMS` names claims every token must carry (Keycloak's `sid` and `auth_time`). Its metadata names the issuer alone: the protected resource metadata
names it, and `/.well-known/oauth-authorization-server` answers 404.

The Entra ID provider takes the tenant's v2 access tokens of its v2.0 and its `oauth21/2026-08`
authority, each verified with the keys of its own key set tagged for it, whose `aud` names the
API's client id or an App ID URI `_APP_ID_URI` names (the resource only where it names it) and whose
short `scp` holds the scope, read as `<first App ID URI>/<scope>`; the caller is `oid`, else `sub`,
and `roles` are the permissions. It refuses a v1 token for the API (saying to set
`requestedAccessTokenVersion` 2) and one for another API, Microsoft Graph's, by its `aud`, a `tid`
of another tenant and a token without `scp` (an app-only token, an ID token), and at
boot `common`, `organizations`, `consumers`, the personal accounts' tenant id, Microsoft's services'
tenant id and a domain name in place of the tenant's id. The protected resource metadata names the oauth21
authority and the full scope, and there is no copy of the server's metadata; the web sign-in goes
through the v2.0 authority without a resource, its scopes at every grant.

## The kit surface

A page of your own builds on the kit surface: the page half of `./widgets` (`mountApp`, a page's
reads and gate, the recordings, the query client a page's test hands to its mount, the hints of a
page outside Pulse, what a view of your own server mounts and reads with, `mountView`,
`useViewData` and `ViewDataState` ([MCP App views](https://miragon.github.io/pulse/kit/views)), a
page's table of rows in groups, `GroupedListTable`, and the types they name), `./claude-artifact`,
`./testing`, and `VIEW_BUNDLE_DEDUPE` and `ModuleServer` of `./server`. The rest of `./server`
boots a server and `./testing/oidc` tests its sign-in, so they stay Pulse's. The rest of
`./widgets` runs Pulse's views in a chat and changes with Pulse.

Below 1.0 the kit surface still changes, under two rules:

- Every name of it is listed with its declared type in
  `packages/core/widget-shell/test/__golden__/kit-surface.json`, so a changed type shows in
  review.
- A name leaves only after a release that marked it `@deprecated`. A renamed name stays exported
  under its old name, marked deprecated, for one release. A breaking change still says so in its
  commit (`!` and a `BREAKING CHANGE:` footer), so the release notes name it.

To change it in this repository,
`pnpm --fail-if-no-match --filter @miragon/pulse-widget-shell golden:update` writes the golden from
the package's sources, and `pnpm lint:ratchets` fails a name that leaves too early.
`scripts/kit-surface.mjs` lists the names and says why each entry is in or out.

## A view on a page outside a chat

`mountPage(views, options)` mounts one view on a plain page, a web app's say, without the MCP Apps
runtime: the page hands in a caller for the server's tools (a fetch to its `/mcp` endpoint) and the
view calls its own view tool with `args`, then runs under the same providers as in a chat, so every
widget works unchanged. The page's theme follows a `data-cd-theme` it sets on `<html>`, else the OS;
its language the `locale` option, else the document's `lang`, else the browser's. It owns its
viewport, so it shows fullscreen with no switch, and nothing reaches a model. A page posts into no
chat, so a hand-off shows only where the page asks for it to be copied (`followUp: "copy"`); a
widget asks the host's `followUp` with `useHostFollowUp()`, so a menu, a column or a section that
holds hand-offs alone shows not at all where they are hidden, and the view's frame and the kit's
failure words say what to do on the page where a chat's would say to ask in the chat. A page's
`startPage` (its start page's URL) is where the state of a start the server refuses for good links
to (a board it does not show, arguments no tool takes, data it does not offer; `StartPageLink` is
that link for a page that words such a refusal itself), and a call that finds the page's session
gone (`isSessionEnded`) is the page frame's to say: a view's state then shows a quiet line, no error
box, notice or footer alert. A page writes to no engine: `useHostWrites()` answers false there (true
in a chat and in `TestViewHost`), so a widget that asks it before it shows a write control offers
none. A page whose address follows the view hands `PageView` (or `mountPage`) its `location` (a
`ViewLocation`): the view reports each place as its view tool's arguments with a memo of its own, a
move as a new entry of the page's history, and goes where Back and Forward lead, never to a place
the page shows itself (its `claims`: the view reports such a place and renders nothing there, the
page shows a screen of its own, and its `nameOf` gives the page's word for it, which a crumb that
leads there takes); a widget reads it
with `useHostLocation()`, which a chat never offers, and the page's start page with
`useStartPage()`. A page that brings its own chrome hands it in as `frame`, a component that gets
the view as its `children` and renders under the same providers (the view's locale, theme, icon
stroke and toasts); the frame then lays out the page and the view takes its content's height. With a
frame and no `view`, the frame renders alone, needs no `callTool` and calls nothing (a page that
needs no tool, such as a signed-out page). A view that says a failed start in its own place takes
`failedStart`, which gives its data for the error, or null to leave it to the frame: the web app
keeps the cockpit over a route whose engine does not answer (`cockpitAfterFailedStart` of the
engine connector's `/widgets`). A page that navigates itself hands its view `chrome` (a
`HostChrome`: its menu button), which a widget reads with `useHostChrome()` and a chat never offers:
the cockpit then leaves its head (its sections, its engine switch, the way across engines) to the
page's navigation and shows the menu first in every view bar (pulse-ui's `ViewBarSlots`). A page with an app of its own (a router, a frame that stays while
its views change) mounts it with `mountApp(App, options)`, which takes the same options without
`view`, `args`, `frame`, `location` and `failedStart`, calls no tool itself and gives the whole page
one query client, and shows each view where the app puts it with `PageView` (`views`, `view`,
`args`, `location`, `chrome`, `failedStart`): it calls its view tool once per start, another view or other
arguments start it anew (as does another React `key`), and it gives the view its own address.
`mountPage` is one `PageView` in a `frame` on `mountApp`. Pulse's web app (`apps/web`) is such an
app.

A page elsewhere (an artifact in claude.ai, say) brings what its place needs through the same
options. `pageHints` are its words of what to do after a failure, with `connectionPlace`, where its
viewer manages the page's connection. By default a page with a `startPage` takes `PAGE_HINTS`, the
words of Pulse's own pages, which lead to Pulse's start page (the web app), and a page without one
`NEUTRAL_PAGE_HINTS`, which name the server and whoever runs it or published the page, never a
chat or a place of Pulse's, and no `connectionPlace`: no page sends its reader to a start page it
does not have. A page of your own with a start page passes `NEUTRAL_PAGE_HINTS` itself; where its
connection has a place, it adds one (`{ en: { ...NEUTRAL_PAGE_HINTS.en, connectionPlace: "at …" },
de: … }`), as `ARTIFACT_PAGE_HINTS`, which `mountClaudeArtifact` brings, adds
claude.ai/customize/connectors.
`timeZone` is the zone its dates and days are in (default, and for a zone the browser does not
know: the browser's). `documentTheme: true` is for a document that states its theme itself on
`<html>`'s `data-theme`, as claude.ai stamps it for an explicit choice and leaves it off to follow
the system: the view reads it and writes no theme onto the document, so the kit's stylesheet
follows that attribute, else the OS. `now` is the page's clock where its numbers are not read now
(a recording's `asOf`), which a widget reads as `useViewHost().now`. `connector` is the caller's
own connection by the name the page's viewer knows it under (`mountClaudeArtifact` passes its
own, and `TestViewHost` takes it off a chat): the words of a failure of a page's read that names
no connection name it ("Acme CRM is unreachable") where its text names no engine by its id;
without one they name the engine a text names, else the data source, as a chat's view does.
`mountApp` and `mountPage`
also take `client`, the page's one query client, where a test hands in `createTestQueryClient()`
so a failing call fails at once. A view's call hands the page's caller a third argument where it
names one (`ToolCallOptions`): `refresh` asks past every cache under the caller, `connector` names
another connection than the caller's own. A caller that reaches one server refuses a call that
names another before anything is sent, so a page never reads the wrong server unseen, a refusal no
retry changes that `describeError` words (`otherConnector`): `webToolCaller` refuses every one, and
so does a chat's view host, since a view reads the server that shows it alone, never this server's
tool of the same name. A view knows that server by no name unless its bundle gives it one,
`mountViews({ views, connector: "Acme CRM" })`, the name a section moved from a page reads it
under; a call that names it then reaches the host, as one that names none does.
Every read hands its call `signal`, after TanStack Query's, which aborts once no reader waits for
the read any more (the view unmounted, its arguments changed, a cancel): a caller never sends a
call it gets aborted, aborts one under way (`webToolCaller` aborts its request) or, where its
transport cannot, drops its answer, and the read shows no failure and is not retried. A read whose
last reader left holds its call under way one macrotask before it aborts it: a read of the same
key that starts meanwhile takes the call over, so a drill or Back into a screen that reads the same
sends no second call; a read still observed (a refetch that starts over, a write's invalidation)
aborts its call at once. A write takes none. In a chat the view host hands the signal to ext-apps'
`callServerTool`, which tells the host.

```ts
import { mountPage } from "@miragon/pulse-widget-shell/widgets"
import { engineViews } from "@miragon/pulse-engine-connector/widgets"

mountPage(engineViews, {
  view: "engine_open_cockpit",
  args: { engine: "prod" },
  // Your page's call of a server tool, resolving with its raw result (an `isError` one too).
  callTool: (name, args) => callServerTool(name, args),
  followUp: "copy",
  startPage: "/",
})
```

The MCP bundle never carries them: tree-shaking leaves `mountApp`, `PageView` and `mountPage` out
of a bundle that mounts with `mountViews`.

## A page's reads

A page of its own outside a chat (a dashboard as an artifact, say) reads its sections through the
page reads of `./widgets` under `mountApp`, so each section loads, shows and fails on its own and
the page holds the same rules as a view. `useSectionRead(key, read)` is one section's read: `read`
makes its calls through a `PageReader` (`reader.call(tool, args, options)`, `reader.timeZone`,
`reader.now()`) and its result goes straight to pulse-ui's `SectionState` (`state`, `retry` as its
`onRetry`). `key` names everything `read` depends on besides the reader, since sections with the
same key share one read. `usePageReads()` gives the bar its `refresh`, its `readAt` (pulse-ui's
`FreshnessStamp`), `reading` and the page's clock `now`. `PageGate` around the sections is the
page's ONE state while a refusal of a connection as a whole stands (no sign-in, no connection, no
approval): none of its sections mounts, and its Try again is the page's Refresh.

```tsx
import {
  Button,
  FreshnessStamp,
  SectionState,
  SectionStateGroup,
  WidgetHeader,
} from "@miragon/pulse-ui"
import {
  mountApp,
  PageGate,
  usePageReads,
  useSectionRead,
} from "@miragon/pulse-widget-shell/widgets"

function Running({ processKey }: { processKey: string }) {
  const section = useSectionRead(["stats", processKey], (reader) =>
    reader.call<{ now: { running: number } }>("engine_process_stats", {
      processDefinitionKey: processKey,
      bucket: "day",
      timeZone: reader.timeZone,
    }),
  )
  return (
    <SectionState state={section.state} onRetry={section.retry}>
      {(stats) => <p>{stats.now.running}</p>}
    </SectionState>
  )
}

function App() {
  const { readAt, refresh, reading } = usePageReads()
  const action = (
    <Button
      variant="toolbar"
      size="sm"
      aria-disabled={reading || undefined}
      onClick={reading ? undefined : refresh}
    >
      Refresh
    </Button>
  )
  return (
    <>
      <WidgetHeader
        title="Orders"
        actions={action}
        freshness={readAt && <FreshnessStamp at={readAt} />}
      />
      <main>
        <PageGate>
          <SectionStateGroup>
            <Running processKey="orders" />
          </SectionStateGroup>
        </PageGate>
      </main>
    </>
  )
}

mountApp(App, { callTool: (name, args, options) => callServerTool(name, args, options) })
```

The rules the reads hold, in the page's one query client:

- A call is kept 30 s by connection, tool and arguments (their keys in any order) and shared while
  it runs, so sections that need the same answer make one call; a failure is never kept. A call
  asks past every cache under the caller (`refresh`) once the page was refreshed, or where the
  same call settled before (Try again after a failure, an answer older than 30 s): only a key's
  first read may come from a cache of the caller's own.
- A section retries a transient failure as every view's read does (a connection that does not
  answer, an engine 503), never a refusal and never a permanent error; a call is never retried
  inside it. A later read that fails keeps the data on screen with the failure beside it.
- Refresh asks every call fresh from then on, cancels a read that runs, so none joins a call sent
  without `refresh`, opens a refused gate and reads every section on screen again.
- A section's read no section waits for any more (they unmounted, a Try again) leaves its calls at
  once: a call no other read waits for is cancelled, its `signal` aborted, and the next read of it
  is sent anew rather than waiting for it.
- A read checks its answer with `schema`, a Standard Schema validator (zod's, Valibot's,
  ArkType's …; the package copies the spec's interface, `StandardSchemaV1`, and depends on none):
  the call resolves the check's output, typed by it, so the page describes an answer once,
  `reader.call("crm_accounts", {}, { connector: "Acme CRM", schema: z.object({ total: z.number() }) })`.
  An answer it refuses fails its section as an `AnswerShapeError` (`tool`, `connector`, `issues`),
  an answer the page did not expect (below), its issues with their paths under "Details" only. The
  call keeps the answer as the server sent it, so another read checks it its own way. A tool that
  answers in text only is checked on its text's JSON, else on the text itself, so a text that is no
  JSON fails a check that expects anything but a string.
- `readAt` is the oldest `asOf` of the answers the mounted sections show (a screen's form,
  `{ formatVersion, data: { asOf } }` of `engine_get_screen`, by its form's, never later than the
  call's end, so a form the server kept shows when it was read; a section whose refresh failed
  keeps its older read; one whose answers name none counts from when it finished, by the page's
  clock), never of a read its connection refuses as a whole: none while a page's one connection
  refuses, the time of the numbers still on screen while one of several does. A read of another
  server names its answer's time itself, `asOf: (data) => data.readAt`, from the check's output: a
  `Date` or an ISO time, never later than the call's end, or `false` where its `asOf` is no read's
  time (a report's date), so the section counts from when it finished, as for a field the answer
  leaves out or sends as `null`. It takes no number, since
  seconds and milliseconds read alike: the page makes its `Date`.
- A section whose content throws on its read's answer fails alone (`state.renderFailure`): worded
  by `describePageFailure` as an answer the page did not expect ("Acme CRM sent an unexpected
  answer", the connection its answers came from, or "The data source" where the page names none or
  they came from several, with the page's hint), the thrown text under "Details" only, and no Try
  again, since a retry would read the same answer from the 30 s cache. The page's Refresh reads
  past it: its answer (`state.answeredAt`, TanStack's `dataUpdatedAt`), an unchanged one
  included, tries the content again, so content whose own state threw shows anew.
- A refusal is a `PageCallError` the page's caller rejects with (its `code` one of pulse-ui's
  `PageErrorCode`, its `connector` the connection that refused), worded by `describePageFailure`:
  the refusals by pulse-ui's `describePageError` with the connection's name and the page's
  `connectionPlace`, a server's errors by `describeError` with the page's `pageHints`, the raw text
  under "Details" only. A server's error names its connection, the one the call names or the
  page's own (`mountApp`'s `connector`), where its text names no engine by its id. A refusal of one
  tool (`not_allowed`) stays in its sections, said once under a `SectionStateGroup`, with no Try
  again.
- A read that calls a second connection names it (`reader.call(tool, args, { connector })`), and a
  page of several connections puts one `<PageGate connector="…">` around each connection's
  sections; a refusal of a connection no gate covers stays in its sections. In a chat's view such a
  read fails in its section, with no Try again, unless it names the view's own server as
  `mountViews`' `connector` names it: a view reads the server that shows it alone.

`createPageReader(callTool, options)` is the same reader without React, for a recorder or a test in
Node, `options.connector` the caller's own connection, which its failures name. `recordToolCalls(callTool, { reads })` records the calls a run answers (a `ToolRecording`
holds them with its `asOf` and zone), each answer kept as the read of its tool in `reads` says:
only the paths the page reads (`now.running`, `buckets[].start`, `buckets[].endedAt.*`, each
keeping all below it), the free text among them (`text`, an engine's message, every string below
a path that names an object) replaced unless `keepText`, one placeholder per distinct text that a
recording made again keeps, and the BPMN XML among them (`bpmn`) without what the engine runs or
evaluates (extension elements and attributes, comments, the bodies of scripts, conditions,
timers, assignments and formal expressions, whom a `potentialOwner` names among them) and, unless
`keepText`, without its documentation; the diagram is read in one pass, a CDATA section to its own
end. A call to a tool without a read is refused, and `lacking` names each path an answer lacked.
`recordedRead<T>()` types a read by the answer type the page reads: a path `T` lacks and a field of
`T` no path keeps are type errors. `pageToolRefusals(pageTools, tools)` says why a page may not be
recorded on a server whose `tools/list` gives `tools`: a tool it does not list, or lists without
`readOnlyHint: true`. `playRecording(recording, options)` replays a recording: spread it into
`mountApp`'s options (its caller, its clock and its zone), where `fail` fails a tool
(`engine_process_stats`), refuses every call with a code (`needs_reauth`) or one tool with one
(`engine_process_stats:unavailable`), `tools` refuses an undeclared tool `not_allowed` and `delayMs`
shows the skeletons. A call it holds no answer for answers a tool error that names it.

A page of several connections records and replays each on its own terms: both functions take
`connectors`, an entry per connection by the name a call gives it (`ConnectorCalls`), whose
`reads` keep a call of it in `recordToolCalls` and whose `tools` and `fail` hold its calls in
`playRecording`. The options' own `reads`, `tools` and `fail` keep holding for the page's own
connection and for any connection without an entry. A recording keeps each call's connection
(`connector`, none for the page's own), so one tool on two connections stays two answers, and a
recording made before `connectors` replays as it did.

A recording also keeps what each server listed of the tools the page calls on it (`toolLists`, one
list per connection, `connector` absent for the page's own). `recordedToolList(listed, tools,
connector)` keeps of each such tool its name, its input schema, its output schema where the server
gives one, each cut to the keywords the check below reads (no title, description, example, default
or bound at any depth), and its `readOnlyHint`, and no tool the page does not call: a server lists
dozens, the Pulse MCP server's read-only list 53 tools in some 50 KB. An `enum` or `const` stays as
the server wrote it. A recording made before the lists holds none and replays as it did.

`recordingFindings(recording, { listed })` of `./testing` holds a recording's calls to those lists,
and to each server's list now where a test or a command reads one (`listed`): a tool a list lacks,
one not marked `readOnlyHint: true`, arguments the input schema refuses and an answer the output
schema refuses, each line naming the call, its connection and the list; `toolCallFindings(call,
tool)` holds one call to one tool. A recorded list only says whether the recording agrees with what
its server listed when it was made; whether the server changed since shows against its list now.
The repository holds no JSON Schema validator, so it checks a subset by key paths and JSON types:
`type` (a whole number is an `integer` too), `enum` and `const` (a placeholder of left-out text
passes them in an answer), `properties` with a key they do not name, whether the object is closed
or left open (a recording holds only the keys the page passes and reads, so the server may ignore
or drop such a key), `additionalProperties` as a map's values, `required` on the arguments, `items`,
and `anyOf` and `oneOf` as a union. It checks nothing below `$ref`, `allOf`, `not`, `if`,
`prefixItems`, `patternProperties`, `dependentSchemas` or `unevaluatedProperties`, no bound
(`minimum`, `pattern`, `format` …) and no answer's required keys, since a recording keeps only what
the page reads. Annotations are a server's own claims, untrusted under MCP: a server that marks a
tool read-only and writes with it is not caught.

## A Claude artifact

`@miragon/pulse-widget-shell/claude-artifact` mounts a page of its own as a Claude artifact, a page
in claude.ai that reads an MCP server through the viewer's own connector to it.
`mountClaudeArtifact(App, { connector })` is `mountApp` with the artifact runtime's caller on the
connector the runtime knows by that name (`claudeToolCaller`), which the words of a failure on it
name (`mountApp`'s `connector`), the theme claude.ai stamps on the
document read and never written (`documentTheme`), no hand-off, the artifact's words of what to do
(`ARTIFACT_PAGE_HINTS`, with claude.ai/customize/connectors as the place of a connector) and the
browser's language, since the artifact's frame names none of the viewer's. Every other option of
`mountApp` passes through (`locale`, `timeZone`, `pageHints`, `now`, `client`, `container`), and
`callTool` replaces the runtime's caller where a dev build or a test replays a recording
(`playRecording`).

```tsx
import { mountClaudeArtifact } from "@miragon/pulse-widget-shell/claude-artifact"

// App: the page's sections on useSectionRead, behind its PageGate (A page's reads).
mountClaudeArtifact(App, { connector: "Pulse" })
```

The artifact publishes with the `mcp` capability, one entry per connector it calls with exactly the
tools it calls, `{ "mcp": { "servers": [{ "server": "Pulse", "tools": [<tools>] }] } }`; the
runtime refuses a call to a tool it does not name. The caller follows the runtime's contract as a
probe artifact verified it on 2026-11-25 (contract 0.2.99,
`packages/core/widget-shell/src/ui/claude-artifact/claude-tool-caller.ts`):
`window.claude.use("mcp")` gives the capability, read at the first call, and its
`callTool(server, tool, args, { cache })` takes positional arguments and resolves the tool's
result with `payload`, its JSON, which the caller resolves as the result's data. A call keeps its
answer in the runtime's cache 30 seconds and asks past it (`{ cache: { refresh: true } }`) where
the page asks fresh. Its options as probed hold `cache` alone, and no member of the namespace
cancels a call, so a read the page left is dropped: the caller rejects it at once and never
resolves its answer, while the runtime's call runs on. Every other outcome rejects with a plain object `{ code, message, server }`:
a tool's own error (`tool_error`) the caller resolves as the `isError` answer it is, so
`describeError` words the server's text as in a chat, naming the connector where the text names no
engine by its id ("Acme CRM reported an error"), and a refusal of the runtime rejects as a
`PageCallError` in pulse-ui's codes, its raw code and message under "Details":

| The runtime's code                     | The page's code      | What the viewer is told                                   |
| -------------------------------------- | -------------------- | --------------------------------------------------------- |
| `needs_reauth`                         | `needs_reauth`       | Reconnect the connector at claude.ai/customize/connectors |
| `server_not_connected`                 | `not_connected`      | Set up the connector at claude.ai/customize/connectors    |
| `selection_required`                   | `selection_required` | Choose the connection the page uses when claude.ai asks   |
| `not_in_manifest`, `blocked_by_policy` | `not_allowed`        | Ask whoever published the page: it may not call the tool  |
| `approval_required`                    | `approval_required`  | Allow the page to use the connector when claude.ai asks   |
| `server_unavailable`                   | `unavailable`        | Try again: the connector does not answer                  |
| any other code, or none                | `tool_error`         | The message, worded by `describeError` as a server's text |

A page outside an artifact (no `window.claude`) and a refused `use("mcp")` are `not_connected`; a
page published without the `mcp` capability (`use("mcp")` gives none) is `not_declared`, whose
words send the viewer to whoever published the page, with no Try again. Each of these, and
`needs_reauth`, `selection_required` and `approval_required`, refuses the connector as a whole
(`PageGate`); which runtime codes do rests on the probe of 2026-11-25, so probe the runtime again
before a code changes sides. A refusal forgets the capability, so the next try asks the runtime
anew and a connector set up meanwhile answers it.

A server's refusal no retry changes is said at once, with no Try again, its hint for whoever
published the page (`ARTIFACT_PAGE_HINTS`): arguments the tool does not take, a read that names
no engine on a Pulse server of several without a default (`ENGINE_NOT_SELECTED`), one that names
an engine the server does not have (`UNKNOWN_ENGINE`), and a process key no version of which is
deployed on the engine read. A page that reads a second connector
declares it beside the first and names it in its reads,
`reader.call(tool, args, { connector: "Acme CRM" })`, which the caller passes on as the runtime's
`server`; each refusal names the connector that refused, and one `<PageGate connector="…">` around
each connector's sections says it once.

## Use in a page without a build

A page with no bundler (a Claude artifact written as one HTML page, say) loads the page reads and
the Claude artifact's entry as one ES module from the package's `dist/browser/`, beside
pulse-ui's browser bundle and its stylesheet on the same CDN at the same version, and ships no
file of its own:

```html
<div id="root"></div>
<script type="module">
  import * as ui from "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui.js"
  import "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui-css.js"
  import {
    mountClaudeArtifact,
    PageGate,
    usePageReads,
    useSectionRead,
  } from "https://cdn.jsdelivr.net/npm/@miragon/pulse-widget-shell@<version>/dist/browser/claude-artifact.js"

  const h = ui.createElement
  const stats = (reader) =>
    reader.call("engine_process_stats", {
      processDefinitionKey: "orders",
      bucket: "day",
      timeZone: reader.timeZone,
    })

  function Running() {
    const section = useSectionRead(["stats", "orders"], stats)
    return h(ui.SectionState, { state: section.state, onRetry: section.retry }, (data) =>
      h(ui.KpiGrid, { cells: [{ label: "Running", value: ui.formatCount(data.now.running) }] }),
    )
  }

  function App() {
    const { readAt, refresh, reading } = usePageReads()
    const busy = { "aria-disabled": reading || undefined, onClick: reading ? undefined : refresh }
    const action = h(ui.Button, { variant: "toolbar", size: "sm", ...busy }, "Refresh")
    const freshness = readAt && h(ui.FreshnessStamp, { at: readAt })
    return h(
      "div",
      { className: "bg-background text-foreground" },
      h(ui.WidgetHeader, { title: "Orders", actions: action, freshness }),
      h(
        "main",
        { className: "flex flex-col gap-section p-gutter" },
        h(PageGate, null, h(ui.SectionStateGroup, null, h(Running))),
      ),
    )
  }

  mountClaudeArtifact(App, { connector: "Pulse" })
</script>
```

- **`claude-artifact.js`** holds the page reads (`useSectionRead`, `usePageReads`, `PageGate`,
  `PageCallError`, `AnswerShapeError`, `describePageFailure`, `createPageReader`) and the Claude
  artifact's entry
  (`mountClaudeArtifact`, `claudeToolCaller`, `CLAUDE_RUNTIME_CODES`, `ARTIFACT_PAGE_HINTS`), with
  TanStack Query and the part of the view runtime `mountApp` mounts. It holds no React, no kit and
  no icon context: it imports them from pulse-ui's `pulse-ui.js` of the same version beside it on
  the CDN (`../../../pulse-ui@<version>/dist/browser/pulse-ui.js`), so the page and the module run
  on one React and one copy of the kit's contexts (its locale, its toasts, `SectionStateGroup`),
  and the stroke the view root sets (`ICON_STROKE`) reaches the kit's icons and the page's own
  from pulse-ui's `lucide.js`. Load
  all three modules from one CDN, jsDelivr or unpkg, at one version, pinned as every
  `@miragon/pulse-*` package below 1.0, and take React and the kit from that `pulse-ui.js` only:
  a second React from another URL breaks every hook. Without a build there is no JSX;
  `createElement`, as `h` here, writes the same tree.
- **The version** is one exact version, never `latest` or a range. In a Claude artifact it is the
  newest version both packages published at least 14 days ago, as the npm registry's `time` field
  dates them, since Claude's artifact tool loads no younger one. The example runs from 0.35.0 on,
  the first release whose page reads do what this README says: the gate of a refused connector
  stays closed, a refusal no retry changes offers no Try again, a read the page left drops its
  answer.
- **The stylesheet** is pulse-ui's `pulse-ui.css`, which pulse-ui's `pulse-ui-css.js` holds and
  puts into the page as one `<style>` at the end of `<head>` when the page imports it (pulse-ui's
  README, "Use in a page without a build"). So the page is one HTML document with no file of its
  own, in a chat, whose content security policy loads no stylesheet from a CDN, and published
  alike. Its classes are the only ones the page's own elements can use, and a style of the page's
  own (a brand's override of the roles, say) stands in its `<body>`, after the kit's: in `<head>`
  the kit's rules win over it.
- **The rest** is a Claude artifact's (above): the page declares the `mcp` capability with the
  tools it calls, reads nothing but through `window.claude` (no fetch, XHR or WebSocket, which the
  artifact's content security policy refuses anyway), follows claude.ai's theme and speaks the
  browser's language. `packages/core/widget-shell/test/browser-page.test.ts` renders this example
  in Chromium, in a chat's frame and in a published artifact's sandboxed frame, each under its
  content security policy.

## The web app

Beside an OAuth provider, `MCP_WEB_CLIENT_ID` turns on a web app under `/app` with its sign-in,
behind the Host/Origin guard: people sign in through the server's own provider as a confidential
client (the code flow with PKCE S256, the state and RFC 9207's `iss` checked before the provider is
asked anything), and the access token must pass the gate in front of `/mcp` before the session
keeps it. The session lives in a sealed `__Host-pulse-session` cookie (HttpOnly, Secure, SameSite=Lax,
at most three chunks), never on the server, so every replica built with the same keys serves it.
A sign-out ends it on the server all the same: the replica that takes it keeps the session's id
until its seal expires (in memory, at most 100,000), so no copy of the cookie opens the session
there again, and the browser gets a sealed `__Host-pulse-ended` cookie naming it until then, so
no replica opens the session cookie a call under way sets again in that browser; the replica that
refuses such a cookie revokes its refresh token behind its answer, once per token, since a call on
another replica may have renewed it after the sign-out. Another replica learns nothing of a copy:
there it holds until its access token runs out, since the sign-out revoked the refresh token where
the provider offers revocation, which is why a short access-token lifetime suits the web client.

| Route                                    | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /app/auth/login`                    | Starts a sign-in (`?return=` a page under `/app` to come back to) with the provider's web scopes and the gate's resource (RFC 8707) unless its web client names none                                                                                                                                                                                                                                                                                                      |
| `GET /app/auth/callback`                 | Checks the callback, exchanges the code, starts a new session (a new id and CSRF secret), returns to the page; a failure goes to `/app/signed-out?reason=<reason>`                                                                                                                                                                                                                                                                                                        |
| `POST /app/auth/logout`                  | Takes the page's CSRF token, ends the session (this replica, the ended cookie), revokes the refresh token, clears the session's cookies and names where to go: the provider's end of the session (through `GET /app/auth/end-session` with the session's ID token hint, without one only where the provider ends a session so), else `/app/signed-out?reason=signed_out_local&idp=<provider>`; without a session, from the page's origin, the same place without the hint |
| `GET /app/auth/end-session`              | Takes the sign-out's ID token hint from `__Host-pulse-signout` (two minutes), clears it and goes on to the provider's end of the session with it, so no page reads the token; without one that opens, to `/app`                                                                                                                                                                                                                                                           |
| `GET /app/api/session`                   | The signed-in name, the CSRF token and the session's end, an expired token renewed first as a call's; `401` with `signed_out` without one, for a signed-out one and for one whose expired token nothing renews                                                                                                                                                                                                                                                            |
| `POST /app/api/call`                     | A page's call of a server tool (`{ name, arguments }`, JSON, at most 64 KiB, with the CSRF token), forwarded to `/mcp` with the session's token; `{ result }`; a page that leaves cancels it (499)                                                                                                                                                                                                                                                                        |
| `GET /app` and each page of `pages.json` | The build's page (below), `no-store`; without a session a 302 to `/app/auth/login` with the page and its query to return to                                                                                                                                                                                                                                                                                                                                               |
| `GET /app/signed-out`                    | The build's page without a session, `no-store`                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `GET /app/assets/*`                      | The build's assets at the path a browser requests for each name, immutable for a year; a text asset over 1 KiB in brotli or gzip where `Accept-Encoding` takes it                                                                                                                                                                                                                                                                                                         |

A provider, `MCP_URL` (https, or http on localhost), `MCP_WEB_CLIENT_SECRET`,
`MCP_WEB_SESSION_KEYS` (comma-separated base64url keys of at least 32 bytes; the first seals,
every one opens, so a new key goes last on every replica before it goes first) and a web build
(below) are required beside the client id;
`MCP_WEB_SESSION_HOURS` is optional (8 by default, at most 24), and so is
`MCP_WEB_SESSION_CHECK_MINUTES` (1 to 60, unset by default), which has each session's token renewed
at the provider at least that often, whatever its lifetime. The secret, the keys, the hours or the
check without the client id fail the boot too, so the web app is never off unseen; `MCP_WEB_DIR`
may stand alone. The sign-in asks each provider for its
own scopes: Keycloak `openid profile` (no offline token), Auth0 also `offline_access` and the
resource as `audience`, the generic OpenID Connect provider and a provider of a root's own `openid`
unless its `web` names others; `MCP_WEB_SCOPES` (separated by spaces or commas, only beside the client id) replaces them
(Okta, authentik and Zitadel `openid profile offline_access`; ADFS needs the generic provider's
`openid`), and the sign-in asks for a
provider's `requiredScopes` besides, since the gate checks the session's token for them. It reads
the generic provider's metadata from the discovery its gate reads. Every grant of the sign-in names
the gate's resource and only the authorization request the scopes, unless the provider's web client
says otherwise, as Entra ID needs: `discoveryIssuer` names the issuer the sign-in discovers itself
and goes through (a callback's `iss` must name it), beside the one the protected resource metadata
names, `resource: false` sends no resource anywhere, a string sends that one in place of the gate's
(the generic provider's Web API identifier for an ADFS audience) and `grantScopes: true` names the
scopes at the code exchange and every refresh too. `/mcp` answers a request that carries the session cookie with
the gate's 401 and its Bearer challenge, and every route under `/app` answers 400 to one that
carries an Authorization header. `@miragon/pulse-widget-shell/testing/oidc` is the identity
provider a server's own sign-in tests run against.

The web app's pages come from its build, which the root names with `createComposedServer`'s
`web: { dir }` (`MCP_WEB_DIR` overrides it) and the boot reads once, so no request touches the file
system: `index.html`, the page; `pages.json`, `{ "pages": [...] }`, the routes that show it as
router patterns (`/app` itself, then lowercase words and `:params`, never under a route of the
server's own in `WEB_PATHS`: `/app/auth`, `/app/api`, `/app/assets`, `/app/signed-out`), so
widget-shell knows no app's routes; and `assets/`, served under `/app/assets/` at the path a
browser requests for each name. A link out of the folder, a build without `index.html`,
`pages.json` or a page `/app` fails the boot. The table above names what each route of the build
answers; anything else under `/app` is 404. Every answer under `/app` carries the page's Content
Security Policy (`default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src
'self' data:; font-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none';
base-uri 'none'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, the
same-origin `Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy`, and on an https
`MCP_URL` `Strict-Transport-Security` for a year, without `includeSubDomains`.

A page's call goes in-process to `/mcp` as one `tools/call` with the session's bearer token and
exactly the headers an MCP client sends, so the edge guard, the OAuth gate, the caller's identity,
the per-caller caches, passthrough, toolsets and read-only engines decide as for any client. It
takes only a tool a view calls (the view tool, an app-only feed, or a model tool marked `forViews`:
`openai/widgetAccessible` in the boot's record) that only reads (`readOnlyHint`); anything else
gets 403 `WEB_NOT_FOR_PAGES` or `WEB_READ_ONLY` before it runs. A due access token (due by its
expiry, or by the check, which the receipt sealed in the cookie lets every replica read) is renewed
first with the refresh token, one refresh per pair of tokens and replica at a time within 10 s (the
session route renews through the same), and sealed back into the cookie, unless the session was
signed out at this replica while the call ran (401, no cookie set). The provider's first refusal of
a pair at a replica may be a race with another replica's renewal, so a token that has not expired
still goes out; its second refusal there, or a refusal once the token expired, ends the session
(401 `signed_out`, its cookies left to a call beside it that may have renewed them). A provider
that does not answer ends no session: the token goes out while it holds (with the check, for two
intervals after its receipt at most), then 503. A provider should not rotate the web client's
refresh tokens: where it does, a renewal whose answer never reaches the browser (or comes after the
10 s) leaves it the spent token (the server keeps the new one 30 s), whose second refusal ends the
session, on one replica too. A sign-in without a refresh token works, its session ending with its
access token, and the log says so; with the check, a session whose refresh token expired ends at
its check without asking the provider. No answer ever holds a token.
A page reads its session with `readWebSession()` and hands `mountApp` (or `mountPage`) the caller
`webToolCaller(session)` from `./widgets`, which posts each call with the CSRF token and tells
`onSignedOut` when the session is gone. After a sign-in in another tab the server refuses the
page's earlier token (403 `session_changed`): the caller reads the session again once and goes on
with its token where it names the person the page shows, telling `onSessionRenewed` once the call
went through (the page withdraws a notice of an ended or changed session), else, or where the call
sent again is refused so once more, tells `onSessionChanged`, so the page offers a reload.
Sign-ins in several tabs keep a login cookie each (`__Host-pulse-login.<key>`, four at most within
`COOKIE_BYTES`, 14 KiB of cookies beside the session's, from the next sign-in or callback on). The
session keeps the sign-in's ID token (at most 2,560 bytes, where its chunks hold it) as the
sign-out's hint, which only the end-session route hands on; a sign-out without it goes to the
provider's end of its session only where the web client says `endsWithoutHint: true` (Keycloak and
Entra ID, whose documentation says their end of a session takes none), else to the signed-out page
that says the provider's session may go on (`signed_out_local`), naming the provider by the web
client's `provider` (`WEB_PROVIDERS`), "your identity provider" for the generic one.

## Peers and the SDK

`@miragon/pulse-ui`, `react`/`react-dom`, `zod` and `@tanstack/react-query` are ranged peers
(`react`/`react-dom` `^19.2.0`, `zod` `^4.4.0`, `@miragon/pulse-ui` `^<this release>`), so they
resolve to one instance with your app's copy. **A view bundle needs a 1.x `lucide-react` that
exports `LucideProvider`** (Pulse pins 1.94.0): a deduped 0.x copy fails the bundle build with a
missing export. The BPMN viewer is pulse-ui's (`@miragon/pulse-ui/bpmn`), whose optional peer
`bpmn-js` (`^18.31.1`) a view that draws a diagram installs.

A module of your own peers this package (`^<this release>`), so your server's copy is the only
one. A module that imports one of the SDK packages itself, such as ext-apps' `registerAppTool`,
declares it as a ranged peer whose caret range admits the version this package pins; a server
that installs such a module from npm pins that SDK package at this package's version.

## A view your module brings itself

A module shipped on npm can bring a finished HTML document instead of a widget in the bundle:
register it with `registerAppResource(server, name, "ui://<module>/<view>.html", config, read)`
and bind the tool with `showToolBinding(name, title, { resourceUri, csp })`. How such a document
mounts on the kit with `mountView`, on this boot or a server in any language, and what it pays:
[MCP App views](https://miragon.github.io/pulse/kit/views). A widget in the bundle is the right
choice unless you need that independence.

## Help and feedback

- **Documentation:** composing a server, writing a module and running it are explained at [miragon.github.io/pulse](https://miragon.github.io/pulse/), a page of your own on the page reads on the [UI kit](https://miragon.github.io/pulse/kit/) pages.
- **Bugs and ideas:** found a bug or missing something? [Open an issue](https://github.com/Miragon/pulse/issues).

## Contributing

How the parts work in detail and how to change them is in [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture. It builds on the [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) and [MCP Apps](https://github.com/modelcontextprotocol/ext-apps).

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

[MIT](LICENSE) © Miragon GmbH
