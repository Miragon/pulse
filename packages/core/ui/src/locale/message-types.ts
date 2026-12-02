/**
 * The shapes of the kit's message catalogs (see `ui-messages.ts`).
 * Types only, kept apart from the catalogs so `messages-en.ts` /
 * `messages-de.ts` can implement them without an import cycle.
 */

/** Strings shared by several components. */
export interface CommonMessages {
  /** Accessible name of the close button in dialogs and sheets. */
  close: string
  /** Retry action of error states. */
  retry: string
  /** Summary of a technical-details disclosure. */
  details: string
  /** Accessible name of a toast's close button. */
  dismiss: string
  /**
   * @deprecated No longer rendered: the toast region is a plain live region
   * with fixed attributes and takes no name. Kept so a catalog that sets it
   * still type-checks.
   */
  notifications: string
  /** Title of a widget's error state when its data could not be loaded. */
  loadFailed: string
  /** The line under {@link CommonMessages.loadFailed}: what you can do (a retry follows). */
  loadFailedHint: string
  /** What a `LoadingState` says while its content loads. */
  loading: string
  /**
   * A value no read gave, as a screen reader hears it where the screen shows "—": a chart's
   * duration or share (a count says {@link CountMessages.unknown}).
   */
  noValue: string
}

/**
 * A list's noun for its count line: a word, or the word in the number the formatted total asks
 * for ("1 incident", "2 incidents").
 */
export type CountNoun = string | ((total: string) => string)

/** Strings of `ListFooter`. */
export interface ListFooterMessages {
  /** The honest count line, e.g. "Showing 8 of 42 tasks". Numbers arrive pre-formatted. */
  showing: (params: { shown: string; total: string; noun: string }) => string
  /** The noun used when the caller passes none, in the number the total asks for. */
  defaultNoun: CountNoun
  loadMore: string
  loadingMore: string
  /** Status while a new first page is in flight over the rows on screen. */
  updating: string
  /**
   * Status at zero rows, for screen readers only (the caller's empty state is
   * what you see): a search that finds nothing is announced like any count.
   */
  noResults: string
  /** Title when a new first page failed and the previous rows stay on screen. */
  refreshFailed: string
  /** The line under {@link ListFooterMessages.refreshFailed}: what you see and can do. */
  refreshFailedHint: string
  /**
   * The line under {@link ListFooterMessages.refreshFailed} for a failure no retry changes: what
   * you see, never "try again"; the caller's reason follows it.
   */
  refreshFailedFinalHint: string
  /** Title when loading the next page failed. */
  loadMoreFailed: string
  /** The line under {@link ListFooterMessages.loadMoreFailed}: what you see and can do. */
  loadMoreFailedHint: string
  /** {@link ListFooterMessages.refreshFailedFinalHint}'s counterpart under the load-more failure. */
  loadMoreFailedFinalHint: string
}

/** Strings of `FilterBar`. */
export interface FilterBarMessages {
  /** Placeholder of the search input. */
  searchPlaceholder: string
  /** Accessible name of the search input (a placeholder is no label). */
  searchLabel: string
  /** Accessible name of the chip group. */
  chipsLabel: string
}

/** Strings of `SearchField`. */
export interface SearchFieldMessages {
  /** Accessible name of the search input (a placeholder is no label). */
  label: string
  /** Placeholder of the search input. */
  placeholder: string
  /** Accessible name of the button that empties the field. */
  clear: string
}

/** Strings of `DataTable`: its selection column and the sizing of its columns. */
export interface DataTableMessages {
  /** Accessible name of the selection column's box in the head (every row shown). */
  selectAll: string
  /** Accessible name of a column's sizing grip, e.g. "Resize column Process". */
  resizeColumn: (params: { column: string }) => string
  /** A column's width in words, the grip's value. The number arrives pre-formatted. */
  columnWidth: (params: { width: string }) => string
  /** Accessible name of a column's menu button, the single-pointer way to size it. */
  columnMenu: (params: { column: string }) => string
  /** Menu entry: the column takes its content's width. */
  fitColumn: string
  /** Menu entry: the column grows by a step. */
  widerColumn: string
  /** Menu entry: the column shrinks by a step. */
  narrowerColumn: string
  /** Menu entry: every column of the table takes its content's width again. */
  resetColumns: string
  /** What a row that opens tells a screen reader beside its name: Enter opens it. */
  rowOpens: string
  /** The same for a row that also copies its id on Ctrl or Cmd with C. */
  rowOpensCopies: string
}

