// @ts-check
/**
 * The kit surface (K1 of #768): what of @miragon/pulse-ui and @miragon/pulse-widget-shell a
 * customer's own page builds on, named once as data. Each package's test/kit-surface.test.ts writes
 * its part as a golden (every name with its declared type, scripts/kit-surface-reader.mjs), and
 * lint:ratchets (scripts/check-ratchets.mjs) lets a name leave a golden only after a release whose
 * golden marks it `@deprecated` (`surfaceDepartures` below).
 *
 * In: pulse-ui's `.` and `./format` (the components, the charts and the formatters), the page half
 * of widget-shell's `/widgets` (PAGE_HALF), its `/claude-artifact` and `/testing`, and two names
 * of `/server` (KIT_SURFACE says which). Out: every other entry of the two packages, each with its
 * reason (KIT_OUTSIDE), and `@miragon/pulse-blocks` and `@miragon/pulse-screens` (K2: engine data
 * only). scripts/kit-surface-template.test.mjs holds both lists to every entry the packages export
 * and to every name the Claude artifact template, a customer's first page, imports from them.
 */

/** An entry whose every name is in the kit. */
export const EVERY_NAME = "every name"

/**
 * The page half of `/widgets`: a page's own app outside a chat (`mountApp`), its section reads,
 * its gate and the words of its failures, the recordings it replays and records, the query client
 * a page's test hands to its mount (`MountAppOptions.client`), the hints of a page outside Pulse,
 * what a view of a customer's own server mounts and reads with (`mountView`, `useViewData`,
 * `ViewDataState`; docs/kit/views.md, slice 18 of #768), a page's table of rows in groups with
 * the columns a narrow region drops (`GroupedListTable`, slice S3 of #671: it serves a page's
 * screen, not a chat's card, which keeps `ListTable` with its inline fit and paging), and every
 * name of the entry their types name (the golden test fails on one the list misses).
 */
const PAGE_HALF = [
  "AnswerPath",
  "AnswerShapeError",
  "BrowserHostOptions",
  "ConnectorCalls",
  "createPageReader",
  "createTestQueryClient",
  "describePageFailure",
  "DescribePageFailureOptions",
  "FollowUp",
  "GroupedListTable",
  "GroupedListTableColumn",
  "GroupedListTableProps",
  "LackingPath",
  "ListedSchema",
  "ListedTool",
  "mountApp",
  "MountAppOptions",
  "mountView",
  "MountViewOptions",
  "NEUTRAL_PAGE_HINTS",
  "PageCallError",
  "PageCallOptions",
  "PageCallSite",
  "PageGate",
  "PageGateProps",
  "PageHints",
  "PageReader",
  "PageReaderOptions",
  "PageReads",
  "pageToolRefusals",
  "PlayedCall",
  "PlayedRecording",
  "playRecording",
  "PlayRecordingOptions",
  "RecordedRead",
  "recordedRead",
  "RecordedReadOf",
  "RecordedToolCall",
  "RecordedToolList",
  "recordedToolList",
  "recordToolCalls",
  "RecordToolCallsOptions",
  "SectionRead",
  "StandardSchemaIssue",
  "StandardSchemaPathSegment",
  "StandardSchemaV1",
  "ToolCallOptions",
  "ToolCaller",
  "ToolCallRecorder",
  "ToolQueryOptions",
  "ToolRecording",
  "ToolResult",
  "usePageReads",
  "useSectionRead",
  "useViewData",
  "ViewComponent",
  "ViewDataOptions",
  "ViewDataResult",
  "ViewDataState",
  "ViewProps",
]

/**
 * The kit surface by package, by entry (an exports subpath): EVERY_NAME, or the names of it in the
 * kit (KIT_OUTSIDE says why the rest stays out). Of `/server` the kit holds what a page's build
 * spreads (`VIEW_BUNDLE_DEDUPE`) and the server type `/testing`'s module server hands out
 * (`ModuleServer`).
 * @type {Readonly<Record<string, Readonly<Record<string, string | readonly string[]>>>>}
 */
