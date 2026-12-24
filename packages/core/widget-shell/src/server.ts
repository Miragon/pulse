/**
 * The `/server` import path: the module port, tool authoring and the boot. The boot's own parts
 * (edge guard, body limit, metrics, health, request context) stay inside `createComposedServer`,
 * so no root can wire a second boot that skips one of them.
 */

// The module port: what a module hands the boot, and the server its plugin registers on (the
// official SDK's `registerTool`/`registerPrompt`/`registerResource`), the app the boot serves,
// the SDK's types a tool's config and handler name (`ServerContext` is also what `/testing`'s
// `testServerContext` hands out), so a module needs no SDK dependency of its own to name them.
export type { ComposableModule, ModuleBoot, ModuleEntry, ModulePlugin } from "./composition.js"
export type { ModuleServer } from "./module-server.js"
export type { McpHttpApp, ServerContext, ToolAnnotations } from "./mcp-server.js"
export {
  createToolsetVocabulary,
  type EffectiveSelection,
  type ToolsetSource,
  type ToolsetVocabulary,
} from "./toolsets.js"

// Tool authoring: the registrar and its write audit, whether a failed write may have applied, the
// view and feed bindings and results, the server i18n, the BPMN-name readers, the per-caller
// request info, the tool call under way and the reference of a write under way.
export { withToolErrors } from "./tool-errors.js"
export {
  createToolRegistrar,
  type ToolArgs,
  type ToolConfig,
  type ToolRegistrar,
  type ToolRegistrarOptions,
  type ToolShape,
} from "./tool-registrar.js"
export { mayHaveApplied, type AuditTarget, type WriteAudit } from "./write-audit.js"
// Plan-then-confirm: which registrar writes plan first, what a plan names, the one argument that
// carries its token back, the signer the boot hands each module and how long a token holds.
export { needsPlan, type PlannedRequest, type PlanTarget, type WritePlan } from "./write-plan.js"
export { PLAN_TOKEN } from "./protocol/write-plan.js"
export {
  createPlanSigner,
  PLAN_LIFETIME_MINUTES,
  PlanTokenError,
  type PlanRefusal,
  type PlanSigner,
} from "./plan-token.js"
export {
  appOnly,
  forViews,
  showToolBinding,
  strictToolInput,
  type OwnViewBinding,
} from "./widget-tool-bindings.js"
export type { AppResourceCsp, WidgetCspMeta } from "./view-csp.js"
export { buildDataFeedResult, buildViewResult, type ViewResult } from "./view-results.js"
// The two protocol helpers both halves use are also on `/widgets`, with their types: server
// summaries and widget strings call createTranslator at runtime, and the server's tool tests
// decode results the way the view runtime does. Both come from src/protocol/, the one tree the
// server half and the view half (src/ui) share; neither half imports the other
// (.dependency-cruiser.cjs: widget-shell-server-headless, widget-shell-views-browser-only).
export { decodeToolResult, type ToolResult } from "./protocol/tool-result.js"
export {
  createTranslator,
  type Catalogs,
  type Message,
  type MessageCatalog,
  type Translator,
} from "./protocol/translator.js"
export {
  bpmnProcessNameOf,
  parseBpmnNames,
  readBpmnNames,
  type BpmnModelNames,
  type BpmnNames,
} from "./protocol/bpmn-names.js"
export {
  callerCacheKey,
  currentMcpCall,
  currentOperationReference,
  getMcpRequestInfo,
  runWithMcpRequestInfo,
  type McpRequestInfo,
} from "./request-context.js"

// The boot: one composed server, the entry that runs it, the variables it reads, the view
// resources it primes and the view bundle's dedupe list.
export {
  composedEnvVars,
  createComposedServer,
  type ComposedServer,
  type ComposedServerInfo,
  type ComposedServerOptions,
  type ListenOptions,
  type RunningServer,
} from "./composed-server.js"
export { runComposedServer, type RunComposedServerOptions } from "./run-composed-server.js"
export { VIEW_RESOURCE_URI_PREFIX, viewResourceUri } from "./widget-tool-bindings.js"
export { viewPrelude } from "./protocol/view-name.js"
export { VIEW_BUNDLE_DEDUPE } from "./view-bundle.js"
export { viewBundleWatchPlugin } from "./view-bundle-watch.js"

// The served fonts (owner order: unchanged), and the route host installFontAssets takes.
export type { HttpRouteHost } from "./health.js"
export {
  fontAssetsCsp,
  installFontAssets,
  type FontAsset,
  type FontAssetsOptions,
} from "./font-assets.js"
export { SERVED_FONT_FILES, SERVED_FONT_PATH, servedFontBaseUrl } from "./protocol/served-fonts.js"
