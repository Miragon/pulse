# CLAUDE.md (packages/core/ui)

Rules for agents working on `@miragon/pulse-ui`, the design kit every Pulse UI is built from. Read
them too before work on `packages/core/blocks`, the webview of `packages/core/runtime-view`,
`apps/web`, the engine module's widgets and `apps/mcp-server/src/ui`. The root `CLAUDE.md` holds
invariant 6 and the kit surface, the package's `README.md` describes every part; this file adds the
deviations from the design guide and how to use the kit. A path that does not start at the
repository's root is one of `packages/core/ui`.

## Deviations from the design guide

The guide's skill is not installed everywhere, so each deviation stands here in full. Each is an
owner decision: never "correct" one back to the guide, and add none without the owner.

### Embedded chat widgets

The web app shares the rules on language, titles, charts and diagrams.

- **Theme:** the host's, without a host the OS's, never a switch of the widget's own. The host sets
  neutral roles only (`packages/core/widget-shell/src/ui/host-context.test.ts`).
- **Regions:** 1 px lines part them, since a host's one background colour sets `--background`,
  `--card` and `--popover` alike (no gate).
- **Font:** Geist, then the host's font, then the system's (`src/theme/theme-css.test.ts`).
- **Language:** German and English by the host's locale, else English, not German only.
- **Frame:** a view has a bar with its title and actions, not the guide's borderless canvas.
- **Title:** 13 px at 600 in the 40 px bar; 28 px at 700 only at app level (the landing, all
  engines: `WidgetHeader` with `size="app"`), not the guide's h1 of 40 px
  (`src/components/WidgetHeader.test.tsx`). 28 px is the guide's type step h2, not the element: in
  the DOM either title is the page's one `h1`.
- **Charts:** one blue ramp from `--cd-info-soft` to `--cd-blau`, two series at most; red only for
  incidents or the one alarm a page names itself, never green (`src/format/ramp-series.test.ts`).
  The red bands of a `HeatGrid` or `HeatCalendar` of such counts are the one tinted surface red
  takes (`src/theme/heat-ramp.test.ts`). Draw with the kit's charts: no gate sees an SVG of your
  own. On dark BPMN paper the heat runs from `--cd-schwarz` to `--cd-blau`, lightened, which the
  owner has not decided yet.
- **Diagram labels**, in the editors too: bpmn-js's Arial (`BPMN_LABEL_STYLE`), not Geist: modelers
  size label boxes for Arial, and Geist, up to 8 % wider, would wrap in them. Chrome, tooltips,
  popups, badges and overlays stay in Geist (`src/theme/bpmn-labels.test.ts`).
- **Komet:** only at app level (`KometMark` on the landing, `AppEmptyState` for a first start or no
  engines), never in a list, which takes `TableEmptyState` (no gate). A customer's brand hides it
  with `--brand-mark-display: none`.
- **Zoom bar:** top right, since bpmn.io's link sits bottom right
  (`src/bpmn/bpmn-zoom-controls.test.tsx`); in the editors the bar is bottom right, the link bottom
  left. Never cover or remove that link: bpmn-js's licence requires it.

### Density, on every surface

The density roles equal the guide's shell tokens at a 16 px root, but for the values
`src/theme/theme-density.test.ts` names (the comfortable step on touch: the README). The deviations:

- Controls and clickable table rows are 28 px, not 36 px; labelled buttons take radius sm, not md.
- `xs` buttons are 24 px, in notice strips, to copy and in table rows, so a row stays 28 px high
  (`packages/connectors/engine/engine-connector/src/row-actions.test.ts`, for its tables only).
- Toolbar buttons have weight 400 and counts are pills
  (`src/primitives/compact-primitives.test.tsx`); the docked notice strip has no 4 px edge
  (`src/components/StatusStrip.test.tsx`).
- Icons are 12 px at stroke 2.5 beside dense text and on the diagram's 20 px overlays (`Icon` with
  `dense`), only in the files a brand gate lists with a reason (`allowDense` of `scanIconSizes`),
  otherwise 16 or 24 px.

### The editors' webview

The webview of VS Code and Orca shares density and diagram labels, speaks English only and stays
compact on touch. The count badges on its diagram stay filled 20 px pills
(`apps/vscode/docs/adr/user-interface.md`).

## Words and language

- German: address the reader as "du", write "AI", never `KI`, and "CIB seven", with normal
  capitalisation and no dash as a connector. English: sentence case, active voice, no em dash as a
  connector. An error message says what happened and what the reader can do.
  `catalogTextFindings` holds the dash, `KI`, "CIB seven", "du" and plurals, review the rest.
- A count reaches a catalog entry formatted, and the entry puts the noun in the right number
  (`isOne`, `countOf`), never as two keys (only the engine module's `catalog-text.test.ts` sees
  such a pair).

## Tones and numbers

- A state's tone comes from `SITUATION_TONES`, `VERDICT_TONES` or `READ_FAILURE_TONES`
  (`src/tones`), never a literal, so a situation has one colour everywhere; only a notice's strip
  names its own. Never a green "healthy": nobody checked it (`src/tones/situations.test.ts`).
- Numbers stay neutral: an alarming count shows an icon of its own shape and words (`CountFigure`,
  `CountBadge`), never a coloured number, a tinted pill or tile (no gate); only a badge on a BPMN
  diagram is filled.
- A count's header names its version scope, "all versions" (`COUNT_TERMS`) or the version: the
  chat's process view counts every version of a key, the web app's and the editors' one, so one word
  can stand over two numbers (`docs/glossary.md`; no gate sees a new count without it).
- A state in a cell or a count in a header is a `StateLabel`, never a tinted `StatusBadge`; only a
  view's own state in its header may be one.
- Dates, durations, numbers, counts and short ids go through the kit's formatters in the view's
  locale. ESLint misses a duration or an id you cut yourself: use `formatDuration` and `shortId`.

## Kit rules

- In the chat and the web app only the `./bpmn` entry draws BPMN (`BpmnDiagram`, or `useBpmnViewer`
  with `BpmnZoomControls`), or badges and contrast drift apart; no gate holds the engine module's
  widgets to it. Its colours follow the theme and come from `src/bpmn/bpmn-tokens.ts` alone.
- A chat view passes `useDiagramMaxHeight` as the diagram's `maxHeight`, or it outgrows the card (no
  gate).
- `src/tokens` holds the brand tokens unchanged and the roles map onto them, in light and dark:
  never fork a hex value (`src/theme/token-drift.test.ts`, `src/theme/theme-css.test.ts`).
- Text sits on `TYPE_SCALE`, at least 13 px, in weights 400, 600 and 700 (`scanTypeScale`).
- Icons are Lucide through `Icon`, which sets the stroke, never glyphs or emoji (`scanGlyphs`).
- `apps/mcp-server/src/ui` runs the glyph and outline gates alone; review holds the rest.
- A form says what is wrong next to the control (`Field`, `aria-invalid`) and never changes the
  entry silently, or the engine gets another value than typed (`src/kit/field.test.tsx`).