export const KIT_SURFACE = {
  "@miragon/pulse-ui": { ".": EVERY_NAME, "./format": EVERY_NAME },
  "@miragon/pulse-widget-shell": {
    "./widgets": PAGE_HALF,
    "./claude-artifact": EVERY_NAME,
    "./testing": EVERY_NAME,
    "./server": ["ModuleServer", "VIEW_BUNDLE_DEDUPE"],
  },
}

/**
 * The entries of the kit packages the kit surface leaves out, by package, by entry, each with its
 * reason; an entry KIT_SURFACE lists in part says here why the rest of it stays out. An entry of
 * neither list fails scripts/kit-surface-template.test.mjs, so a new entry is decided, never
 * silently out. Leaving out is the reversible choice: an entry joins the kit freely, while one
 * that leaves it later fails lint:ratchets for every name it held.
 * @type {Readonly<Record<string, Readonly<Record<string, string>>>>}
 */
export const KIT_OUTSIDE = {
  "@miragon/pulse-ui": {
    "./tones":
      "The engine's tones (SITUATION_TONES, VERDICT_TONES), which the design notes of #768 keep Pulse's; the root entry exports the tone names too, so the kit holds them there.",
    "./glossary":
      "Pulse's product words, which the design notes of #768 keep Pulse's (K9: the glossary binds a customer's page for the engine variants only).",
    "./bpmn":
      "Open for the owner (K1 of #768): the design notes name it neither in the kit's shape nor among what stays Pulse's. It takes the screens' decorations (engine data, as K2's blocks and screens), and its README offers useBpmnViewer for a drawing of your own. Out until the owner decides, since an entry joins the kit freely.",
    "./testing":
      "Pulse's brand gates, whose rules the owner moves; which of them a copy's own tests run is K9's slice of #768.",
  },
  "@miragon/pulse-widget-shell": {
    "./widgets":
      "The rest of the chat half: Pulse's bundle root (mountViews, which reads the boot's prelude), the view host, the other query hooks, the host-bound UI and the hand-offs, which move with the chat's work. The kit holds what a view of a customer's own server mounts and reads with (docs/kit/views.md, slice 18 of #768); a further name joins the kit freely, and one that leaves it costs a release that marked it deprecated.",
    "./server": "The rest boots the composed server, the starter's job and not a page's.",
    "./testing/oidc":
      "A fake OpenID Connect provider for the tests of a server's sign-in, the starter's and not a page's.",
  },
}

const PART =
  "A part of the exported type that names it, written as a literal or a function where that type is used, so a customer names it, where at all, as an indexed access of that type; no function of a customer's own computes it apart (as a page computes a `TrendDirection` from two counts)."
const WHOLE =
  "The props or options a component or hook takes as one object, written at its call; a customer names them, where at all, as `ComponentProps<typeof …>` or `Parameters<typeof …>[0]`."
const BASE =
  "The props the exported props types that extend it share; a page names its own component's type (`BarChartProps`, `LineChartProps`, `ViewBarSlotsProps`)."
const BPMN_JS =
  "bpmn-js's own objects as `./bpmn`'s viewer reads them, which a drawing of a page's own gets from the exported type that names them and never builds; `./bpmn` waits for the owner (KIT_OUTSIDE)."
const BOOT_APP =
  "A part of the boot's HTTP app (`McpHttpApp`), which `createComposedServer` builds and wires; a root serves that app and never builds a part of it."
const READ_SHAPES =
  "A type-level helper of `recordedRead` and `AnswerPath`: a page writes an answer's paths as strings, which the compiler checks through it."

