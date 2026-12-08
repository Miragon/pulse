# User interface

- Status: accepted
- Last reviewed: 2026-11-21 (the engine tab's column set: Incidents beside With incident, the open root incidents of each process over every version, and the legend of the counts beside the search, the blocks' `ProcessTable` and `ListFilterBar` as on the web app's engine screen); 2026-11-20 (a process's building blocks: the definition view's filter bar, chips and condition dialog are `@miragon/pulse-blocks`' `InstanceFilterBar`, which offers the kinds of condition the engine refuses disabled with their reason, the owner's decision that day, and counts its conditions in the funnel's name; its instance list's state labels and incident flag held to Pulse's situation table where the view renders them; the webview's ceiling under the owner's 500,000 B); 2026-11-18 (production also where a profile's `environment` says `production`, and no LOCAL badge for an engine whose profile names another environment); 2026-11-15 (a broken board widget a card with its problems in its place, a board's notes a quiet strip, the Boards view counting refused widgets and notes; a worker's error named only where the incident stops a worker task, an instance without a business key named by its copyable id once, the Engines tree selecting the node it shows for the tab that is active; an incident's cause labelled by its source, every text that finds nothing deployed allows for a missing permission, the cut-off note names no end of a list); 2026-11-14 (the switch of D9 landed: the webview draws pulse-ui's `Icon` over `lucide-react`, its copy of Lucide's glyphs went; its bundle ceilings and the two cascade rules of its stylesheet; the split's handle a 24 px target with a forced-colours line); 2026-11-12, later the same day (decided, D9 of [ui-foundation.md](ui-foundation.md): the webview moves to React on `@miragon/pulse-ui` in one switch; its 12 px icons become the density deviation every surface shares; its notice strips become pulse-ui's `StatusStrip`; its sizes come from pulse-ui's density roles; its red and orange counts turn neutral with a tone icon); 2026-11-12 (a button beside the "can't move" sign copies the CLI command its reason names); 2026-11-09 (the Engines tree's problems in the profile format's words, a cockpitUrl's trailing `#/` dropped); 2026-11-08 (the tones of Pulse's situation table; times, durations, counts and short ids from Pulse's formatters; 2026-10-26: boards, see [boards.md](boards.md); live updates, see [live-updates.md](live-updates.md); moving a token; bulk cancel, see [writes.md](writes.md); migration, see [migrations.md](migrations.md))

## Context

Developers are the primary users (maintainers in Miragon/bpmn-modeler#1688). Four
cockpit personas (a C7 process developer, an ops engineer on call, a BPM consultant and
a C8 developer) ranked their jobs; the UX concept follows the Miragon design system for
built software surfaces (`miragon-brand:modeler-tool-design`) and VS Code's UX
guidelines.

## Decision

### Name

**Pulse**, the name of Miragon's process operations for the Camunda 7
family ([Miragon/pulse](https://github.com/Miragon/pulse), an MCP server). Same engines, same
questions, another surface: this extension is Pulse inside VS Code. The Marketplace shows
"Miragon Pulse" because the bare name is crowded there. Not "Operate" (Camunda 8's app and
Miragon's CLI) and not "Cockpit" (Camunda 7's webapp).

### Information architecture

| Surface                           | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Activity Bar container _Pulse_    | One native tree, **Engines** (engine › definitions with `n running in all versions · latest vN` and a red incident decoration; a click on an engine opens its overview, the twistie expands it; the engine or process of the active tab is selected in it, the very node the tree shows, so no read stands between a tab and its selection, and when VS Code reports a tab active late and then inactive, the tab still active takes the selection back; on top, an error item per problem of a broken `.pulse.json`, e.g. `.pulse.json: The text is not valid JSON (line 1, column 2).`, a warning item per note on the file's root, an error item per project file under its former name, each opening its file); open incidents show as the red decoration and count per definition, and in the engine overview's _With incident_ scope                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Activity Bar view **Boards**      | One entry per `.pulse/boards/*.board.json`, named by the board's title with its file name beside it, an error icon and the problem count on a broken file or on one with refused widgets ("payments.board.json · 2 problems"), else the count of its notes ("· 1 note"); shown only when the workspace has a board; **New Board…** in its title bar and in the Engines menu ([boards.md](boards.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Webview editor tab **Board**      | "Shop operations · Board": the header names the board and its engines, Refresh and Open file, never an access chip (each engine has its own); one strip per engine that failed (with Set credentials… or Edit connection…) or is in neither `.pulse.json` nor the CLI's user config (Edit connection…), a line of the engines that answered (production name in red when configured), then rows of cards that stack below 760 px. A counter shows the total, "from 2 of 3 engines" when one is missing, the threshold and which engines crossed it, one clickable line per engine ("not read" where it was not); an instance list is one table with an Engine column, the rows of each engine together and "showing 50 of 1,204" per engine below it; a process diagram is the definition panel's canvas, 320 px high, with its badges and Open process, and a click on a count opens the process at that element; an incident list is one table of Engine, Process, Element, Message and Since with "first 50, more open" per engine; a widget the file breaks is a card in its place that says Pulse reads nothing for it until you fix it, lists each problem with its path and reason and opens the file; a key the format does not know is one quiet info strip ("1 note on this board", the notes behind Details, each after its path; a diagram too long to roll up adds a note there after its tile's title and engine); a file that gives no board lists each problem with its path and reason above the last valid board |
| Webview editor tab **Engine**     | One per engine, "shop-dev · Processes": the header names product and version from `describeEngine`, access, freshness, Refresh and the web UI's start page; one filter bar (scopes _All · With incident_ with counts, search by name or BPMN process id, the engine's summary "3 processes · 172 running · 10 with incident · all versions", the scope of every count in the table); a table Process (name, BPMN process id muted) · Latest version · Running · With incident · Incidents (the open root incidents, a copy at a call activity never counted; both neutral with an incident's tone icon, see Visual language, a count the engine stopped at as `≥ 10,000`), instances with incident first, then running, then name; beside the search a legend behind `?` says that each count covers every version and why _With incident_ may stand above _Incidents_ (a caller that waits for an incident in an instance it called). A row opens the definition panel at the latest version (the tab the Engines tree opens), Ctrl/Cmd+click to the side                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Webview editor tab **Definition** | The header names the process (its BPMN process id when it has no name) and the version picker, not the id beside the name. Deployed diagram of one version with a badge cluster per element (running, incidents, incidents in called instances; a click on a count filters the instances to the element and its scope, _With incident_ for both incident counts, _Running_ for the blue one), a jump into each called process, version picker with per-version counts, _Open model_ in the header when a local `.bpmn` declares the process (centred on the filtered element, the tooltip says when the file differs from the deployed version) and a code button on the filtered element's shape when its code is found, notices (older versions still running, drift), one filter bar above the instance table (scopes _Running · With incident · Ended · All_ with counts, element filter, business-key search, badge legend behind `?`); on a writable engine a checkbox column, a selection bar and a bulk strip to cancel or migrate many instances                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Webview editor tab **Migration**  | One per engine and process, "Order fulfillment v2 → v3 · shop-dev": the target picker in the header, the source and target diagrams side by side (stacked below 900 px), the mapping table with one select per element, the action row with the summary and Migrate or what blocks it, and the shared bulk strip ([migrations.md](migrations.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Webview editor tab **Instance**   | A code button on the shape of the clicked element and of every incident element whose code is found, a header with id, definition, caller and start (or end) to the millisecond but no state or incident label (the diagram, the Incidents tab and its count say that), a strip docked under the header only for several incidents (their count and the first root cause, no actions) or a suspended or ended instance, waiting and incident markers, the path it took (done elements and taken flows in green), a jump into the called instances of each call activity and back to the caller, tabs History (each element run with start and end to the millisecond, and duration) / Incidents (each card with what the local model configures on the element, its file and whether it differs from the deployed version, _Open in model_ and _Open code_, all only when found, plus the actions the strip does not already offer for that incident; no message the root cause already repeats, no engine type beside the incident id; [local-sources.md](local-sources.md)) / Waiting / Variables in one bar with the marker legend behind `?`, engine types and scopes, an inline editor per editable variable, links into called instances, copy buttons                                                                                                                                                                                                                                                                       |
| Native read-only document         | Complete stack trace or error message, with links from application frames to their line and from thrown and frame classes to their declaration in the workspace                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Status bar                        | One item: active engine, `$(eye)` read-only or `$(edit)` writable, red background for production; with a `.bpmn` open its running and incident counts, click shows its runtime data                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Commands                          | Go to Process Instance… (id or business key), Open Engine Overview… (picks an engine when there are several), Show Runtime Data for This Model (`.bpmn` explorer menu and an icon in the editor title bar), Switch Engine…, Set Credentials…, Configure Engines, Refresh                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |

Runtime UI stays out of the BPMN modeler's own toolbar: modelling users are not
confronted with runtime data (#1688).

### Visual language

- The webview uses only Miragon `--cd-*` tokens (mostly the `--cd-ui-*` roles) from
  vendored, unchanged token files (`packages/core/runtime-view/src/webview/theme/`); no `--vscode-*` colour
  (ESLint enforces it). The
  renderer draws with the two light roles plot and text; they are constants that a drift
  test pins to `cd-tokens.generated.json`, so the bundle carries no token map it does not
  read (303 B gzip); `diagram/canvas-roles.ts` is the one file pulse-ui's colour gate allows
  a raw colour in (`apps/vscode/test/architecture/brand-gates.test.ts`). The repository's
  token drift test holds each token the vendored copies share (this one, pulse-ui's and the
  docs kit's) to one value per scope. Native surfaces use VS Code theme colours only.
- Light, dark and high contrast switch by CSS only: the cd-canvas role classes are
  assigned to the rendered SVG once per import; viewbox and overlays stay.
- One severity ladder: incident (danger, full badge), incident in a called instance
  (outline), running (blue badge), stale (outline). The tones of a state are Pulse's, the same
  the MCP widgets show: the state labels take theirs from `SITUATION_TONES`
  (`@miragon/pulse-ui/tones`: running info, suspended and ended neutral, an incident danger), and
  `packages/core/runtime-view/test/webview/situation-tones.test.tsx` holds them to that table by their rendered
  colour, the labels and the incident flag in the light and dark themes with and without high
  contrast, the badges in the light theme: the filled ones keep the palette's full colour under
  white text in every theme. The table tones a state only; the diagram's green path (the elements
  an instance passed, the flows it took) and a notice's strip are drawings of the extension's own.
  No state by colour alone, no green
  "healthy", no greyed-out write buttons; production is red only when configured
  (`pulse.environments`, or a profile's `environment` `production`), never guessed from a name,
  and an engine on this machine is LOCAL only while its profile names no other environment. The
  panel headers name neither engine nor environment (a board's names its engines, since it spans several): the Engines
  tree and the status bar do, and every write dialog
  names both ([writes.md](writes.md)).
- Geist / Geist Mono, Lucide icons in the webview, codicons on native surfaces. The labels
  bpmn-js draws on the diagram are its own Arial (12 px in a shape, 11 px beside it), the canvas
  text of Camunda Modeler and bpmn.io, whose label boxes are sized for it: Geist, up to 8 % wider,
  wrapped labels that fit there. A named deviation the cockpit shares (owner, 2026-11-14; D9 in
  [ui-foundation.md](ui-foundation.md)): both hand bpmn-js pulse-ui's `BPMN_LABEL_STYLE`, and the
  diagram's tooltips, popups, badges and overlays stay in Geist. The
  webview draws pulse-ui's `Icon` over `lucide-react`, at the repository's one pin. An icon is
  16 px in the chrome and 12 px beside dense text and on the diagram's 20 px overlays
  (count and move badges, the code and move buttons, inline links and warnings): 12 px is a
  named deviation from the design system's 16 and 24 px, the one other size `Icon` takes,
  and pulse-ui's icon size gate allows it only in the files
  `apps/vscode/test/architecture/brand-gates.test.ts` lists, each with its reason; an entry no
  icon needs fails. Since D9 it is the density deviation every surface shares, at stroke 2.5,
  in the files the icon gate lists (the root `CLAUDE.md`, "Abweichung Dichte, für alle
  Oberflächen"); `Icon` with `dense` is the 12 px icon.
- Sizes are the compact ones every surface shares (D9): 40 px bars, 36 px filter bars and tab
  lists, 28 px controls and table rows, 24 px strip buttons, a 12 px gutter, 13 px dense text.
  They come from pulse-ui's density roles (`rem` on the guide's `--cd-shell-*`
  tokens) instead of the webview's own stylesheets, so the reader's font size and VS Code's zoom
  scale them; a coarse pointer gets the comfortable step.
- Numbers stay neutral (D9, invariant 6 of the root `CLAUDE.md`). The _With incident_ and
  _Incidents_ counts of the engine overview and of a scope and a board counter's count over its threshold are neutral
  and carry a tone icon of its own shape (an incident's, a warning's) with its meaning as screen-reader text, never a coloured
  number or a dot alone. The diagram's count badges stay solid 20 px pills, a named deviation.

### Moving a token

A move starts on the diagram, where the token is: selecting an element that holds a
token puts a move button (arrow) below its shape, beside the code button, where every
element action sits like a bpmn-io overlay; a token that cannot move gets a "can't move"
sign there with the reason as its tooltip, so no button is greyed out. When the reason names a
CLI command (a token behind an event-based gateway, [writes.md](writes.md)), a copy button
beside the sign, "Copy CLI command", copies that command. The tables stay free of write columns; on a writable engine the element names in the Waiting tab select the element on the diagram and focus its move button, or that copy button, the keyboard path to a move. The move panel takes the place of the tabs: the diagram outlines the allowed
targets dashed and dims the refused ones, a click on a refused one says why in the
panel's status line, and a "To" list is the keyboard path to the same targets. Once a
target is picked, the source shows "−1" with a struck-through label and the target "+1"
(a re-run shows "runs again"), and the review list says what the move does, its
warnings and "This can't be undone." A reason is required; Escape or Cancel closes the
panel and puts the focus back on the move button. The core decides every target, refusal,
effect and warning; the webview only draws them.

### Notices are docked strips

Headline, outcome of the last write, problems and definition notices are one-line
strips directly under the header. A single incident gets no headline: its card already
says it all, with its actions (Stacktrace, Open in model, Open code, Retry) next to what
they act on. Only several incidents, in parallel paths or called instances, get one, as a
summary without actions. Strips are never cards floating on the diagram: tone colour,
icon, a title that never shortens, a detail that ends in "…" with the full text in the
tooltip, actions on the right. Below 900 px the actions show their icons only, below
480 px the detail is dropped (container queries). A problem offers Reconnect, plus Set
credentials… (straight to the prompt for that engine) when the engine rejected the
credentials, or Edit connection… for the other connection problems. By D9 the strips are
pulse-ui's `StatusStrip`, the block the MCP cockpit shows its notices in too:
one line on the tone's surface, without the guide's 4 px edge (a named deviation), only a
danger strip announced as an alert, and a label that gives way on a narrow strip stays the
action's accessible name.

### One filter bar, resizable tables

The bottom pane of the split starts with one 36 px bar; it replaced the legend line under
the diagram, the "Instances … · n running" header and the toolbar. The handle between the panes
is a 24 px target over its 1 px line (WCAG 2.5.8), 20 px above the line and 3 px below, so it
covers none of the definition panel's filter controls, and the instance panel's tabs keep 33 of
their 36 px outside it; the diagram's canvas ends 8 px above the line, which keeps the bpmn.io logo
and the zoom bar out of its reach. A drag keeps the line where the pointer took hold of it. Under
forced colours its line is `CanvasText`, and `Highlight` on hover, while dragged and with focus,
which also outlines the target.

- **Definition panel:** scopes with counts, element chip, business-key search, the
  filter button (a funnel) with one chip per variable condition and, at the far end, the legend
  button. The scopes are a `radiogroup` ("Show instances") with one tab
  stop on the checked radio; ←/→/Home/End move and select, the latest request wins,
  and the checked segment is boxed, not underlined (an underline means tabs). Each
  scope shows `DefinitionView.scopeCounts` (compact, the exact value in the tooltip, a
  red "With incident" count when it is above 0, neutral with a tone icon from the switch of
  D9 on). Counts follow the element filter, the business-key search and the variable
  conditions, so a count says what a click shows; the version totals stay in the version
  picker. While the panel refreshes the old counts stay and the group is
  `aria-busy`.
- **Variable conditions:** the funnel button ("Filter by variables", with conditions their
  count beside the icon and "…, 2 conditions" in its name) opens a modal `<dialog>` for one
  condition: name, _Compare as_ (Automatic, Text, Number, True or
  false, Date and time, Null), the operators that fit the type and the value. Opening
  it sends `suggestVariableNames`; the core reads `listVariableNames` once per version and
  republishes them as `DefinitionView.variableNames`, which the name field offers in a
  `datalist` while it still takes any text (no names, no list; a failed read suggests
  nothing). Value stays editable before a name is set: a disabled field would drop out of
  the tab order without saying why, and Apply names a missing name. Date and
  time takes a `datetime-local` field and offers _is after_ and _is before_, read in the
  local time zone; Null asks for no value and offers _is null_ and _is not null_; the
  dialog says that JSON and object variables cannot be searched. Apply adds it, or replaces the
  one whose chip was clicked; every chip (`amount > 100`, `route = "review"`, text in
  quotes) has its remove button and keeps its width up to 240 px, the bar wrapping into a
  second row instead; all conditions must hold, at most 5. Automatic reads
  `42` and `-4.5` as a number, `true` and `false` as true or false and anything else as
  text; _matches_ compares text and _is greater than_ and _is less than_ numbers. The dialog
  offers every way of comparing and every operator; what the engine refuses
  (`DefinitionView.refusedVariableConditions`: _Date and time_ for `date`, _is greater than_ and
  _is less than_ for `ordering`) shows disabled with its reason in the field's hint and the
  option's title, and Apply says inline what is refused instead of applying it (the owner,
  2026-11-20, as a pair with the web app's process screen).
  `VariableConditionRules` in the protocol holds these rules for the guard and the core,
  which also labels the chips (`DefinitionView.variableLabels`). The bar, the chips and the
  dialog are `InstanceFilterBar` of `@miragon/pulse-blocks`, its rules without words
  `VariableDraft`, whose operator table, number and date patterns and cap a webview test holds
  equal to the protocol's rules; a chip without the core's label is worded by the block as the
  core words it, which the same test holds equal to `VariableConditionRules.label`. The
  conditions survive a scope change, the element filter, the business-key search and a version
  switch, which resets scope and element only; the cancel confirmation names them in its filter
  line.
- **Instance panel:** the History / Incidents / Waiting / Variables tablist on the left, the marker
  legend button on the right. An incident card names its cause by its source, as the core decides
  it (`IncidentRow.causeLabel`): "Root cause" for a stack trace, "Worker error" for an error
  message where the adapter names the incident's wait a worker task (a Camunda 7 external task, a
  Camunda 8 job), "Cause" for any other, a Camunda 7 job the engine runs itself included, so the
  label never guesses from a job alone and no cause reads "Error" beside a BPMN error the local
  model names on the same card; the handover takes the same label. The bar names an instance by
  its business key and shows its copyable id among the facts; without a key the copyable id is
  the title, shown once, its whole value in the title's tooltip. A cut-off
  list says so ("Some lists are cut off, so Pulse shows only part of them"), never which end it
  keeps: the C7 adapter keeps the first entries, the C8 adapter the newest. Every text that finds
  nothing deployed allows for a missing permission (the engine overview, the definition panel, a
  board's diagram, a call button, both editors' Engines trees), since an engine shows nothing of
  a process to a login without the right to read it.
- **Engine overview:** the scopes _All_ and _With incident_ ("Show processes", the same
  radiogroup), a search by name or BPMN process id and, at the far end, the summary of the
  whole engine. The counts follow the search; the summary does not. A filter re-derives
  the view from the loaded snapshot, so it costs no engine call and shows no
  "Refreshing…"; after a failed refresh the list stays marked offline. Below 760 px the
  summary moves into the first row with the scopes. The legend of the counts sits beside the
  search, never beside the summary, whose line a phone's width needs whole. The columns are
  Process, Latest version, Running, With incident and Incidents (since 2026-11-21, the open root
  incidents the contract's `incidents` counts, the same figures as the web app's engine screen).
  The scope _With incident_ holds a process with an instance with incident or with an incident of
  its own outside any instance (Camunda 7's failed timer start), so no alarm shows outside it.
  No column sorts: `DataTable` cannot, and header buttons with `aria-sort` and a sort intent
  would cost more bundle than the fixed order (instances with incident, then running, then name)
  is worth.
- **Legend:** always behind a `CircleQuestionMark` button with a native `popover`, never
  inline: what a reader needs once hides instead of taking room every time. A diagram's legend
  opens above its button over the diagram; the engine overview's legend of the counts opens below
  its button, under the filter bar beside the search. Digit-free shapes; its first line
  (definition: "Badges count running instances of vN") replaces the version line. The
  definition bar's parts wrap, so a part that does not fit moves to a further row instead of
  covering another, and Tab walks them as they show (no CSS `order`): the scopes, element chip,
  search, variable chips, then the legend button. From 760 px the legend button stands at the end
  of the first row, level with the scopes, in a column as wide as the button, and the filters wrap
  before it, so a further row holds filters only (the owner's decision of 2026-12-08 on #838, for
  the wide bar). Below 760 px the bar is one row that wraps: the scopes take a row of their own,
  then element chip, search, variable chips and legend button. Container queries, no JavaScript.
- **Escape** clears the instance selection first and the element filter after it, only
  when no popover or dialog is open, focus is not in a field (a checkbox does not count)
  and no column drag is cancelled. In the variable dialog it closes the dialog only;
  Escape never clears a variable condition.
- **Columns** of the Processes, Instances, Waiting, Variables and History tables are resizable: a
  `separator` on the right edge of every header but the last (←/→ 8 px, Shift 32 px,
  Enter or a double-click fits the widest cell up to half the visible table, Home sets
  the minimum of label plus 24 px, Escape during a drag restores the start width). The
  first resize freezes every measured width into a `colgroup` with a fixed table
  layout; until then the tables fit their content. The last column takes the rest (at
  least 80 px), the table scrolls when it gets wider, and cut-off cells end in "…" with
  the full text in the tooltip. Widths are kept per panel and table in the webview
  state and checked when read. `Separator` holds the pointer and keyboard code; the
  split handle uses it too.

### Selecting instances and the bulk strip

Bulk cancel lives in the definition panel; who may and how it is confirmed is in
[writes.md](writes.md).

- **Checkbox column.** A fixed 32 px first column appears only on a writable engine,
  outside the _Ended_ scope and when a shown row can be cancelled. It has no resize grip
  and is neither measured nor saved with the column widths. Under _All_ an ended row has
  an empty cell. A click anywhere in the cell toggles the row without opening it. The
  header checkbox ("Select all shown instances") is tri-state over the shown rows that
  can be cancelled; unticking it while more is selected than is shown (after "Select
  all") clears the whole selection. Row checkboxes have no tab stop: the row keeps the
  focus, Space toggles it and Enter still opens it.
- **Selection bar** between the filter bar and the table, shown once something is
  selected: "12 selected" (or "All 117 running selected", announced politely),
  "Select all 117 running" while more run than are selected, "1234 match · narrow the
  filter to 1000 or fewer" above the cap instead, then _Cancel instances…_ and, when the
  process has another version and the engine plans migrations, _Migrate to version…_ or,
  while a run of the process is active, "Wait until cancelling 44 instances ends", and _Clear_.
  The button is never greyed out. Below 760 px the bar wraps and the note takes a row of
  its own.
- **Bulk strip**, docked under the header above the notices, one per process and engine,
  shared by its panels. It names the run's version when another one is shown ("of v2").
  States, with their actions:

  | State                  | Strip                                                                          | Actions                                    |
  | ---------------------- | ------------------------------------------------------------------------------ | ------------------------------------------ |
  | submitting             | "Cancelling 44 instances…"                                                     | none                                       |
  | running                | "Cancelling instances: 20 of 44 done", the failed count only when some failed  | Stop                                       |
  | running, unread        | the same title, "Pulse can't read its progress: " and the problem (warning)    | Stop                                       |
  | stalled                | "No progress for 5m 12s: 20 of 44 done" with the action's hint (warning)       | Stop                                       |
  | stopping               | "Stopping… 20 of 44 cancelled so far"                                          | none                                       |
  | stopped                | "Stopped. 23 of 117 cancelled, 94 still running."                              | Select the 94 still running, Dismiss       |
  | stopped, halted        | the same, "The engine keeps the halted operation. Stop again to remove it."    | Stop, Select the 94 still running, Dismiss |
  | finished               | "Cancelled 44 instances.", and "3 instances already ended and were left alone" | Dismiss                                    |
  | finished, some running | "Cancelled 40 of 44. 4 still running." (danger)                                | Select the 4 still running, Dismiss        |
  | start failed           | "Could not start cancelling." with the engine's message (danger)               | Dismiss                                    |
  | outcome unknown        | "Unknown whether cancelling started." (warning)                                | Check instances, Dismiss                   |

  With one left the action reads "Select the one still running"; it appears only while
  the run's version is shown and uses the ClipboardList icon. Stop appears only while
  the connection can write. Running, stalled and stopping show a 3 px progress bar on a
  track (`role=progressbar`, done plus failed of the total, with `aria-valuetext`
  "20 of 44 done"), which is not live. One hidden live region announces the strip's
  title only when the state changes: politely, assertively for a danger strip. The
  strip itself has no `role=alert`. While the engine lane is blocked the problem reads
  "Paused until the engine accepts the login again."

### Migrating instances

_Migrate to version…_ hands the selection to a tab of its own; the flow, its texts and
its rules are in [migrations.md](migrations.md). The layout: the header holds the source
version, an arrow and the target picker ("Pick a version" until one is chosen); the
diagrams sit side by side from a container width of 900 px and stack below it, each at
least 300 px high (a smaller canvas cannot fit the diagram); the target diagram does not
store its zoom, so the two never share a viewport. A click on a source shape focuses its
mapping row and outlines it; the target diagram then outlines that row's candidates
dashed and its current target solid, and a click there maps it. Elements without a mapping
where selected instances wait get a danger dashed outline and a "no mapping" chip in the
table. Under the table one 36 px action row holds the summary and the Migrate button, or in its place the
reason it is blocked (with the whole text in its tooltip) and, where it applies, "Leave
the 3 out", after which the focus moves to the button. A hidden live region announces
politely what the row offers when it changes: the button's label or the reason; the
summary itself is not announced. The focused mapping row carries `aria-current` and an
outline that stays visible in every theme. The tab shows the
bulk strip of the process like the definition panel; "Show why" opens the reasons as a
read-only document.

### Jumps into call activities and sub-processes

- **Sub-processes** keep bpmn-js' own drill-down: the plane opens in place, breadcrumbs
  lead back. Inner elements carry their own badges and markers. The core rolls them up
  to each collapsed shape it reads from the XML (`BpmnStructure`): the badge shows the
  engine's running count of the sub-process and the incidents inside as a solid badge
  (a click filters by the sub-process), the instance marker is the strongest inside. A
  refresh keeps the plane, a version switch returns to the top. Only the top plane's
  view is stored for a rebuilt webview, so a sub-plane zoom never lands on the top.
- **Call activities** get our own 20 × 20 button where bpmn-js puts its drill-down
  (bottom −7, right −8, `bjs-drilldown` styles, scaling 0.7–1 like the badges) with
  Lucide `ArrowUpRight`: one click, Ctrl/Cmd+click opens to the side, the shape's own
  click keeps filtering. The core builds the label and target from
  `getCalledProcesses` and the called instances (`calledFromElementId`):
  - definition view: "Open called process Shipment" opens its definition panel at the
    version the binding starts;
  - instance view: one called instance opens it, several open a quick pick ("Choose one
    of 3 called instances", incidents first), none yet opens the called process (the
    button says that the process is not called yet and names it);
  - a process that is not deployed keeps an outlined button ("shipment isn't deployed
    on shop-dev, or you may not have permission to see it"); a click shows the same text
    as an info strip;
  - a called process only an expression decides gets no button in the definition view;
    the instance view follows its called instances.
- A jump always opens another editor tab (or reveals it); back is VS Code's Go Back, and
  the one back button of a panel sits in its header, left of the title, never on the diagram.
- The header holds what concerns the whole process or instance: back, Open in Cockpit and,
  in the definition panel, Open model (the local file, centred on the filtered element).
  The instance panel opens the model from its incident card only. Every action appears
  once on screen, on the incident card it acts on. The shape holds what the
  element runs: the jump into a called process under a call activity, the jump into the
  code at the bottom left of a task. The diagram already is the model, so no shape gets a
  model button. When the instance header runs out of room, its button labels give way to
  their icon and tooltip.
- Every header keeps one order: title, what identifies the subject (product; version;
  id, definition, caller, time), the actions inside VS Code (Refresh, Open model, Copy
  handover), Open in Cockpit last; access and freshness on the right.
- Instance start and end and the History tab's times show seconds and milliseconds
  (`09:05:07.042`, the day before it when it is not today): runs a few milliseconds apart
  stay apart. Lists and waiting times stay at minutes.
- Times, durations, counts and short ids go through the MCP widgets' formatters: `TimeLabels`,
  `CountLabels` and `Labels` delegate to Pulse's formatters (`@miragon/pulse-ui/format`) in
  English with a 24-hour clock. Durations, counts and ids read as in the MCP widgets; a time
  reads in English with a 24-hour clock (`09:05`), where the MCP widgets follow the host's
  locale (a 12-hour clock on an en-US host). A duration takes its two largest units (`742ms`,
  `3m 7s`, `2h 5m`, `1d 3h`), a count is grouped (`1,234`, in a sentence too) and above 999
  shortens where the exact value sits in the tooltip (`1.2k`, `1.5M`), a lower bound reads
  `≥ 2,000` exact and `10k+` compact, and a short id keeps up to 12 characters whole, a longer
  number by its tail (`…13685249`, big-integer keys share their head), a UUID by its head
  (`8f3c2a1e…`) and any other id whole. A missing value is one em dash (`—`) in every cell.
- A called instance's header links to its caller ("from 63e79cda…", `CornerLeftUp`). It
  names the caller by its short id: the called instance's data has no business key of
  the caller, and reading it would cost a second detail read per load.
- Reading the called processes costs one more engine call per load, and only when the
  diagram has a call activity.

### Links into the engine's own web UI

- Where Pulse stops, the engine's web UI (Cockpit) goes on (history, modifications). A ghost
  button with Lucide `ExternalLink` (it leaves VS Code; `ArrowUpRight` stays for jumps
  inside the editor) follows "Copy handover" in the instance header and the version
  picker or Open model in the definition header: "Open in Cockpit" (the adapter names the web UI), icon only
  below 900 px, tooltip "Open ORD-10129 in Cockpit on shop-dev".
  The tooltip names the target, not the product, which the badge does not know.
- The engine overview's button follows Refresh and opens the web UI's start page:
  Cockpit's dashboard or the CIB seven webclient's start page
  ("Open Cockpit on shop-dev").
- It opens the shown instance (Cockpit on its incidents tab when it has one) or the
  shown version, not single incidents: Cockpit's instance page lists them.
- `cockpitUrl` per profile in `.pulse.json` (an http or https URL
  without credentials, query or fragment, else the target is refused with a problem; a trailing
  `#/` of the web app's start route is dropped, as the profile format does); without it there is
  no button at all, never a disabled one, and no guess from the REST endpoint: a link
  that 404s costs more trust than a missing one. The adapter knows the routes
  ([c7-adapter.md](c7-adapter.md)); the webview posts
  `openWebUi` without a URL and the extension calls `openExternal`.

### Scope

Built: connections, engines tree, engine overview, definition and instance panels, go to
instance, stack-trace documents with source links, copy ids, drift for the
open `.bpmn`, guarded retry and variable changes, bulk cancel with progress and Stop
([writes.md](writes.md)), migration of selected instances with a checked plan
([migrations.md](migrations.md)), instance counts
per scope (running, with incident, ended, all). Removed: the Health tree of incidents
grouped by masked message; the Engines tree, the engine overview and the incident cards
already lead to every open incident, and a second tree in the sidebar cost more attention
than it saved. Live updates of every view and their stamp, pause button and settings follow
[live-updates.md](live-updates.md). Deliberately not built: bulk retry, heatmap,
overdue jobs and topics without workers, variable history.

## Consequences

- The design guide's "no header bar" rule is broken on purpose: a tab title cannot hold
  version, access, freshness and the live updates button. Strips dock under it.
- The bpmn.io watermark stays visible (bpmn-js licence).
- Webview bundle: about 252.0 kB gzip on React 19, pulse-ui and the building blocks of
  `@miragon/pulse-blocks`, a ceiling of 257,000 B; its stylesheet about 29.5 kB, a ceiling of
  30,100 B (`apps/vscode/test/__golden__/bundle-budget.json`). The switch of D9 (2026-11-14, its
  `Ratchet-Exception:` trailer) set both at the measured size plus about 5 %; since the owner's
  decision of 2026-11-20 a ceiling that must grow goes to its measurement plus about 2 %, the
  script at most 500,000 B (D9's point 7: not wasteful), each growth behind a trailer that says
  what it buys, and both may only shrink otherwise (guardrails.md).
- The webview's stylesheet (`src/webview/styles/webview.css`) keeps two cascade rules. modeler-shell's
  `shell.css` sits in a layer of its own, `shell`, below `components` and `utilities`: unlayered,
  its `font: inherit` and `color: inherit` on the document's controls beat every kit class. The
  root's font size is pinned to 100 %, so pulse-ui's density roles in `rem` keep their 16 px base
  under the 13 px `html` of modeler-shell's stylesheets. The diagram's vendor CSS (diagram-js,
  bpmn-js, `cd-canvas.css`) and `diagram.css` stay unlayered.
- The engine overview reads one `listDefinitions` and one `describeEngine`: it knows
  running, with-incident and open root incident counts per process, not ended ones, which would
  cost a count per process.
