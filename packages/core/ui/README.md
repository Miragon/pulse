# @miragon/pulse-ui

[![npm](https://img.shields.io/npm/v/@miragon/pulse-ui)](https://www.npmjs.com/package/@miragon/pulse-ui)
[![CI](https://github.com/Miragon/pulse/actions/workflows/ci.yml/badge.svg)](https://github.com/Miragon/pulse/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/Miragon/pulse)](LICENSE)

The design kit every Pulse view is built from: React components, the tone model and the Miragon
theme, ready for your own MCP App views and your own React UIs. Below 1.0: pin the exact version
and update all `@miragon/pulse-*` packages together.

## Install

```sh
npm install @miragon/pulse-ui react react-dom lucide-react tailwindcss
```

`react`, `react-dom` and `lucide-react` are required peers; `tailwindcss` is needed for the
stylesheets only, `typescript` for the brand gates under `./testing` only, and `bpmn-js` (pin
`18.33.1`) for the BPMN diagram under `./bpmn` only. `./format`, `./tones` and `./glossary` need
no peer at runtime.

## Minimal example

An app wires three things once: a `LocaleProvider` (the kit's own strings follow its locale,
English without one), a `ToastProvider` (without one `useToast()` shows nothing) and the
formatters' locale with `setFormatLocale` (the browser's until you set it).

```tsx
import {
  Button,
  KpiGrid,
  LocaleProvider,
  ToastProvider,
  WidgetHeader,
  createUseT,
  formatNumber,
  setFormatLocale,
  useToast,
  type Translate,
} from "@miragon/pulse-ui"

setFormatLocale({ language: "de", locale: "de-DE" })

// A translator for your own strings is any (locale, key, params) => string.
const CATALOGS: Record<string, Record<string, string>> = {
  de: { title: "Aufträge", open: "Offen", reload: "Neu laden", reloaded: "Neu geladen." },
  en: { title: "Orders", open: "Open", reload: "Reload", reloaded: "Reloaded." },
}
const translator: Translate = (locale, key) => CATALOGS[locale]?.[key] ?? key
const useT = createUseT(translator)

function Orders() {
  const t = useT()
  const toast = useToast()
  return (
    <>
      <WidgetHeader
        title={t("title")}
        actions={
          <Button size="sm" onClick={() => toast.show({ tone: "success", title: t("reloaded") })}>
            {t("reload")}
          </Button>
        }
      />
      <KpiGrid cells={[{ label: t("open"), value: formatNumber(1234) }]} />
    </>
  )
}

export function App() {
  return (
    <LocaleProvider locale="de" translator={translator}>
      <ToastProvider>
        <Orders />
      </ToastProvider>
    </LocaleProvider>
  )
}
```

Your stylesheet imports Tailwind v4, scans the kit's compiled sources, but not the browser
bundle (React and the icons in it hold words Tailwind reads as classes), and imports the theme
after it:

```css
@import "tailwindcss";
@source "../node_modules/@miragon/pulse-ui/dist";
@source not "../node_modules/@miragon/pulse-ui/dist/browser";
@import "@miragon/pulse-ui/theme.css";
```

Never import `globals.css` next to your own Tailwind entry (two Tailwind layers), and never
`fonts.css` in an MCP App view: an inlining bundler embeds the font files in every view. Serve
the fonts by URL with `fontFaces({ baseUrl })` instead.

## Use in a page without a build

A page with no bundler and no Tailwind, a Claude artifact say, loads the kit and its stylesheet
as two ES modules from the package's `dist/browser/`, on a CDN such as jsDelivr, and ships no file
of its own:

```html
<div id="root"></div>
<script type="module">
  import * as ui from "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui.js"
  import "https://cdn.jsdelivr.net/npm/@miragon/pulse-ui@<version>/dist/browser/pulse-ui-css.js"

  const h = ui.createElement
  const incidents = { situation: "openIncident", label: "4 open incidents" }
  const cells = [
    { label: "Running", value: ui.formatCount(1284) },
    { label: "Open incidents", value: h(ui.CountFigure, incidents, ui.formatCount(4)) },
  ]
  const page = h(
    "main",
    { className: "flex flex-col gap-section p-gutter" },
    h(ui.WidgetHeader, { title: "Leasing" }),
    h(ui.KpiGrid, { cells }),
  )
  const root = ui.createRoot(document.getElementById("root"))
  root.render(h(ui.LocaleProvider, { locale: "en" }, page))
</script>
```

- **`pulse-ui.js`** holds React, ReactDOM and the kit, React once: every name of the root entry,
  React's and ReactDOM's public names (`createElement`, `Fragment`, the hooks, `createRoot`,
  `createPortal`, …), the JSX runtime's `jsx` and `jsxs`, `React` and `ReactDOM`, and
  lucide-react's context (`LucideProvider`, `useLucideContext`), which every file beside it shares.
  Take React from it only: a second React from another URL breaks every hook. Without a build there is no
  JSX; `createElement`, as `h` here, writes the same tree. Pin the version you install, as for every
  `@miragon/pulse-*` package below 1.0, never `latest` or a range. In a Claude artifact that is
  the newest version published at least 14 days ago, as Claude's artifact tool loads no younger
  one; beside widget-shell's page reads, the newest both packages published that long ago. The
  example runs from 0.35.0 on, the first release whose `pulse-ui.js` holds lucide-react's context.
- **`pulse-ui-css.js`** holds the text of `pulse-ui.css` (below), and its import puts it into the
  page as one `<style data-pulse-ui>` at the end of `<head>`, after everything there: after a
  host's skeleton, whose reset it wins over as the linked file does, and before the page's
  content. So a page's own styles, a brand's override ("Your own brand", below) included, stand in
  a `<style>` in its content (`<body>`), never in its `<head>`: in `<head>` the kit's unlayered
  rules (the roles, `color-scheme`, the body's font) would win over the page's rules of the same
  specificity, and a `@layer` the page names first would reorder the kit's layers. A second
  import, of another copy or another version, adds nothing. A Claude artifact in a chat has no
  files of its own and loads stylesheets only inline and from Google Fonts, never from a CDN, so
  import it from the same CDN at the same version as `pulse-ui.js`. A page that ships files of its
  own, one with a build such as the Claude artifact template, links `pulse-ui.css` as one of them
  instead.
- **`lucide.js`** beside it holds every Lucide icon under lucide-react's names, on the same React
  and the same icon context, for a page that draws icons of its own
  (`import { Activity } from ".../dist/browser/lucide.js"`); `pulse-ui.js` holds only the icons
  the kit draws. A `LucideProvider` from either file sets the stroke and size of both, so
  `<LucideProvider strokeWidth={ICON_STROKE}>` gives the kit's icons and the page's own the kit's
  stroke.
- **`pulse-ui-bpmn.js`** beside it holds the BPMN diagram of `./bpmn` (below) with bpmn-js, on the
  same React and the kit's contexts, for a page that draws a process
  (`import { BpmnDiagram } from ".../dist/browser/pulse-ui-bpmn.js"`); it injects its own
  stylesheet, and `pulse-ui.css` holds its classes.
- **The words of `./glossary`** need no bundle: `dist/glossary/index.js` imports nothing, so a page
  imports it as it is (`import { COUNT_TERMS } from ".../dist/glossary/index.js"`).
- **`pulse-ui.css`** is the theme compiled with every class the kit renders and these layout
  utilities, each also under `sm:` and `lg:` (a class outside the kit and this list renders
  nothing):

  | What     | Utilities                                                                                                                                                                                                                                                                           |
  | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Display  | `block`, `inline-block`, `inline`, `flex`, `inline-flex`, `grid`, `inline-grid`, `hidden`, `contents`                                                                                                                                                                               |
  | Flex     | `flex-row`, `flex-col`, `flex-wrap`, `flex-nowrap`, `flex-1`, `flex-auto`, `flex-none`, `grow`, `shrink-0`; `items-`, `justify-` and `self-` with start, center and end, `items-baseline`, `items-stretch`, `justify-between`, `self-stretch`                                       |
  | Grid     | `grid-cols-1` to `grid-cols-12`, `col-span-1` to `col-span-12`, `col-span-full`                                                                                                                                                                                                     |
  | Spacing  | `gap`, `gap-x`, `gap-y` with 0, 1, 2, 3, 4, 6, 8, `gutter` or `section`; `p`, `px`, `py`, `pt`, `pr`, `pb`, `pl` with 0 to 4, 6, 8 or `gutter`; `m`, `mx`, `my`, `mt`, `mr`, `mb`, `ml` with 0 to 4, 6 or 8; `mx-auto`, `ml-auto`, `mr-auto`; `space-x`, `space-y` with 1 to 4 or 6 |
  | Size     | `w-full`, `w-auto`, `w-fit`, `w-1/2`, `w-1/3`, `w-2/3`, `w-1/4`, `w-3/4`, `min-w-0`, `max-w-full`, `max-w-sm` to `max-w-7xl`, `max-w-prose`, `h-full`, `h-auto`, `min-h-0`                                                                                                          |
  | Type     | `text-title`, `text-section`, `text-body`, `text-dense`, `text-small`, `text-left`, `text-center`, `text-right`, `font-sans`, `font-mono`, `font-normal`, `font-semibold`, `font-bold`, `tabular-nums`, `truncate`, `whitespace-nowrap`, `break-words`                              |
  | Roles    | `text-foreground`, `text-muted-foreground`, `text-link`, `bg-background`, `bg-card`, `bg-muted`, `border`, `border-t`, `border-b`, `border-l`, `border-r`, `border-border`, `rounded-sm`, `rounded-md`, `rounded-lg`                                                                |
  | Position | `overflow-hidden`, `overflow-auto`, `overflow-x-auto`, `relative`, `sticky`, `top-0`, `sr-only`                                                                                                                                                                                     |

  It sets the body in the kit's font on the 13 px step, unlayered, so a host's reset before it
  (a Claude artifact's skeleton) does not win. Without a font of the page's own the system font
  renders. Geist is an opt-in by a `<link>` of the page to Google Fonts
  (`family=Geist:wght@400;600;700&family=Geist+Mono:wght@400;600`), through which Google receives
  every viewer's IP address.

The page is light or dark by the root's `data-theme` (`"light"` or `"dark"`), as an MCP host and
a Claude artifact write it. With none of `data-theme`, `data-cd-theme` and `data-theme-mode` on
the root, it follows the OS's setting (`prefers-color-scheme`) with no script of its own. A page
that reads an MCP server through a Claude artifact's connector loads widget-shell's page reads
beside these modules the same way:
[widget-shell's README](https://github.com/Miragon/pulse/tree/main/packages/core/widget-shell#use-in-a-page-without-a-build),
"Use in a page without a build".

## What it provides

| Part                                  | What you get                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primitives                            | The shadcn-based `Button`, `Card`, `Table`, `Tabs` (with `TabCount`), `Dialog`, `Alert`, `Input`, `Textarea`, `Label`, `Checkbox`, `Switch`, `Progress`, …                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Components                            | `WidgetHeader` (a view's `ViewBar`, the 28 px hero only with `size="app"`), `KpiGrid` (neutral tiles: no tint, no coloured dot; an alarming count is its value's `CountFigure`; its labels quiet at 400 as a fact's term; a tile that opens a view ends its label with the drill's arrow; a flat header row), `NavTabs` with `NavTab` (a named `nav` between views in the line-tab look: links through `asChild` or buttons, `aria-current`, an icon and a `TabCount` per item, wrapping where it has no room), `StatusBadge`/`CountPill` (a state in words; a count goes into a `StateLabel`, `CountFigure` or `CountBadge`; when the numbers were read goes into the bar's `freshness`), `SectionHeading` (a section's title, 13 px at 600 in the foreground as the webview's, `as` naming its outline level at every call, `"span"` for a card's caption, its hint quiet), `FilterBar` (a `Toolbar` with a `SearchField` and toggle chips), `GroupCard` (a `<button aria-expanded>` around its chevron and title, its summary's other controls beside it; `GROUP_CARD_INSET` lines a further line up with the title), `PagedListFooter` (focus moves on to the first new row after Load more), `EmptyState` (compact by default, `size="page"` for an app surface)/`ErrorState` (the guide's status box), `DrillButton` (a drill outside tables, a card's way into its view: a table row opens itself), `SideNav` with `SideNavGroup`, `SideNavList` and `SideNavItem` (an app's side navigation in the editors' look: a named `nav` of links through `asChild`, named groups, nested items, the current one `aria-current` with its 2 px left edge in `--interaction`, a quiet note in an item's name)                                                                                                                                                                                                                                                                                                                                                                                                          |
| Building blocks from the webview      | Props and callbacks only, no host inside, their words in the kit's catalogs: `ViewBar` (a view's 40 px bar: a host's lead (a page's menu), back (named and titled where it goes with `backLabel`), icon, title, state, facts, actions, the access chip, the host's live control and freshness stamp; it wraps, never drops; `ViewBarSlots` adds a host's lead and its actions to every bar below it), `StatusStrip` (a notice docked under the bar, an alert for danger, actions with a busy state), `Facts` (a description list), `StateLabel` (a state as a tone icon of its own shape and its one word; `iconOnlyBelow` shows a second state's icon alone in a narrow table, its word read out and in its title; a count in a view's header is one too, never a tinted badge), `CountBadge` (a neutral number, an alarming one with a tone icon and words; filled only on a diagram), `CountFigure` (a count as a plain figure, an alarming one with its tone's icon of its own shape and why it alarms in words: a table cell, a fact, a KPI tile), a page's own alarm (`PageAlarm`: its `tone`, `"danger"` or `"warning"`, and its `label` in the page's words; `alarm` on `CountFigure` and on `CountBadge` (`CountBadgeAlarmProps`), its words read and in the title, never filled; `AlarmLabel`, a `StateLabel` of it, `iconOnlyBelow` too; never green, never a tint), `Toolbar` (the bar of controls above a list), `CopyableId` (an id with a copy button, the copy the host's), `ConditionChip` (a removable, editable filter condition), `LoadingState` (a busy status with a spinner)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| List and form pieces                  | `DataTable` (a sticky head of one-line captions, 28 px rows, a row target that opens on a click or Enter and copies on Ctrl or Cmd+C (text selected in it copies as selected), named by `rowLabel`, a hidden hint telling a screen reader that Enter opens it and what Ctrl or Cmd+C copies (its ID, or a table's `copyHint`), one tab stop and the arrows between rows, `DataTableRow` for a row composed by hand (with `href` a link to what it opens: Ctrl or Cmd with a click or Enter and a middle click open it in a new tab), a selection column through `rowSelection`, a `fill` column that takes the room the others leave, rows composed by hand whose `fit` columns fit their one line as drawn rows do, column sizing through `useColumnSizing` with the widths kept where you say and each sized head named by its caption alone, its grip outlined in `Highlight` under forced colours; the grips, the column menu and the selection box come with those two, so a table without them loads none), `GroupedDataTable` (rows composed by hand in groups, each under a head of its own in one body: a head opens nothing and takes no focus, spans the columns that show and is named in `headers` with its column by each cell of its group, while the target rows keep one tab stop and the arrows across the groups; a group's `foot` and the empty state span the columns as a head does), `Th`/`Td`, `TableEmptyState`, `NamedId` (one line in a table cell, cut first where the table has no room, the name alone under 28rem), `Icon`, `Section` (a collapsible section, its title the 13 px heading at the level you pass, in the foreground like a `SectionHeading`), `RowCard`, `Field`, `SearchField`, `NativeSelect`, `SegmentedControl`, `LogText` (engine text by its `kind`, a `message` in the sans and the foreground, `code` in mono and quiet, its whole under a disclosure that breaks a long unbroken token anywhere; `line` for a table row: one line, whole in its title and, where its column cuts it, a disclosure that opens on it in the column's width, never widening it) |
| Charts                                | `BarChart`, `LineChart`, `Sparkline`, `MeterRows`, `HeatGrid` and `HeatCalendar` in the Pulse look (see Charts below), `chartSkeletonHeight` (the room a `BarChart` or `LineChart` takes once drawn, from the `series` and `height` it gets, for its section's skeleton) and `heatGridSkeletonHeight` (a `HeatGrid`'s, from its `rows`; a `HeatCalendar`'s with seven)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Tone, type and focus                  | The tone model (`TONE_*`, `resolveTone`, `ToneVariant`, and the names of `./tones` below), the type scale (`TYPE_SCALE`, `MICRO_LABEL`, a field's text `FIELD_TEXT`), the focus ring (`FOCUS_RING`, `FOCUS_RING_INSET`; under forced colours an outline while focus is visible, none at rest) and `cn`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Locale, toasts, formatters            | `LocaleProvider`, `useLocale`, `createUseT` and the kit's own catalogs in English and German; `ToastProvider`, `useToast`; the formatters of `./format` below, in the locale `setFormatLocale` sets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Formatters without React (`./format`) | Any runtime, no import: dates and times (`formatTimestamp`, `formatDate`, `formatTime`, `formatClock`, `formatInstant`, `formatRelativeTime`), the one duration form (`formatDuration`: `420ms`, `3m 7s`, `2d 3h`), numbers (`formatNumber`, `formatPercent`, `formatPercentPoints`, `formatPeriod`), counts that may be a lower bound or unknown (`formatCount`: `1,234`, `≥ 2,000`, `—`; `formatCompactCount`: `1.2k`, `10k+`), `shortId`, `namesApart` (the rows of one list that would share a name, each told apart by its own words, its short id) and `truncate`, and the zone they render dates in (`getFormatTimeZone`, the zone a read counts days in), so the framework-free cores (the VS Code extension's core beside its React webview) show a date, a duration or a count as the MCP views do; a chart's data from rows the kit did not shape, its types (`ChartPoint`, `ChartSeries`, `ChartUnit`, `ChartNumberFormat`) and helpers (`chartValueOf`, `chartPointsOf`, `rampSeriesFindings`; see Charts below); the root entry exports the same names                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Tones without React (`./tones`)       | Any runtime, no import: the vocabulary (`ToneVariant`, `TONE_VARIANTS`, `resolveTone`, `isToneVariant`), `SITUATION_TONES` (the one tone per situation on an engine: an open incident, a job without retries, a running or suspended instance, a process that runs without a problem, which is never green), an engine's verdict (`VERDICT_TONES`) and a failed read of it (`READ_FAILURE_TONES`), and the count ladder (`countTone`, `severityTone`); the root entry exports the same names                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Komet                                 | `KometMark`/`AppEmptyState` for app-level surfaces only: a landing, a first start, never in a widget                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Fonts and tokens                      | `fontFaces`, `GEIST_FONT_FILES`, `adoptHostFontVariables`, `BPMN_LABEL_STYLE` (bpmn-js's `textRenderer` config: the labels on a BPMN canvas in bpmn-js's own Arial at its sizes, as the modelers draw them), and the tokens as data (`CD_TOKENS`, `ROLE_TOKENS`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Stylesheets                           | `theme.css` (the Miragon theme without Tailwind's entry, over the vendored `--cd-*` tokens of `cd-tokens.generated.css`), `globals.css` (Tailwind, the theme and the kit's sources in one line), `fonts.css` (opt-in Geist, bundled)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Brand gates (`./testing`)             | Node only: `catalogTextFindings` (the voice rules over a message catalog), `scanTypeScale` (the five steps, the 13 px floor, weights 400, 600 and 700 only), `scanGlyphs`, `scanIconSizes` (16 and 24 px; 12 px, `DENSE_ICON_SIZE`, only in the files its `allowDense` names with a reason), `scanColors` and `stylesheetColorFindings` over your sources, `scanOutlines` (`outline-hidden` only under a focus state: anywhere else forced colours paint it as a 2 px frame at rest), `stylesheetShapeFindings` over a stylesheet every view inlines, `contrastFindings` with `toneContrastPairs()` / `ROLE_CONTRAST_PAIRS`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Product words (`./glossary`)          | Any runtime, no import, a browser too: `PRODUCT_GLOSSARY` (one word per thing in every Pulse UI, per language each term and the words it replaces), `BARE_PAUSE_RULE_EN` (the strict pause rule for a UI that pauses nothing of its own), `COUNT_TERMS` (the one word per count), and the checks: `glossaryFindings` over a catalog, `blindGlossaryRules`, `unnamedGlossaryTerms`; `./testing` hands out the same names beside `sourceTexts` (a source tree that keeps its words in code as a catalog). The table: [miragon.github.io/pulse/glossary](https://miragon.github.io/pulse/glossary)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |

`stylesheetShapeFindings` reports a height floor, a forced or inlined font, a raw colour and a
`--cd-*` token. `contrastFindings` checks WCAG AA in light and dark; `LIGHT_STATUS_EXEMPTION` is
the CI's own exemption for green and amber on light.

The kit is pure React: no MCP SDK, no TanStack Query, no zod and no host. The view runtime that
mounts a view in an MCP host and runs its tool calls is
[`@miragon/pulse-widget-shell`](https://www.npmjs.com/package/@miragon/pulse-widget-shell), which
builds on this kit.

## The kit surface

Your own page builds on the root entry and `./format`: the kit surface. `./tones` and `./glossary`
hold the engine's words and `./testing` holds Pulse's brand gates, so they stay Pulse's and change
with it. `./bpmn` is outside the kit surface for now: whether a drawing of your own may rely on it
as on the root entry is still open, so a release may change it without marking a name deprecated
first.

Below 1.0 the kit surface still changes, under two rules:

- Every name of it is listed with its declared type in
  `packages/core/ui/test/__golden__/kit-surface.json`, so a changed type shows in review.
- A name leaves only after a release that marked it `@deprecated`. A renamed name stays exported
  under its old name, marked deprecated, for one release. A breaking change still says so in its
  commit (`!` and a `BREAKING CHANGE:` footer), so the release notes name it.

To change it in this repository, `pnpm --fail-if-no-match --filter @miragon/pulse-ui golden:update`
writes the golden from the package's sources, and `pnpm lint:ratchets` fails a name that leaves too
early. `scripts/kit-surface.mjs` lists the entries of both kit packages and says why each is in or
out.

## The product's words

`./glossary` holds the words every Pulse UI uses as data, so a page, an agent and the kit's own
tests read one source. It imports nothing beyond its own files, so it runs in a browser bundle and
in Node alike, and a page checks its own catalog with it:

```ts
import { COUNT_TERMS, glossaryFindings, PRODUCT_GLOSSARY } from "@miragon/pulse-ui/glossary"

const de = { kpiIncidents: COUNT_TERMS.incidents.long.de, stuck: "Tote Jobs" }
glossaryFindings(de, PRODUCT_GLOSSARY.de)
// [{ key: "stuck", text: "Tote Jobs", use: "Jobs ohne Versuche" }]
```

A page that pauses nothing of its own adds `BARE_PAUSE_RULE_EN` to the English rules. Every term,
the words it replaces and the count words are in the generated
[glossary](https://miragon.github.io/pulse/glossary).

## A dashboard page

A page outside a host (a Claude artifact, a page of your own) reads several sources, and each
section can fail on its own. Four pieces keep every such page alike, every word from the kit's
catalogs in English and German:

- `SectionState` renders one section's read from `{ loading, error, data }`: its skeleton only
  after 400 ms (`SKELETON_DELAY_MS`) with its room held, the content, `empty` for a read that
  found nothing, a failure in the `ErrorState` box with the raw text under Details and Try again
  unless it is `permanent`. A refresh keeps the data on screen, its region `aria-busy`; one that
  fails says so inline above the data it keeps. Under a `SectionStateGroup` a failure several
  sections share is said once, by the first, whose Try again reads them all again. Content that
  throws on its data fails its section alone, never the page: the section says so in the
  content's place, in the words of `state.renderFailure(error)` or else the kit's, the thrown text
  under Details and no Try again, since the same data fails the same way, and focus on a control
  of the content moves to the section's region. Other data, or a later answer
  (`state.answeredAt`, an equal one included), tries the content again with the failure still on
  screen, so it is said once; sections whose content throws alike say it once too. The failure
  keys on the identity of `data`: hand the same object while it stays and derive what the content
  shows inside `children`, since a new object on every render tries the content on every render.
- `PanelGrid` lays out `Panel`s (a card with its `h2` title and scope): one column below 600 px of
  its own width, two (or `columns={3}`) where it has the room, the panels of a row as tall as each
  other; `wide` spans a row.
- `FreshnessStamp` goes into the bar's `freshness`: "As of 14:32", the instant in its title.
- `describePageError` words a failed call by its code (`PageErrorCode`: `needs_reauth`,
  `not_connected`, `selection_required`, `not_declared`, `not_allowed`, `approval_required`,
  `unavailable`, `tool_error`), so a page maps its transport's errors once. The words name no
  transport: pass the connector's name and where the viewer manages it (`place`), the claude.ai
  template passes claude.ai's. `not_declared` (the page declares no connection) and `not_allowed`
  are `permanent`: their hints send the reader to whoever published the page, never to try again.

```tsx
function Tasks({ read }: { read: Read<Task[]> }) {
  const t = useT()
  const messages = useUiMessages()
  const error = read.error && describePageError(read.error, { messages, connector: "Pulse" })
  return (
    <Panel title={t("tasks")} hint={t("allVersions")}>
      <SectionState
        state={{ loading: read.loading, error, data: read.data }}
        onRetry={read.retry}
        empty={<TableEmptyState>{t("noTasks")}</TableEmptyState>}
      >
        {(tasks) => <TaskTable tasks={tasks} />}
      </SectionState>
    </Panel>
  )
}

// The page: its bar with the oldest read, its sections in one group.
<WidgetHeader title={t("title")} freshness={<FreshnessStamp at={oldestRead} />} />
<SectionStateGroup>
  <PanelGrid>
    <Tasks read={tasks} />
    <Incidents read={incidents} />
  </PanelGrid>
</SectionStateGroup>
```

## Charts

Six charts in the Pulse look, React and SVG with no chart library: `BarChart` (bars over days
or categories, grouped or stacked, on a fixed axis that holds zero), `LineChart` (series over
time with a crosshair), `Sparkline` (a KPI tile's trend), `MeterRows` (labelled rows with a bar in
percent and the figure right aligned, for funnels and shares), `HeatGrid` (rows by columns of
cells, each in one of five bands, below) and `HeatCalendar` (a year in weeks on the heat grid's
cells, below). Each fills its container's width,
measured with a `ResizeObserver`, and never runs past it, so it fits a 360 px view; the axis
keeps the labels that fit (the latest always) and writes its numbers through the kit's
formatters in the view's locale, in the chart's `unit` (below). Values are a `Count`: a lower
bound `{ atLeast }` draws to its bound with an arrow up from it (below) and says "at least", an
unknown `null` draws nothing and is never a 0. You format the point labels (`formatDate`). The
labels are laid out for the widest of Geist and the sans-serif fonts a page sets them in where
Geist is not loaded (a Claude artifact sets them in the system's), each character by its kind,
so none runs past the value axis' gutter or into its neighbour.

The `unit` says what the values are: `"count"` (the default), `"duration"` in milliseconds,
`"percent"` in percent units (3.7 is 3.7 %, written by `formatPercent`), or a number of the
page's own, `{ number: { style, currency, unit, unitDisplay, maximumFractionDigits } }`
(`ChartNumberFormat`): `"decimal"` by default, `"currency"` with an ISO 4217 code, or `"unit"`
with a unit `Intl` knows (`"kilobyte"`, `"kilometer-per-hour"`), in the digits you give or the
style's own. The axis, the tooltip, the table and a screen reader's words write the same figure
through `formatNumber` (`€1,250.50`, German `1.250,50 €`): a lower bound `≥ €980.00`, said "at
least €980.00", no value `—`, said "no value" (a count's "count unknown"), a value below zero
with its sign, one that rounds to none as none. The axis steps no finer than the number is
written (`€2,000` on an axis of whole thousands, `€0.10` on one of cents) and, where it reaches
ten thousand either way, turns compact as an axis of counts does, its thousands grouped as the
table's (`€15k`; German in full below a million, `15.000 €`, and `1,5 Mio. €` from it).
`BarChart`, `LineChart` and `Sparkline` take every unit; `MeterRows` takes counts, durations or a
number of the page's own and throws for `"percent"`, since its shares are percentages already.
Intl's `percent` style, which reads 0.037 as 3.7 %, and a unit that is none of these throw too,
so a page without types never writes a figure in the wrong unit.

A value below zero draws below a zero line, in its series' own colour: the axis spans the values
in round steps with zero among its ticks, the zero line drawn on it (at the foot while no value
is below zero), a bar grows from it down as others grow up, a pixel past it at least either way,
and a line crosses it. The crosshair breaks around the zero line, so the two hairlines never
read as one. A `Sparkline` that falls below zero draws its zero line; one of counts keeps zero at
its foot and draws none. A lower bound of a negative value draws to its bound like any other, so
the value lies at or above the end of its mark (`≥ -10`, "at least -10"), its arrow inside the
bar over that end where the bar holds it (below), else 2 px under that end, so it never crosses
the zero line or runs past its bar, a duration below zero, a difference, reads with its sign
(`-1m 30s`), and a negative zero reads 0. `MeterRows` shows parts of a whole and takes values of
zero or more: a row or a `total` below zero is no part of one, so that row shows its figure and no
bar, and no row says a share, the bars comparing the rows.

A lower bound shows on the plot as an arrow up from where its bound is drawn, the way a lower limit
has long been plotted, so it reads "this or more" in its shape, while the tooltip writes `≥` and the
table says "at least": 8 px wide and tall, a stem 2 px wide under a head that points up, standing 2
px over a bar's end (a lower bound of 0, which draws no bar, over the zero line), a stacked bar's
whole that is one, whichever part is, or a line's point, over every series' line and under its dot
where one is drawn, and in the middle of a `HeatGrid`'s or a `HeatCalendar`'s cell that holds it (a
6 px arrow in a cell 13 px wide, the 8 px one from 15 px, none in a narrower cell: a year of days,
or a year's weeks under about 840 px). A bar, a stack or an incident or alarm bar beside it takes an
arrow from 11 px wide: the arrow with its ground is 10 px, and its stem's middle stands on a whole
pixel, up to half a pixel off the bar's middle, so it lies inside the bar's columns wherever the bar
lies.
A narrower bar (grouped bars or a month of days on a phone) draws none, as a cell too small for one,
so no arrow overhangs its bar into a neighbour, above zero or below; its tooltip, the table and a
screen reader still say "at least", and the axis still spans its bound. A mark holds an arrow where
the arrow, its ground and a pixel of the mark on every side fit inside it wherever the arrow's
pixels round to, so the mark shows around it: a bar below zero 13 px wide at least, a cell's band
inside its edge 13 px for the 8 px arrow and 11 px for the 6 px one. A `Sparkline` draws a 6 px
arrow and keeps room above its line for it only where it needs it; a line under 14 px tall has no
room there, and the arrow comes down over its point, so a KPI tile's clipping strip never cuts it.
The arrow fills in the foreground, the strongest neutral, which no series takes, never a ramp step,
a status tone, red or green, on a ground of the surface 1 px around it, its joins round, so it reads
over a bar, a line or a cell. On a filled mark that holds it, inside a bar of the first series, the
incidents or the alarm below zero or in a cell of the two strongest bands, it is cut out of the mark
in the surface, which stands off the mark around it by 3:1 where the foreground does not (on
`--chart-1` in dark); a bar below zero 11 or 12 px wide takes it under its end instead, never a
cut-out that would run past the bar onto the surface. Under forced colours it fills in the system's
grey text colour on its canvas, a colour no series takes there either, and on a filled mark the
canvas in a ground of the text colour; in a cell of the middle band, whose mark ends under the
arrow's head, its head lies on the canvas and its stem crosses the mark's edge. It is never a
ring, as a dot's or a BPMN badge's. High contrast turns the muted foreground into the foreground,
so there the zero line, the crosshair and a reference line take the arrow's colour, and its shape
and its ground tell it apart.
The axis still spans the bound, the arrow fits the room above the plot, and where an arrow stands
under a bar's end past the lowest tick's line, the plot keeps that room under the line, so it never
runs into the point labels, none where no arrow needs it, and in a `ChartGroup` every plot keeps the
largest such room. The legend names no arrow: it marks values, not a series, and the tooltip on the
same point writes the same `≥`. `MeterRows` draws none, since each row's figure on screen already
says `≥`.

A `BarChart` or a `LineChart` marks a target or a limit with `references`, each a `ChartReference`
`{ value, label }`: a neutral dashed hairline across the plot, in the muted foreground as the zero
line (CanvasText under forced colours), no ramp step and no tone, its dash one no series takes and
the grid, the zero line and the crosshair never do, on a ground of the surface its own pixel row
high, which keeps it readable over a bar or a hairline in every mode and leaves a line beside it,
the zero line too, its ink. Its words stand on the plot, the page's label and the value in the
chart's unit (`Target: 500`, `Limit: €4,000.00`), and in a row of the chart's table after its
points, never in the legend: the words say what the line is, the dash only sets it apart, so the
plot draws a line only with its words. The axis spans every reference, zero still among its ticks,
and a reference on the zero line's row (at zero or within half a pixel of it) keeps the zero line
solid, its words beside it. The words, measured at the size a reader's font setting gives them, sit
inside the plot beside their line, from the plot's left along it, clear of each other, the marks
and, where they can, the grid; where no such place is left they sit on their line, which breaks
under them and shows at least two dashes beside them, the label cut shorter for that on a narrow
plot (a line at the axis' top with another just under it, the room above the plot growing with the
labels), then over the marks, beside the line before on it and again clear of the grid where they
can. They never stand across another line the plot draws, where they would read as its words or as
struck through: another reference's line, or the zero line, whether a reference at zero names it or
not; beside a line they keep 3 px off every other reference's line and off the zero line above the
plot's foot. Wherever the words of all the references find a place together the chart finds one,
whatever order the page lists them in; where they cannot (a crowd on one row of a narrow plot, lines
closer than the words are tall, a line so close to the zero line that no place by it keeps off it),
it leaves out as few as it finds, the lower first, line and words, so the others may take the places
a left-out line would bar (the zero line stays and bars its own), and the table still names each.
The crosshair leaves the words room, and a narrow plot cuts the label short
(`Agreed time to the first answ…: 1h 0m`), the value always whole. A reference is a finite number,
never a lower bound or unknown, since a line where nobody knows the value would read as fact: the
type refuses one, and a page without types that passes `{ atLeast }`, `null`, `"500"`, `NaN`, no
label or a single reference outside a list gets a RangeError that names it and fails its section
alone. `Sparkline` takes none, as it has no axis and no room for the words, nor does `MeterRows`,
whose bars are shares of one whole; a KPI tile says its target in its own words.

A `BarChart` stacks its series on the ramp with `stack`, a `ChartStack` `{ label }`: you declare
them disjoint parts of one whole, counted, and name it (`stack={{ label: "Ended" }}` over completed
and cancelled instances). Each point draws one bar, the bar of its whole: its top at the whole, a
pixel past the zero line at least, as a bar's, so equal wholes stand equally tall and no part
reaches past the whole or the axis' end. A reference line at the whole lies on a whole pixel row
while the top lies at the value, so the top meets the line within half a pixel of its row. In the
bar the first series stands on the zero line and the second on it, 2 px of the surface between them
(under forced colours the second hollow, its edge inside its box), the stack's end rounded and the
end between its parts square. The gap lies under the second part; where that leaves the second part
less than a pixel, the first part gives up the room, never the whole, and a whole too short to hold
a pixel of each part and the gap (4.5 px) draws as one bar in its larger part's slot. Every bar of a
stacked chart is one whole number of pixels wide at every point, the bar's width rounded down, and
each point's bars start on a whole pixel, so where a point has 6 px (a month of days on a phone) a
fifth of the slot stays air and every stack keeps its gap in every mode. In a narrower slot the bars
of neighbouring points touch, as unstacked bars do, and under forced colours a neighbouring stack's
hollow edge, half a pixel past its box, can grey the gap's outer pixel column; below a pixel a bar
(a year of days on a phone) they cover each other and the gap, since the chart draws every point it
is given: chart fewer points there, or a `HeatGrid` or a `HeatCalendar`. Under forced colours a
stack 2 px wide or narrower loses its second part's hollow, which its edge fills (grey at 2 px, as
solid as the first part at 1 px), so only the gap and the order tell its parts apart. A series of
`kind: "incident"` is never a part, since an instance with an incident is one of the running too: it
draws as a bar of its own beside the stack, and so does a series of `kind: "alarm"`. The legend
names the series as before; the tooltip and the table name each part, then the whole under its
label, then the incident or alarm series. The whole is the parts' sum only while every part is
exact: a lower bound among them makes it at least the bounds' sum (`≥ 2,050`, "at least 2,050"), an
unknown part makes it unknown (`—`, "count unknown"), never a sum that leaves an unknown part out,
as `MeterRows` counts its whole. A stack whose whole is unknown draws nothing, the incident or alarm
bar beside it still, since its known parts alone would read as the whole and the unknown one as
none; a lower bound draws to its bound, so the stack reaches its whole's bound, its arrow over the
stack's top where the stack is 11 px wide or more (above). The axis spans the wholes and the
incident or alarm series, and a reference line lies over the stacks, its words clear of them where
a place allows. A stack takes counts of zero or more: another `unit`,
whose values need not add up to a whole (a duration, a share, an average), a part below zero, which
is no part of one, a stack without its `label` and a chart with no series on the ramp throw a
RangeError that names what it got and fails the section alone; draw such values side by side, where
a value below zero hangs from the zero line. A `LineChart` takes no stack.

`ChartGroup` lays out `BarChart`s and `LineChart`s as small multiples in a group named by its
`label` (`role="group"`): one under the other by default, or `columns` 2 or 3 side by side from 600
or 900 px of the group's own width, as a `PanelGrid` sets its panels; a group of one cell (one
child, a chart or its section) draws it across the row. Its charts of one unit share one value
axis: the same round ticks over the largest max and the smallest min any of them draws, counted as
a chart's own axis counts them (a lower bound at its bound, which its bar reaches, an unknown value
not at all, so no axis grows for a value nobody read), their references and their `domain` among
them, the zero line on the same row of each plot, so equal values stand equally tall; where a bar
chart keeps room under its lowest tick's line for a lower bound's arrows, every plot of the group
keeps the largest such room, so its zero line stays on that row and its scale with it. Numbers of
the page's own share an axis where their formats write alike, their defaults resolved (`"eur"` and
`"EUR"`, euros with their own 2 digits named or not), never euros with dollars or with whole euros.
Their points lie on one point axis, the charts' points joined by key in the order they keep, so a
day stands at one place in each chart: a day one chart lacks draws as unknown there (no bar, the
line broken, "unknown" in its table). Whether points join is the data's, which every read may
change, so no answer fails a chart through the point axis: a chart whose points join no order with
those of the charts before it (another order, no day in common, or days of its own where another
chart has days of its own between the same two) draws on its own points, as it would alone, and the
group lines up the charts that join; a chart whose points change order or keys from one drawing to
the next draws them as they join now, on the group's axis where they join and as alone where they
do not, never laid on its old ones. A key twice in one chart, two points named alike, throws a
RangeError that fails its section alone. Every plot starts after the widest value axis'
labels of the group, every unit's, and in a group of `columns` 2 or 3 with two cells or more, at any
width, every legend holds the tallest one's room, empty where a chart has none, so the plots of a
row start on one line: counts and a duration go into two charts
of a group, each with its own unit and axis (K6 of #768), never a second axis on one chart, and a
chart of more than two series on the ramp splits into charts of one group the same way. Every chart
draws at the group's `height` (default 160); a chart that names another throws a RangeError and
fails its section alone, in a group of one chart too, so a page that draws one chart draws more. A
chart counts from its first drawing on, so one whose section still reads its first answer, or
failed before it read, moves no other chart's axis; one that keeps its data on screen after a later
read failed still counts, and one that leaves takes its span, its points and its room with it.
Each chart keeps its legend, tooltip, table, references, stack and section state, and the group
adds nothing up across them, since its charts may count different things: never sum or rate the
numbers of different sources. A group of one chart draws as the chart alone at the group's height,
across the row in any columns, whatever order or keys a read brings its points; a key twice fails it
there too. Charts have no visible title of their own, so name each with a `SectionHeading` over its
section, which stays while it reads.

`domain`, a `ChartDomain` `{ max, min }` in the chart's unit on a `BarChart` or a `LineChart` alone
or in a group, takes its axis to the domain at least (`{ max: 100 }` for shares in percent): `min`
is 0 or less, by default 0, so a bar always grows from the zero line and never from a cut-off axis,
and a value past the domain widens the axis, never cut off. A `max` below 0, a `min` above it or an
end that is not a finite number throws a RangeError that names it.

```tsx
import {
  BarChart,
  KpiGrid,
  LineChart,
  MeterRows,
  Sparkline,
  formatCount,
  formatDate,
  type Count,
} from "@miragon/pulse-ui"

interface Day {
  day: string
  started: Count
  ended: Count
  incidents: Count
  medianMs: number | null
}

export function ProcessCharts({ perDay }: { perDay: Day[] }) {
  const points = perDay.map((d) => ({
    key: d.day,
    label: formatDate(d.day),
    values: { started: d.started, ended: d.ended, incidents: d.incidents, median: d.medianMs },
  }))
  return (
    <>
      <KpiGrid
        cells={[
          {
            label: "Started",
            value: formatCount(431),
            trend: (
              <Sparkline
                label="Started per day"
                categoryLabel="Day"
                points={points.map((p) => ({
                  key: p.key,
                  label: p.label,
                  value: p.values.started,
                }))}
              />
            ),
          },
        ]}
      />
      <BarChart
        label="Started and ended per day"
        categoryLabel="Day"
        series={[
          { key: "started", label: "Started" },
          { key: "ended", label: "Ended" },
          { key: "incidents", label: "Open incidents", kind: "incident" },
        ]}
        points={points}
      />
      <LineChart
        label="Median duration per day"
        categoryLabel="Day"
        unit="duration"
        series={[{ key: "median", label: "Median" }]}
        points={points}
      />
      <MeterRows
        label="Outcomes"
        total={412}
        rows={[
          { key: "approved", label: "Approved", value: 301 },
          { key: "rejected", label: "Rejected", value: 63 },
        ]}
      />
    </>
  )
}
```

The colours are the theme's data-viz ramp, one blue from `--cd-blau` to `--cd-info-soft` in a
fixed order: a chart's first series takes `--chart-1`, its second `--chart-2`, both 3:1 on every
surface and told apart by lightness (the second line dashed too), measured in light, dark, high
contrast and under protan, deutan and tritan vision; a series of `kind: "incident"` is red, the
one red a chart draws, and nothing is green. A page's own alarm (owner decision K3 of #768) is a
series of `kind: "alarm"`, named by its label in the page's words, on the same red, a `MeterRows`
row of either kind too: a chart draws one alarm and never beside an incident series, since the
two would read as one, and throws in the ramp check's words otherwise. It takes no tone: an amber
series would hold no 3:1 on a light card (`--warning` on white is 1.83:1). Two series is all the
ramp holds at 3:1, so a third series on the ramp throws: split the chart into small multiples of
a `ChartGroup`, or show the shares as `MeterRows`. Under forced
colours the first series draws in the system's text colour, the second hollow (dashed as a
line), incidents and the alarm in its highlight, a lower bound's arrow in its grey text colour,
cut out of a filled mark in its canvas. A legend names two series or more; hovering a point, or the
arrow keys, Home and End on the focused plot (one tab stop), shows its figures in a tooltip (a
`Sparkline`'s is placed in the window, so a KPI tile's clipping strip never cuts it); a screen
reader reads each chart as a visually hidden table, each value in words ("at least 2,000",
"count unknown"). `MeterRows` shows its figures as text, so it needs neither. Its shares are of
an exact whole: a lower bound's share says so (`≥ 40%`), no part reads as 0 % or as all unless
it is, and a whole that is not exact (`total` a lower bound or unknown, or the rows' sum while a
row is) shows no share at all, its bars comparing the rows.

Data the kit did not shape, a tool's answer of any MCP server, reaches a chart through
`chartPointsOf(rows, { key, label, description, values })` (`description` optional): one point
per row in the rows' order, each value through `chartValueOf`, which passes a finite number and a
lower bound `{ atLeast }` of one (a negative zero as 0) and reads anything else as unknown
(`null`, a missing field, the text `"12"`, `NaN`), never as the 0 of `Number(null)`.
`rampSeriesFindings(series, chart)` lists the series a chart's colours do not allow, each with its
key, rule and words: one past the ramp's two and an alarm beside another red series (`red`),
which the chart refuses, and a kind other than `"incident"` and `"alarm"`, which data can carry
where the types do not; a page's test expects none.
`chartSkeletonHeight({ series, height })` takes the chart's `series` and `height` and gives the
room a `BarChart` or `LineChart` takes once drawn, its legend counted from two series on, for the
skeleton its section shows while the first read runs; `heatGridSkeletonHeight({ rows })` does the
same for a `HeatGrid`, and with `{ rows: 7 }` for a `HeatCalendar`. The chart types and every
helper but the two skeleton heights come framework-free from `./format` too.

```tsx
import {
  BarChart,
  chartPointsOf,
  chartSkeletonHeight,
  formatDate,
  LineChart,
  Skeleton,
  type ChartUnit,
} from "@miragon/pulse-ui"

const series = [
  { key: "orders", label: "Orders" },
  { key: "returns", label: "Returns" },
]
const points = chartPointsOf(answer.days, {
  key: (day) => day.date,
  label: (day) => formatDate(day.date),
  values: (day) => ({ orders: day.orders, returns: day.returns, revenue: day.revenue }),
})
const euros: ChartUnit = { number: { style: "currency", currency: "EUR" } }

// While the first read runs, the chart's room; then the chart, an unknown day's count unknown,
// and the day's target of 500 orders as a dashed line, "Target: 500" on it and in the table.
<Skeleton className="w-full" style={{ height: chartSkeletonHeight({ series }) }} />
<BarChart
  label="Orders and returns per day"
  categoryLabel="Day"
  series={series}
  points={points}
  references={[{ value: 500, label: "Target" }]}
/>
// The revenue in euros: `€1,250.50` on the tooltip and in the table, an unknown day "no value".
<LineChart
  label="Revenue per day"
  categoryLabel="Day"
  unit={euros}
  series={[{ key: "revenue", label: "Revenue" }]}
  points={points}
/>
```

A `HeatGrid` draws rows by columns of cells, weekdays by hours or processes by days, each a value
in the grid's `unit`: its `columns` are `HeatGridColumn`s `{ key, label, description }` (a type of
`./format` too), its `rows` `ChartPoint`s with one value per column key, so `chartPointsOf` builds
them from a tool's answer. Each cell takes one of at most five bands from zero, or from the lowest
value below it, to the highest value: one per value where five or fewer of the unit's finest steps
lie in that span (`0`, `1`, `2` counts; `€0.00`, `€0.01`), else round steps as an axis takes them,
whole counts each to the last count before the next (`0–4`, `5–9`, `10–12`), other units each to
where the next starts, written `20%–< 40%`, so a value on a bound reads as the next band's. A
round step that would hold both a zero and the highest value is split at the highest. The legend
above writes each band's bounds in the grid's unit, percentages in the digits the step needs
(`0.05%`), as the tooltip and the table write each cell. A duration draws where its figure says,
since the kit writes it whole toward zero (1,700 ms reads `1s`), and its bands are bounded only
where the kit writes a bound as it is (0 to 2 s takes `0–< 1s` and `1s–2s`, never a bound at
1,500 ms, which reads `1s`). So the bounds, and cells of different bands, read apart, except
values finer than the unit's last digit: one that rounds onto a bound reads as it (0.0999 % reads
`0.1%` in the band `0.05%–< 0.1%`), and a grid of euros from 0 to 0.004 reads `€0.00` in both
its bands. A top band whose highest value reads as its lowest says what holds (`≥ 0.2%`). The
highest values take the step that stands off the surface most, `--chart-1`, the lowest
`--chart-5`, and fewer bands spread over the ramp (three take `--chart-5`, `--chart-3` and
`--chart-1`). A grid of
open incidents, `kind: "incident"` in counts, takes the red bands instead, `--chart-danger-1` to
`--chart-danger-5`: five steps mixed from the roles `--danger` and `--card`, so a brand's
`--danger` and a host's card carry over, the one tinted surface red takes (owner decision K7 of
#768), never a series and never a status surface; a grid of a page's own alarm, `kind: "alarm"` in
counts, takes them too, named by its `label` (owner decision of 2026-12-02). An unknown value is
hatched, never the lightest band, which is a value, and the legend names the hatch. A lower bound
draws in the band of its bound with its arrow in the middle of its cell where the cell has the room,
says "at least" in the table and `≥` in the tooltip, and makes the top band name no end
(`≥ 10`), since such a value may lie past every other. The grid is one tab stop: hovering a cell,
or the arrow keys on it, Home and End to the row's first and last cell, with Ctrl or Cmd to the
grid's first and last, rings the cell and shows its exact figure in a tooltip, and a screen reader
reads the grid as its table, a row per row and a column per column; a year's days as tab stops
would take hundreds of presses to pass. Rows are 24 px at any width, so
`heatGridSkeletonHeight({ rows })` gives the room the grid takes once drawn for its section's
skeleton. Every cell has a hairline edge in the border role, which high contrast turns to its
strong edge, so a cell of the lightest band stands off the card; a cell under 4 px wide (a year of
days in a phone's width) draws edge to edge with its neighbours inside one such frame per row, so
the row stays a strip of its bands. Under forced colours, where the browser leaves an SVG's colours
alone, a cell is the system's canvas inside a CanvasText edge and its band a CanvasText mark that
fills it from its foot, none for the lowest band and the whole cell for the highest, the hatch in
CanvasText. Neighbouring bands stay 4 or more apart in OKLab lightness and distance for normal
vision and under protan, deutan and tritan vision: half the distance bar of 8 two series keep and
40 % of their lightness bar of 10, the least the blue ramp's own steps keep, since a band is read
beside its neighbours and every value is in the table and on focus. The red bands keep 6. Another
kind, or a red one in a unit other than counts, throws: the bands say how many from none, and a
measure is no alarm by itself.

```tsx
import { chartPointsOf, formatDate, formatTime, HeatGrid } from "@miragon/pulse-ui"

// A column per hour of the day, a row per day, each day's open incidents by the hour's start.
const columns = answer.hours.map((hour) => ({ key: hour.start, label: formatTime(hour.start) }))
const rows = chartPointsOf(answer.days, {
  key: (day) => day.start,
  label: (day) => formatDate(day.start),
  values: (day) => day.incidentsByHour,
})

<HeatGrid
  label="Open incidents per day and hour"
  categoryLabel="Day"
  kind="incident"
  columns={columns}
  rows={rows}
/>
```

A `HeatCalendar` draws a year in weeks on the heat grid's cells (owner decision K7 of #768): a
column per week and a row per weekday, up to 53 weeks of its range (54 where a range of 366 days,
a leap year or a year to the same date, starts on a week's last day), the months' short names over
the weeks their first day falls in, and the weekdays' beside the rows. Its `days` are `HeatCalendarDay`s `{ date, value }` (a type of
`./format` too), each `date` a calendar day as the page's source counted it, `2026-03-14`, never an
instant, which throws, as do a date that names no day, a day given twice, and a range that ends
before it starts or holds more than 366 days: the kit never puts an instant into a day, so no time
zone moves a value to its neighbour. `from` and `to` set the range, by default the earliest and the
latest day given; a day of the range without a value is unknown and hatched, never a 0, and a day
outside it draws no cell at all, never a band. The week starts on the day the view's locale says
(`Intl.Locale`'s week info: Sunday in `en` and `en-US`, Monday in `de` and `en-GB`, Monday where
the runtime says nothing), in the formatters' tag (`setFormatLocale`) where it speaks the view's
language, so its weeks and its dates read as the page's other dates do. Each day takes its band,
the legend names the bands, a lower bound draws in its bound's band with its arrow and the top
band open, and `kind: "incident"` or `"alarm"` takes the red bands, as on a `HeatGrid`. A screen
reader reads its table, a row
per day with its date in full (`Saturday, March 14, 2026`) and its value in words: every value with
its date, as the tooltip shows it, where a row per week would leave each day's date to be pieced
together from its row and its column, and a day outside the range would be an empty cell. The
weeks are one tab stop: focus arrives on the last day, the arrow keys move a day up and down and a
week left and right, Home and End to the first and last day on the row, with Ctrl or Cmd to the
calendar's first and last day, a key that would leave the range staying, and the tooltip names the
day in full and its exact figure. A week takes the width the plot shares, never wider than a row is
tall, so a day's cell is never wider than tall; where that leaves a week less than 12 px (a year at
360 px), the weeks keep 12 px each and scroll sideways in their region, the plot's one named tab
stop, while the weekdays stay beside it, the latest week shows first and the keys bring the day
they reach into view, so the page itself never scrolls sideways (WCAG 1.4.10). It is as tall as a
heat grid of seven rows, so `heatGridSkeletonHeight({ rows: 7 })` holds its room; where a system
draws its scrollbars in the page, a narrow plot's scrollbar adds its height.

```tsx
import { chartValueOf, HeatCalendar } from "@miragon/pulse-ui"

// Each day's date as the server counted it in the page's time zone, and its orders.
;<HeatCalendar
  label="Orders per day"
  from="2026-01-01"
  to="2026-12-31"
  days={answer.days.map((day) => ({ date: day.date, value: chartValueOf(day.orders) }))}
/>
```

## The BPMN diagram (`./bpmn`)

A process diagram with Pulse's markers, count badges and legend for any React page, with no host:
no MCP SDK, no TanStack Query, no zod (its tests bundle the entry to prove it). It draws with
bpmn-js, an optional peer only this entry imports, and brings its own stylesheet (the canvas in
the theme, the markers, the badges), so a page imports no CSS for it.

```sh
npm install @miragon/pulse-ui bpmn-js@18.33.1
```

```tsx
import { BpmnDiagram, DiagramLegend } from "@miragon/pulse-ui/bpmn"

export function Diagram({ xml }: { xml: string }) {
  return (
    <>
      <DiagramLegend scope="Badges count every version, drawn on v3." />
      <BpmnDiagram
        xml={xml}
        ariaLabel="Bike Leasing, version 3"
        decorations={[
          {
            elementId: "Activity_DecideOnApplication",
            counts: [{ kind: "running", count: 33 }],
            incident: false,
          },
          {
            elementId: "Activity_SendPolicy",
            counts: [{ kind: "incidents", count: 7 }],
            incident: true,
          },
        ]}
        onSelect={(element, count) => console.info(element.id, count.kind)}
      />
    </>
  )
}
```

- **One badge scheme**, the shared screens': an element's counts sit apart over its top right
  corner, its open root incidents in red, the incidents in the instances it called in a quiet
  badge of their own (never part of its incident count), its running instances in blue; only an
  own root incident outlines the element. A count `undivided` is an element's incidents together
  (`COUNT_TERMS.undividedIncidents`, the engine-core README's rule for an `undivided` row): drawn
  as the quiet badge, said as "12,000 incidents together, here, inside it and in called
  instances"; a count `atLeast` is a lower bound, drawn "4+", said "≥ 4" and shown even at 0.
  `decorations` takes the screens' diagram decorations as they are (`DiagramDecorations.of` of
  `@miragon/pulse-screens`); `markers` outlines an instance's wait, open task or incident without
  a count. An element the drawing lacks is skipped without an error.
- **Counts in words.** Without `onSelect` the badges are a drawing and the page says the counts
  elsewhere; with it each count is a button named by its element and its figure, and
  `selectable` draws one that leads nowhere without a button. `nameOf` names an element (default:
  its name in the XML). `renderCounts` draws a surface's own counts in each element's anchor.
- **The frame.** Its height is the diagram's own (240 to 560 px), a fixed `height`, or `"fill"`
  for the box it sits in; `maxHeight` caps it (an MCP view passes widget-shell's
  `useDiagramMaxHeight`). The zoom bar sits top right, bpmn.io's link bottom right, the fit
  keeps the drawing clear of both. The canvas follows the theme: light, dark (`data-theme`,
  `.dark`, or the system's scheme where the page sets no mode), high contrast
  (`data-cd-kontrast="hoch"`) and forced colours.
- **For a drawing of your own**: `useBpmnViewer` with `BpmnZoomControls`, the canvas's tokens
  (`BPMN_TOKENS`, `BPMN_CANVAS_VARS`, `BPMN_OVERLAY_CSS`), `CanvasBadge` (the badge, as the blocks'
  `Badge` slot) and the one BPMN name reader (`readBpmnNames`, `parseBpmnNames`).

## Your own brand

The theme maps role variables (`--primary`, `--interaction`, `--link`, `--focus`, `--<tone>`,
`--<tone>-soft`, `--<tone>-surface`, `--<tone>-ink`, radii, shadows, fonts) onto the vendored
`--cd-*` tokens, in light and dark. The neutrals carry the Miragon guide's `--cd-ui-*` roles:
`--background` and `--muted` its ground (`#F9F7F7` on light), `--card` its surface, `--popover`
and `--raised` its raised surface, `--accent` its hover, `--border` its line, `--muted-foreground`
its quiet text, `--scrim` its backdrop. The mode follows `.dark`, `data-theme="dark"` and the
guide's own `data-cd-theme="dark"`; a root with none of `data-theme`, `data-cd-theme` and
`data-theme-mode` follows the OS (`prefers-color-scheme: dark`), and `data-theme="light"` keeps
it light. `data-cd-kontrast="hoch"` switches high contrast (no shadows, stronger edges and quiet
text, a 3 px focus) and forced colours keep every state visible. Your brand overrides role
variables only, never a `--cd-*` token, under `:root` AND the dark scopes
(`.dark, [data-theme="dark"], [data-theme-mode="dark"], [data-cd-theme="dark"]`), or a light-only
value shows in dark; for a page that follows the OS, also inside
`@media (prefers-color-scheme: dark)` on
`:root:where(:not([data-theme], [data-cd-theme], [data-theme-mode]))`. A page that imports
`pulse-ui-css.js` writes it in a `<style>` in its `<body>`, which comes after the kit's ("Use in
a page without a build", above). Measure it in a test with `@miragon/pulse-ui/testing`:
`parseThemeVariables(...themeStylesheets(), brandCss)` and `contrastFindings` over
`toneContrastPairs()` and `ROLE_CONTRAST_PAIRS`; the values for the OS's dark root are measured
too (`os-dark`), wherever they resolve a pair apart from the dark scopes' values.

The density roles set the size of controls, rows and bars on every surface, compact by default
and in `rem` on the guide's shell ladder (`--cd-shell-zeile` 40 px, `--cd-shell-eintrag` 36,
`--cd-shell-rand` 12 at a 16 px root): `--bar-h` 40 px, `--toolbar-h` and `--entry-h` 36,
`--control-h` 28, `--control-h-xs` 24, `--control-h-lg` 36, `--row-h` 28, `--cell-px` 12 and
`--cell-py` 4, `--gutter` and `--section-gap` 12, `--segment-h` 24, `--badge-h` 20 and
`--button-radius` (sm). On a coarse pointer (`any-pointer: coarse`) and inside an element marked
`data-density="comfortable"` they take the comfortable step: 36 px controls, 40 px rows,
toolbars and menu entries, a 48 px bar, a 16 px gutter, the md radius on buttons. Tailwind reaches
them as spacing keys (`min-h-control`, `h-row`, `size-control-xs`, `p-gutter`, `gap-section`,
`min-h-bar`, `min-h-toolbar`, `min-h-entry`, `h-segment`, `h-badge`), `px-cell` and `py-cell`,
and `rounded-button`; `cn` merges them against Tailwind's own steps. A brand that sets a density
role under `:root` sets it for both steps, since its stylesheet comes after the theme. A host
that stays compact on touch (an editor, as the editor itself does) marks its root
`data-density="compact"`. A field's text has a role of its own, `--field-text` (the `text-field`
utility): 13 px, 16 px on a coarse pointer, where iOS zooms into a focused field with smaller
text, and 13 px again under a host's `data-density="compact"`; `data-density="comfortable"` alone
leaves it at 13 px, since density never scales type.

The kit's controls stand on them: `Button` is 28 px in its default and `sm` sizes, 24 px in
`xs` (in a notice strip, to copy, and a table row's actions, so a row keeps the row height), 36 px in `lg` (a dialog's footer), its icon sizes square, with the sm radius; its
`toolbar` variant (an icon and a label at 400) hides the label visually, never from the
accessible name, inside a bar narrower than 36rem (the container named `bar`: `ViewBar`,
`Toolbar` and `StatusStrip` set it, any other container leaves the label alone), and turns square
around its icon (a toolbar button without an icon keeps its label); a `ViewBar`'s actions show
their labels again under 30rem, where they take a line of their own below the title. A bar runs from edge to edge
of its surface with the gutter at its sides (widget-shell's `WidgetShell` pads only its content,
never its bars), so its controls line up with the content below; a `Toolbar` inside that content
reaches the card's edges with `-mx-gutter`, as a view's tab bar does. A `StatusStrip` keeps an
engine's raw text (`details`) behind a Details button and opens it under its line, outside the
live region, so the strip stays one line until the reader asks. `Facts` sets a term on its
value's baseline. `Input` and `NativeSelect` are
28 px on the ground (`Textarea` too, three lines high at least), `Tabs` with `variant="line"` is
a view's 36 px tab bar (a 2 px `--interaction` bar under the active tab; `TabCount` for a count,
`≥ 2,000` for a capped one and `—` for an unknown one, said in words in the tab's name, both in
the kit's locale; an `aside` at the bar's end, outside the tab list; one line whose tabs scroll
inside the bar where they need more room, the focused tab and the selected one, once drawn and
whenever the selection changes, scrolled into view; under forced colours the list stops on the
bar's rule, so the rule runs whole), `SegmentedControl` is a
radio group of 24 px segments with one tab stop whose arrow keys, Home and End move the check,
each segment with an optional count (compact on screen, exact for a screen reader, both in the
kit's locale), tone icon and note (for a host that passes `busy`, `aria-busy` and the picked
segment checked at once until the value follows or the change ends; `disabled` for a read-only
field, its check kept), a menu entry (`MENU_ITEM`)
is 36 px, and `Icon`'s `dense` is the 12 px icon of the named deviation. `Dialog` is at most 560 px wide in
three parts that carry its spacing: `DialogHeader` (16 px above, 24 px left, 8 px below, the
close button's corner kept clear), `DialogBody` (24 px on the sides and below) and
`DialogFooter` (a rule above, 24 px on the sides, 16 px above and below, its buttons `lg`).
`side="left"` makes it a drawer along the window's left edge (a page's navigation under its wide
layout), 18rem wide at most, with the same scrim, focus trap and Escape.

`Field` wires a label above its control and a hint and an error below it (`htmlFor`,
`aria-describedby`, `aria-invalid` while the error shows): `Input`, `Textarea`, `NativeSelect`,
`Checkbox` and `SearchField` take the wiring by themselves, another control through a function
child. The error says what is wrong next to the control; the entry stays as typed. A
`NativeSelect` whose choice loads or switches something spreads `useSelectChoice`: a key in the
closed select only shows a value, and Enter, a pick from its list or (with `leave: "commit"`)
leaving it commits the choice, so an arrow loads nothing (WCAG 3.2.2). `Checkbox` is
the guide's 18 px box with a 24 px target, its edge and check in `--interaction` when checked,
a minus for `checked="indeterminate"`. `Progress` is a `progressbar` that needs a name and its
value in words (`valueText`) and fills to its `value` of `max` (100 by default); without a `value`
it runs, and stands still as a dashed line under reduced motion. `SearchField` is a 200 px field with its search icon inside and a clear button:
it calls `onChange` with the trimmed text once typing pauses (`delayMs`, 300 ms), at once on
Enter, the clear button and Escape, and follows its `value` (the search in effect) when that
changes from outside. Its name, placeholder and clear button come from the kit's catalogs
(`searchField`).

## Help and feedback

- **Documentation:** this README is the kit's reference. The docs site's
  [UI kit](https://miragon.github.io/pulse/kit/) says which packages a page of your own takes, the
  three paths to one and how its [charts](https://miragon.github.io/pulse/kit/charts) take data of
  any MCP server; a page in claude.ai starts from
  [Claude artifacts](https://miragon.github.io/pulse/mcp/claude-artifacts), a server of your own on
  Pulse's modules from [Build your own server](https://miragon.github.io/pulse/mcp/build-your-own).
- **Bugs and ideas:** found a bug or missing something? [Open an issue](https://github.com/Miragon/pulse/issues).

## Contributing

How to build, test and change Pulse is in [CONTRIBUTING.md](https://github.com/Miragon/pulse/blob/main/CONTRIBUTING.md).

## Credits

Built and maintained by [Miragon](https://miragon.io/), a consultancy for process automation and software architecture. It builds on [shadcn/ui](https://github.com/shadcn-ui/ui) and [bpmn-js](https://github.com/bpmn-io/bpmn-js) by [bpmn.io](https://bpmn.io/).

Looking for more? See [Miragon AI](https://miragon.ai/) for our other AI tools, or [all our tools](https://miragon.io/tools/).

## License

[MIT](LICENSE) © Miragon GmbH. The primitives build on the components of
[shadcn/ui](https://github.com/shadcn-ui/ui), MIT © shadcn: its licence is in
[src/primitives/LICENSE](src/primitives/LICENSE), which the tarball ships with them. A bundle that
holds them lists it with its licences, as the Pulse server image does.