/** Strings of `ViewBar`: its back button and its access chip. */
export interface ViewBarMessages {
  /** Accessible name of the back button. */
  back: string
  /** The access chip of a view that only reads from the engine. */
  readOnly: string
  /** The access chip of a view that may write to the engine. */
  writable: string
}

/** Strings of `CopyableId`. */
export interface CopyableIdMessages {
  /** The copy button's name, e.g. "Copy instance ID". */
  copy: (params: { label: string }) => string
  /** The copy button's name for a moment after a copy, e.g. "Copied instance ID". */
  copied: (params: { label: string }) => string
  /** What the live region says once the copy is done. */
  done: string
}

/** Strings of `ConditionChip`: its two buttons, each naming the chip. */
export interface ConditionChipMessages {
  /** The chip's label as a button that edits it, e.g. "Edit filter amount > 100". */
  edit: (params: { label: string }) => string
  /** The chip's remove button, e.g. "Remove filter amount > 100". */
  remove: (params: { label: string }) => string
}

/**
 * The words of `StateLabel`: one word per state of an instance or a step, in every Pulse UI
 * (`PRODUCT_GLOSSARY` holds the synonyms off).
 */
export interface StateLabelMessages {
  running: string
  suspended: string
  completed: string
  cancelled: string
  /** Ended, where the view does not know whether it completed or was cancelled. */
  ended: string
  incident: string
}

/**
 * The words of a count where the screen shows a sign: a screen reader hears "at least 2,000" for
 * `≥ 2,000` and "count unknown" for `—` (`TabCount`, `SegmentedControl`).
 */
export interface CountMessages {
  /** A lower bound a capped read vouches for, e.g. "at least 2,000". The number arrives formatted. */
  atLeast: (params: { count: string }) => string
  /** A count no read gave (the screen shows "—"). */
  unknown: string
}

/**
 * The words of the charts beyond their figures: a `BarChart`'s or a `LineChart`'s reference line
 * (a target, a limit), on the plot beside the line and in the row of the chart's table that names
 * it, a `HeatGrid`'s legend and a `HeatCalendar`'s table.
 */
export interface ChartMessages {
  /**
   * The page's label of the line and its value, e.g. "Target: 500". The value arrives formatted
   * in the chart's unit, the label as the page wrote it (cut short on a narrow plot).
   */
  reference: (params: { label: string; value: string }) => string
  /** A `HeatGrid`'s hatched cells in its legend, "Unknown": values no read gave. */
  unknown: string
  /** The head of a `HeatCalendar` table's first column, "Day": a row per day of its range. */
  day: string
}

/**
 * The words of the BPMN diagram (`@miragon/pulse-ui/bpmn`): its zoom bar, its failure, what each
 * count on an element says and the legend of the counts. A count reaches an entry formatted, and
 * the entry puts the noun in the number it asks for.
 */
export interface BpmnMessages {
  zoomIn: string
  zoomOut: string
  /** The zoom bar's button that fits the whole diagram into the canvas. */
  fit: string
  /** What the canvas says when bpmn-js could not draw the XML (its own text under "Details"). */
  drawFailed: string
  /** The line under {@link BpmnMessages.drawFailed}: what you can do. */
  drawFailedHint: string
  /** An element's running instances, e.g. "Approve: 3 instances running". */
  countRunning: (params: { element: string; count: string }) => string
  /** An element's open root incidents, e.g. "Approve: 2 incidents". */
  countIncidents: (params: { element: string; count: string }) => string
  /** The incidents in the instances an element called, never part of its incident count. */
  countIncidentsInCalledInstances: (params: { element: string; count: string }) => string
  /**
   * An element's incidents together, its own with those inside it and in the instances it called,
   * where the engine did not tell them apart: "Ship order: 12,000 incidents together, here, inside
   * it and in called instances", never its own root incidents.
   */
  countIncidentsUndivided: (params: { element: string; count: string }) => string
  /** The legend's button. */
  legendLabel: string
  /** The legend's line of each badge: what it says on an element. */
  legendRunning: string
  legendIncidents: string
  legendIncidentsInCalledInstances: string
}

