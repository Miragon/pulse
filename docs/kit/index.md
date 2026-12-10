# UI kit

The UI kit is what Pulse's own views are built from, for pages of your own in the Pulse look: a
Claude artifact or a page on your site that reads Pulse and any other MCP server and charts what
they answer, light and dark, in English and German. The rules of Pulse's views hold your page too:
each section loads and fails on its own, a count nobody knows is never a 0, and a bar or line
chart has a table behind it for a screen reader.

## The packages

| Package                                                                                                       | What your page takes from it                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@miragon/pulse-ui`](https://github.com/Miragon/pulse/tree/main/packages/core/ui#readme)                     | The components, the [charts](./charts.md), `Panel` and `SectionState`, the theme and its stylesheet; from `./format` the formatters and the chart data helpers, with no React                                                                                                                                                                                        |
| [`@miragon/pulse-widget-shell`](https://github.com/Miragon/pulse/tree/main/packages/core/widget-shell#readme) | The page half of `./widgets`: `mountApp`, a section's read (`useSectionRead`), the page's gate and Refresh (`PageGate`, `usePageReads`), the words of a failure (`describePageFailure`), recordings (`recordToolCalls`, `playRecording`) and a table in groups (`GroupedListTable`); from `./claude-artifact` the mount of a Claude artifact (`mountClaudeArtifact`) |
| [`templates/claude-artifact`](https://github.com/Miragon/pulse/tree/main/templates/claude-artifact)           | A Claude artifact to copy: its sections, its reads, its recordings, its tests and the build that writes its three files                                                                                                                                                                                                                                              |
| `pulse-artifact`                                                                                              | The Claude Code plugin whose skill starts Claude on a copy of the template                                                                                                                                                                                                                                                                                           |

A read names the server it calls (`reader.call(tool, args, { connector, schema, asOf })`), checks
the answer with a Standard Schema validator, a zod schema say, and may name when the server read
it. An answer the check refuses fails its section alone, in words that name the connector. The
packages' READMEs are the reference.

Rows in groups take `GroupedDataTable`, or `GroupedListTable` where a narrow page drops columns.
A group's head and its foot are rows that open nothing and take no focus. The rows keep one tab
stop, the arrows move across the groups, and each cell names its column and its group.

## Three paths

**A Claude artifact from the template.** A page in claude.ai that reads its MCP servers through
the viewer's own connectors, signed in as the viewer. The template builds it into three files and
tests it on recorded answers, and the `pulse-artifact` skill starts Claude on a copy:
[Claude artifacts](../mcp/claude-artifacts.md). Start here; a page of your own server's data takes
[Your own connector](./connectors.md).

**A page without a build.** One HTML page, a Claude artifact of a few panels say, loads the kit
from jsDelivr and ships no file of its own:

```js
import * as ui from "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui.js"
import "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui-css.js"
```

`pulse-ui.js` holds React and the kit, `pulse-ui-css.js` its stylesheet. In a Claude artifact,
widget-shell's `claude-artifact.js` beside them reads the connectors. With no JSX,
`createElement` writes the tree. Both READMEs show it under "Use in a page without a build".

**A page of your own with a build.** Your React app on your site installs
`@miragon/pulse-ui@<version>` and `@miragon/pulse-widget-shell@<version>` with the peers their
READMEs list, and mounts with `mountApp(App, { callTool, connector })`. `callTool` is your caller
of your server's tools: it resolves a tool's result as MCP's `tools/call` answers it and rejects a
refusal as a `PageCallError`. The kit brings no MCP client for a browser, so the page reaches its
server through a backend of yours that signs in and answers its calls. Its failures name your
connector and no place of Pulse's (`NEUTRAL_PAGE_HINTS`, which a page with a `startPage` passes as
its `pageHints`). With Vite, the config spreads `VIEW_BUNDLE_DEDUPE` of
`@miragon/pulse-widget-shell/server` into `resolve.dedupe`, or a second React splits the kit's
contexts and every read hangs. The stylesheet is pulse-ui's `pulse-ui.css`, or the kit's classes
compiled with Tailwind v4 (pulse-ui's README, "Minimal example").

## What stays Pulse's

- **Engine data.** `@miragon/pulse-blocks` and `@miragon/pulse-screens` are public for a process
  engine's data only, which they show as Pulse's screens do, and stay outside the kit: data of
  your own goes into the kit's components and charts.
- **Pulse's words.** `SITUATION_TONES`, from the root entry or `./tones`, gives each situation on
  an engine its tone, and `./glossary` holds the one word for each thing and count of every Pulse
  UI. A page takes them for engine data, never for data of its own, whose counts stay neutral.
  An alarm of its own, late shipments say, is `alarm: { tone, label }`, `danger` or `warning` in
  its words, on `CountFigure` and `CountBadge`, as a state an `AlarmLabel`. A chart's alarm is one
  series of `kind: "alarm"`, always red, no tone. Never green, and tinted only on a heat grid's
  red bands.
- **Pulse's gates.** pulse-ui's `./testing` holds the brand gates your page's tests run
  (`catalogTextFindings`, `contrastFindings`, `scanColors`), whose rules change with Pulse's.
- **The brand.** The theme's `--cd-*` tokens are Miragon's corporate design: your brand sets role
  variables only (pulse-ui's README, "Your own brand").
- **A chart's colours.** Two series on the blue ramp, red for open incidents or your one alarm
  only, never green ([Charts](./charts.md#colours)).

## Your page's words

The kit's own words, a state, a failure, a chart's table, come in English and German after the
viewer's language. Your words follow the voice rules:

- English in sentence case and active.
- German, where your page has it: du, never Sie or man, and AI, never KI.
- In both: no dash as a connector, and a failure says what happened and what the reader can do.

`catalogTextFindings` of `@miragon/pulse-ui/testing` holds a catalog to the rules a test can
check. German is optional: the template's `connector` page shows a word its German catalog lacks
in English (`translatorOf`), while its engine variants hold every key in both languages. A page
may also mount in English alone (`locale: "en"`). The product's glossary (`glossaryFindings`)
holds a page that shows engine data, as the template's tests do; a page of your own data keeps
its own words.

## The kit surface

What your page may rely on is the kit surface: pulse-ui's root entry and `./format`, and of
widget-shell the page half of `./widgets`, `./claude-artifact`, `./testing`, and
`VIEW_BUNDLE_DEDUPE` and `ModuleServer` of `./server`. The page half is the list `PAGE_HALF` of
`scripts/kit-surface.mjs`: the names in the table above, a read's failures (`AnswerShapeError`,
`PageCallError`), the reader and query client of a page's tests (`createPageReader`,
`createTestQueryClient`), the helpers of its recordings (`recordedRead`, `pageToolRefusals`), the
hints of a page outside Pulse, what a [view of your own server](./views.md) mounts and reads with
(`mountView`, `useViewData`, `ViewDataState`) and the types they name. Below 1.0 it still changes,
under two rules:

- Every name of it is held with its declared type in a golden
  (`packages/core/ui/test/__golden__/kit-surface.json`,
  `packages/core/widget-shell/test/__golden__/kit-surface.json`), so a changed type shows in
  review.
- A name leaves only after a release that marked it `@deprecated`: a renamed name stays exported
  under its old name, marked deprecated, for one release.

The rest changes with Pulse: the rest of `./widgets`, which runs Pulse's views in a chat, the
rest of `./server`, pulse-ui's `./tones`, `./glossary` and `./testing`, and `./bpmn` for now, since
whether a drawing of your own may rely on it is still open. The tone names pulse-ui's root entry
exports, `SITUATION_TONES` among them, are kit names all the same, and a page still takes them for
engine data only. `scripts/kit-surface.mjs` lists every entry and why it is in or out.

## Versions

Pulse is below 1.0: pin one exact version, `@<version>`, for every `@miragon/pulse-*` package,
never `latest` or a range, and update them together. Claude's artifact tool loads only a version
at least 14 days old, so a Claude artifact without a build takes the newest both packages
published that long ago. A breaking change says so in the
[changelog](https://github.com/Miragon/pulse/blob/main/CHANGELOG.md). These pages describe the
release they were published with, and the READMEs at a release's tag, `v<version>`, that release.

## When Claude Data fits better

[Claude Data](https://support.claude.com/en/articles/17454700-get-started-with-claude-data) builds
dashboards from your connected data with no code: Claude writes the query behind each chart, and
you can open it. A page on the kit takes more steps and buys the Pulse look, Pulse's numbers beside
your own, a count nobody knows shown as unknown rather than 0, a table behind each bar and line
chart, and code you test and version in your own repository.