/**
 * The types of its own a kit package's declarations name that no entry of the package exports, by
 * package, each with why a customer needs not name it. Beyond the kit: every entry counts, the
 * starter's and a module's (`./server`, the chat half of `./widgets`) as much as a page's. Each
 * package's test/kit-surface.test.ts reads them (scripts/kit-surface-reader.mjs, `unexported`) and
 * fails on such a type this list misses, and on a listed one an entry exports now or no signature
 * names any more, so the next type a signature names is exported from the entry whose signature
 * names it, or decided here, never silently out. The starter's exports audit of 2026-12-10 found
 * six a customer's code had to name (`WidgetCspMeta`, `EffectiveSelection`, `ToolsetSource`,
 * `ToolArgs`, `ShellHost`, `TrendDirection`), its review a seventh (`ToolShape`, the registrar's
 * input shape, which a generic over `ToolConfig` names), each exported since. The engine module,
 * the starter's third library and no kit package, is held alike over its entries by
 * scripts/unexported-types.test.mjs (owner decision 2026-12-10), which found `HealthFailure`
 * (exported from `./widgets` since, deprecated for pulse-ui's `ReadFailure` on 2026-12-12) and
 * `CockpitAppData`. Listing is the reversible choice: a name exported from an entry the kit holds
 * whole leaves only after a release whose golden marked it deprecated.
 * @type {Readonly<Record<string, Readonly<Record<string, string>>>>}
 */
export const UNEXPORTED_TYPES = {
  "@miragon/pulse-engine-connector": {
    CockpitAppData:
      "The cockpit's start data, which `cockpitAfterFailedStart` answers and a page hands on as it is through `PageView`'s `failedStart` (widget-shell's `FailedStart`, which answers any object), never building or reading it; exported, it would bring the cockpit's view models, which change with its routes, into `./widgets`.",
  },
  "@miragon/pulse-ui": {
    BpmnBusinessObject: BPMN_JS,
    BpmnElementRegistry: BPMN_JS,
    BpmnEventBus: BPMN_JS,
    BpmnWaypoint: BPMN_JS,
    BpmnZoomControlsLabels: PART,
    CartesianChartProps: BASE,
    ColumnSizer:
      "What `useColumnSizing`'s parts hand a sized head, which a page passes on as it gets it and never builds.",
    FitRect: BPMN_JS,
    ProductRule:
      "A rule of Pulse's product glossary (`PRODUCT_GLOSSARY`), which a page's gate runs as it is; a rule of a page's own is a `GlossaryRule`.",
    ProgressName: PART,
    ViewBarSlotParts: BASE,
  },
  "@miragon/pulse-widget-shell": {
    AnswerSite:
      "Where an answer `AnswerShapeError` refuses came from, which only a page's reader builds.",
    BoundaryState: "`ViewErrorBoundary`'s React state, which only React reads.",
    BundleOutput:
      "Rollup's output as `viewBundleWatchPlugin` reads it, which Vite hands the plugin; a config spreads the plugin as it is.",
    ColumnBreakpoint: PART,
    Covering: READ_SHAPES,
    EffectiveTheme: PART,
    ErrorKind: PART,
    FeedResult:
      "The result a feed's handler returns as it is: a type alias, which a module's declarations print whole.",
    HandOffValue: PART,
    HostStyleVariables: PART,
    HttpHandler: BOOT_APP,
    HttpMiddleware: BOOT_APP,
    Locale: PART,
    McpHttpAppConfig: BOOT_APP,
    OAuthProvider:
      "A test's stand-in for the provider `MCP_OAUTH_*` names (`ComposedServerOptions.oauth`), which production omits; a server's sign-in tests can run `startFakeOidc` (`./testing/oidc`) behind those variables.",
    PagedViewOptions: WHOLE,
    PathsAt: READ_SHAPES,
    PlanBinding:
      "What a plan's token binds, which the registrar hands its signer; a module hands the registrar a signer (`ToolRegistrarOptions.plans`) and signs no plan itself.",
    PlanNotRunError:
      "The failure `askNotRun` answers for a write whose plan ran nothing, which a view throws as it gets it and `describeError` words by its code; a view never builds one.",
    PlannedTool:
      "The part of a `ToolConfig` that `needsPlan` reads, which a `ToolConfig` fits as it is.",
    RecordedTool: BOOT_APP,
    RefusalHook: BOOT_APP,
    RefusedRequest: BOOT_APP,
    RequestMiddleware: BOOT_APP,
    ResolvedBoot:
      "What the boot resolved (`ComposedServer.boot`), which a server's tests read as it is and never build.",
    SelectNext: PART,
    StandardSchemaProps:
      "The `~standard` member of `StandardSchemaV1`, which a schema library implements; a page hands its schema over as it is.",
    ToolCallMiddleware: BOOT_APP,
    ToolCallSite: PART,
    UnexpectedAnswerError:
      "The base class of `AnswerShapeError`, which a page tells apart by `AnswerShapeError` or words with `describePageFailure`.",
    UntrustedText: PART,
    ViewBundle: BOOT_APP,
    WidgetShellProps: WHOLE,
  },
}

