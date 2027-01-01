// Only what touches the host; the design kit is `@miragon/pulse-ui` (`pulse-ui-overlap.test.ts`).
// What a widget, a view map, a bundle root or a widget test uses, with the types its signatures
// name; the view root's providers, the inline-fit machinery and the BPMN viewer's internals stay
// behind `mountViews` and the components.
export { WidgetShell, useHostDisplayMode } from "./widget-shell.js"
export { StartPageLink, ViewDataState } from "./view-data-state.js"
export {
  describeError,
  isPermanentError,
  isSessionEnded,
  type DescribeErrorOptions,
  type DescribedError,
} from "./describe-error.js"
// The words of what to do on a page outside Pulse (`mountApp`'s `pageHints`), its default on a
// page without a start page; Pulse's own, which lead to its start page, stay inside.
export { NEUTRAL_PAGE_HINTS, type PageHints } from "./page-hints.js"
export { ListTable, type ListTableColumn, type ListTableGroup } from "./list-table.js"
export {
  GroupedListTable,
  type GroupedListTableColumn,
  type GroupedListTableProps,
} from "./grouped-list-table.js"
export { ListRow } from "./list-row.js"
export { IdText, IdCell } from "./id-text.js"
export { TextBlock, type TextBlockProps } from "./text-block.js"
export { ConfirmDialog, type ConfirmDialogProps, type ConfirmTarget } from "./confirm-dialog.js"
export { useActionFeedback, type ActionFeedback } from "./action-feedback.js"
export { QueryFallback, TableSkeleton } from "./query-fallback.js"
// The bar's freshness stamp is the kit's (`FreshnessStamp` in @miragon/pulse-ui).
export { ViewMeta, formatLookback, type ViewMetaEngines, type ViewMetaParts } from "./view-meta.js"
// The view runtime: the bundle root, the host seam, the data layer and the test host.
export {
  mountView,
  mountViews,
  type MountViewOptions,
  type MountViewsOptions,
} from "./view-root.js"
// The page roots: a page's own app outside a chat, a view in it, and one view on a page, under the
// browser adapter instead of ext-apps.
export { mountApp, type MountAppOptions } from "./app-root.js"
export { PageView, type FailedStart, type PageViewProps } from "./page-view.js"
export {
  mountPage,
  type FramePageOptions,
  type MountPageOptions,
  type PageFrame,
} from "./page-root.js"
export type { BrowserHostOptions, ToolCaller } from "./browser-view-host.js"
// A page's reads outside a chat (an artifact): its sections, its gate, its Refresh and freshness,
// the words of its failures; and the recording a page replays in its dev build and tests.
export {
  AnswerShapeError,
  createPageReader,
  describePageFailure,
  PageCallError,
  PageGate,
  usePageReads,
  useSectionRead,
  type DescribePageFailureOptions,
  type PageCallOptions,
  type PageCallSite,
  type PageGateProps,
  type PageReader,
  type PageReaderOptions,
  type PageReads,
  type SectionRead,
  type StandardSchemaIssue,
  type StandardSchemaPathSegment,
  type StandardSchemaV1,
} from "./page-reads/index.js"
export {
  playRecording,
  type ConnectorCalls,
  type PlayedCall,
  type PlayedRecording,
  type PlayRecordingOptions,
  type RecordedToolCall,
  type ToolRecording,
} from "./recording.js"
export {
  pageToolRefusals,
  recordedToolList,
  recordToolCalls,
  type LackingPath,
  type ListedSchema,
  type ListedTool,
  type RecordedToolList,
  type RecordToolCallsOptions,
  type ToolCallRecorder,
} from "./record-tool-calls.js"
export {
  recordedRead,
  type AnswerPath,
  type RecordedRead,
  type RecordedReadOf,
} from "./recorded-answer.js"
export { ViewStack, type ViewComponent, type ViewMap, type ViewProps } from "./views.js"
export { ViewErrorBoundary } from "./view-error-boundary.js"
export {
  HostModelContext,
  useErrorWords,
  useHostChrome,
  useHostFollowUp,
  useHostLocation,
  useHostWrites,
  useStartPage,
  useViewHost,
  type FollowUp,
  type HostChrome,
  type ViewHost,
  type ViewLocation,
  type ToolCallOptions,
  type ViewPlace,
} from "./view-host.js"
export {
  createViewQueryClient,
  useQueryClient,
  useToolMutation,
  useToolQueries,
  useToolQuery,
  useViewData,
  type QueryClient,
  type ToolMutationOptions,
  type ToolQueryOptions,
  type ToolRead,
  type ViewDataOptions,
  type ViewDataResult,
} from "./tool-query.js"
// Also on `/server`, with their types (both from src/protocol/, the tree the halves share): the
// view runtime decodes `ViewHost.callTool`'s raw result as the server's tool tests do, and widget
// strings and server summaries both translate.
export { decodeToolResult, type ToolResult } from "../protocol/tool-result.js"
// A view's write a person confirmed sends its plan's token back (the engine module's
// `useEngineAction`), and sent nothing where the person's client asked them and they said no or
// it handed the ask back; the argument's name is also on `/server`.
export {
  isDeclinedPlan,
  isUnansweredPlan,
  PLAN_TOKEN,
  planTokenOf,
} from "../protocol/write-plan.js"
// How every write hook sends its call (the engine module's `useEngineAction` too): one that fails
// without an answer may have run, and says so.
export { writeCall } from "./write-call.js"
// Such an answer as the failure the write hooks report, which `describeError` words by its code.
export { askNotRun } from "./plan-not-run.js"
// A widget's registrar write that may plan first: its plan waits in the widget's dialog for the
// person's yes, then goes back with its token, never read as done (`useToolMutation` fails on it).
export {
  useConfirmedWrite,
  type ConfirmedWrite,
  type ConfirmedWriteOptions,
  type PlannedWrite,
} from "./confirmed-write.js"
export type { PlanFacts, PlannedRequest } from "../protocol/write-plan.js"
export {
  createTranslator,
  type Catalogs,
  type Message,
  type MessageCatalog,
  type Translator,
} from "../protocol/translator.js"
export {
  createTestQueryClient,
  TestViewHost,
  type HostAction,
  type TestViewHostProps,
} from "./test-view-host.js"
// What a host reports, which a widget test hands `TestViewHost` as `host`.
export type { ShellHost } from "./shell-host.js"
// The served fonts (owner order: unchanged).
export { declareServedFonts, SERVED_FONTS_STYLE_ID } from "./declare-served-fonts.js"
export { SERVED_FONT_FILES, SERVED_FONT_PATH, servedFontBaseUrl } from "../protocol/served-fonts.js"
export { useDetailView } from "./use-detail-view.js"
export { viewRefreshState, type ViewRefreshState } from "./view-refresh-state.js"
// Public for a customer's own hand-off that HAND_OFF_ACTIONS does not list; Pulse's own
// connectors are banned from it by ESLint and use HandOffButton.
export {
  AskAiButton,
  type AskAiButtonProps,
  type AskAiSize,
  type AskAiVariant,
} from "./ask-ai-button.js"
export { HAND_OFF_ACTIONS, HandOffButton, type HandOffAction } from "./hand-off-button.js"
export {
  askAiPrompt,
  modelContextText,
  type AskAiPrompt,
  type AskAiPromptSpec,
  type HandOffParts,
  type ModelContextSpec,
} from "./ask-ai-prompt.js"
export { OpenInCockpitLink } from "./open-in-cockpit-link.js"
export { usePagedViewData, type PagedViewData } from "./use-paged-view-data.js"
export { useCursorViewData, type CursorViewDataOptions } from "./use-cursor-view-data.js"
export { usePagedListView, type PagedListView } from "./use-paged-list-view.js"
export { PagedRows } from "./paged-rows.js"
export { RowsBudgeted, useDiagramMaxHeight } from "./inline-budget.js"
export type { InlineRows } from "./inline-fit.js"
export { FIT_CONTINUES_ROW } from "./inline-fit-registry.js"
// The BPMN diagram, its viewer, its canvas's tokens and the name reader a view draws with are
// pulse-ui's (`@miragon/pulse-ui/bpmn`); a view hands its diagram the host's inline budget
// (`useDiagramMaxHeight`).
// The web app's wire contract (src/protocol/), which a page's client and the server's routes read,
// and that client: the session and the caller a page hands `mountApp` or `mountPage`.
export {
  isSignedOutReason,
  isWebProvider,
  SIGNED_OUT_REASONS,
  WEB_CODES,
  WEB_CSRF_HEADER,
  WEB_PATHS,
  WEB_PROVIDERS,
  WEB_QUERY,
  type SignedOutReason,
  type WebCall,
  type WebCallAnswer,
  type WebCode,
  type WebProvider,
  type WebRefusal,
  type WebSessionInfo,
  type WebSignOut,
} from "../protocol/web.js"
export {
  readWebSession,
  WebApiError,
  webToolCaller,
  type WebClientOptions,
  type WebToolCallerOptions,
} from "./web-caller.js"