/** One locale's complete kit catalog. */
export interface UiMessages {
  common: CommonMessages
  listFooter: ListFooterMessages
  filterBar: FilterBarMessages
  searchField: SearchFieldMessages
  dataTable: DataTableMessages
  viewBar: ViewBarMessages
  copyableId: CopyableIdMessages
  conditionChip: ConditionChipMessages
  stateLabel: StateLabelMessages
  count: CountMessages
  chart: ChartMessages
  freshness: FreshnessMessages
  sectionState: SectionStateMessages
  pageError: PageErrorMessages
  bpmn: BpmnMessages
}

/** The words of `FreshnessStamp`: when the numbers of a view or a page were read. */
export interface FreshnessMessages {
  /** The stamp in a bar's freshness slot, e.g. "As of 14:32". The time arrives formatted. */
  asOf: (params: { time: string }) => string
}

/**
 * The words `SectionState` adds to a section's failure: that the section still shows its last
 * good read, the quiet line of a section whose failure a section before it already says
 * (`SectionStateGroup`), and the failure of content that threw on its data.
 */
export interface SectionStateMessages {
  /** After a failure's hint, where the section keeps the data of its last good read. */
  kept: string
  /** A section without data that failed for the reason a section before it says. */
  sameFailure: string
  /** The same for a section that keeps the data of its last good read. */
  sameFailureKept: string
  /** A section whose content threw on its data, where its read gives no words for that. */
  renderFailed: string
  /**
   * What you can do about it: the same data fails the same way, so no retry helps. It names no
   * Details, which show only where the content threw a text.
   */
  renderFailedHint: string
  /** A section whose content threw for the reason a section before it says. */
  sameRenderFailure: string
}

/**
 * What the page error words name: `connector` is what the page calls its way to Pulse (the name
 * of the viewer's connector, "Pulse" by default), `place` where the viewer manages it, a phrase
 * the hint puts after that name as it is ("at claude.ai/customize/connectors"); without
 * a place the hint leaves it out.
 */
export interface PageErrorParams {
  connector: string
  place?: string
}

/**
 * The page error vocabulary (`describePageError`): per code of `PageErrorCode` what happened and
 * what you can do, in words that hold for any transport a page reaches Pulse through; the
 * transport's names and places come in as {@link PageErrorParams}.
 */
export interface PageErrorMessages {
  /** `needs_reauth`: the sign-in of the page's connection ran out. */
  needsReauth: (params: PageErrorParams) => string
  needsReauthHint: (params: PageErrorParams) => string
  /** `not_connected`: the viewer has no connection of that name. */
  notConnected: (params: PageErrorParams) => string
  notConnectedHint: (params: PageErrorParams) => string
  /** `selection_required`: the viewer has to choose the connection the page uses for that name. */
  selectionRequired: (params: PageErrorParams) => string
  selectionRequiredHint: (params: PageErrorParams) => string
  /** `not_declared`: the page declares no connection; only whoever published it can change that. */
  notDeclared: (params: PageErrorParams) => string
  notDeclaredHint: (params: PageErrorParams) => string
  /** `not_allowed`: the page may not call the tool it needs; no retry changes that. */
  notAllowed: (params: PageErrorParams) => string
  notAllowedHint: (params: PageErrorParams) => string
  /** `approval_required`: the viewer has not approved the page's access yet. */
  approvalRequired: (params: PageErrorParams) => string
  approvalRequiredHint: (params: PageErrorParams) => string
  /** `unavailable`: the connection or the server does not answer. */
  unavailable: (params: PageErrorParams) => string
  unavailableHint: (params: PageErrorParams) => string
  /** `tool_error`: the server answered with an error, the engine's or the tool's own. */
  toolError: (params: PageErrorParams) => string
  toolErrorHint: (params: PageErrorParams) => string
}