/**
 * The names of `names` an entry neither holds nor names out: none of an entry the kit holds whole
 * or KIT_OUTSIDE names out whole, the unlisted ones of an entry the kit lists in part.
 * @param {readonly string[] | "*"} names
 * @param {string | readonly string[] | undefined} listed
 * @param {string | undefined} reason
 */
function unheldOf(names, listed, reason) {
  if (listed === EVERY_NAME || (listed === undefined && reason !== undefined)) return []
  if (names === "*") return ["*"]
  return names.filter((name) => listed === undefined || !listed.includes(name))
}

/**
 * Each name `imports` takes from a kit package that neither the kit surface holds nor KIT_OUTSIDE
 * names its entry out, as `<file>: <names> from <specifier>: …` with what to do. An import of an
 * entry KIT_SURFACE lists in part must name listed names: the rest of it is not a page's. An
 * import without names (a stylesheet's) holds no name.
 * @param {readonly { file: string, specifier: string, names: readonly string[] | "*" }[]} imports
 * @param {typeof KIT_SURFACE} [surface]
 * @param {typeof KIT_OUTSIDE} [outside]
 * @returns {string[]}
 */
export function importFindings(imports, surface = KIT_SURFACE, outside = KIT_OUTSIDE) {
  return imports.flatMap(({ file, specifier, names }) => {
    const pkg = Object.keys(surface).find(
      (name) => specifier === name || specifier.startsWith(`${name}/`),
    )
    if (pkg === undefined) return []
    const entry = specifier === pkg ? "." : `.${specifier.slice(pkg.length)}`
    const listed = surface[pkg]?.[entry]
    const reason = outside[pkg]?.[entry]
    const unheld = unheldOf(names, listed, reason)
    if (unheld.length === 0) return []
    const at = `${file}: ${unheld.join(", ")} from ${specifier}`
    return [
      listed === undefined
        ? `${at}: the entry is in neither KIT_SURFACE nor KIT_OUTSIDE; decide which`
        : `${at}: the kit lists this entry in part; list a page's name in KIT_SURFACE, or keep the page off the rest (${reason ?? "no reason given"})`,
    ]
  })
}

/** Where a package keeps its golden, relative to the package. */
export const KIT_SURFACE_GOLDEN = "test/__golden__/kit-surface.json"

/**
 * Whether `rel` (repo-relative) is a package's kit surface golden: any package's, so that taking a
 * package out of KIT_SURFACE does not take its golden out of the gate.
 * @param {string} rel
 */
export const isKitSurfaceGolden = (rel) =>
  /^(?:apps\/[^/]+|packages\/core\/[^/]+|packages\/connectors\/[^/]+\/[^/]+)\/test\/__golden__\/kit-surface\.json$/.test(
    rel,
  )

/**
 * The tag of the latest release, read from release-please's manifest at the merge base
 * (`.release-please-manifest.json`): release-please tags the root package `v<version>`
 * (include-v-in-tag, no component in the tag, release-please-config.json), undefined without a
 * version.
 * @param {string | null} manifestText
 */
export function releaseTagOf(manifestText) {
  if (manifestText === null) return undefined
  try {
    const version = JSON.parse(manifestText)["."]
    return typeof version === "string" ? `v${version}` : undefined
  } catch {
    return undefined
  }
}

/**
 * The latest release as `surfaceDepartures` reads it: its tag (undefined when the manifest names
 * none), whether this clone holds the tag, and the golden's text there (null when it holds none).
 * @typedef {{ tag: string | undefined, found: boolean, text: string | null }} Release
 */

/**
 * The entries of a golden's text, or null when it does not parse as one.
 * @param {string} text
 * @returns {Record<string, Record<string, { deprecated?: string }>> | null}
 */
function entriesOf(text) {
  try {
    const entries = JSON.parse(text)?.entries
    return entries !== null && typeof entries === "object" ? entries : null
  } catch {
    return null
  }
}

/**
 * Each `{ specifier, name }` the base's entries hold and the new ones lack.
 * @param {Record<string, Record<string, unknown>>} base
 * @param {Record<string, Record<string, unknown>>} next
 */
const departed = (base, next) =>
  Object.entries(base).flatMap(([specifier, names]) =>
    Object.keys(names)
      .filter((name) => !Object.hasOwn(next[specifier] ?? {}, name))
      .map((name) => ({ specifier, name })),
  )

const REMEDY =
  "A name leaves the kit surface only after a release whose golden marks it deprecated (K1 of #768): export it again from its old place under its old name (a re-export of the new one), mark it `@deprecated` with what to use instead, and remove it after the next release; a breaking change still says so in its commit (`!` and a BREAKING CHANGE footer)."

/**
 * Why the latest release lets no name leave (no tag to read, no golden at the tag, or one that does
 * not parse), undefined when its golden reads.
 * @param {Release} release
 */
function releaseGap({ tag, found, text }) {
  if (tag === undefined)
    return "and the merge base's .release-please-manifest.json names no release, so whether a release marked it @deprecated is unknown"
  if (!found)
    return `and this clone holds no tag ${tag} (the latest release), so whether it marked the name @deprecated is unknown: fetch the tags (git fetch origin --tags)`
  if (text === null)
    return `and the latest release ${tag} holds no kit surface golden here, so no release marked it @deprecated`
  if (entriesOf(text) === null)
    return `and the latest release ${tag} holds a golden here that does not parse, so whether it marked the name @deprecated is unknown`
  return undefined
}

/**
 * The names a kit surface golden loses from `baseText` to `newText` that the latest release did
 * not mark `@deprecated`, as violations of lint:ratchets. A golden that appears is free, one that
 * goes fails, a name the release never held (added since) may leave, and so may one its golden
 * marks deprecated. A changed type or a new name is no violation here: the package's golden test
 * holds every type, and only its golden:update writes the file. `release` is read only when a
 * name leaves.
 * @param {string} rel
 * @param {string | null} baseText
 * @param {string | null} newText
 * @param {() => Release} release
 * @returns {string[]}
 */
export function surfaceDepartures(rel, baseText, newText, release) {
  const base = baseText === null ? null : entriesOf(baseText)
  if (base === null) return []
  if (newText === null)
    return [
      `${rel} was removed: a kit surface golden is never removed, since every name it holds would leave the kit unseen. ${REMEDY}`,
    ]
  const next = entriesOf(newText)
  if (next === null)
    return [
      `${rel} is not a kit surface golden (no "entries" object): a broken golden disables the gate.`,
    ]
  const gone = departed(base, next)
  if (gone.length === 0) return []
  const latest = release()
  const gap = releaseGap(latest)
  const released = gap === undefined ? (entriesOf(latest.text ?? "") ?? {}) : {}
  return gone
    .filter(({ specifier, name }) => {
      if (gap !== undefined) return true
      // A name the release never held was never a customer's; one it marked may go.
      const shipped = released[specifier]?.[name]
      return shipped !== undefined && shipped.deprecated === undefined
    })
    .map(
      ({ specifier, name }) =>
        `${rel} -> "${name}" left ${specifier}, ${gap ?? `and the latest release ${latest.tag} did not mark it @deprecated`}. ${REMEDY}`,
    )
}
