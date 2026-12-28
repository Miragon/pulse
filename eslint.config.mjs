import js from "@eslint/js"
import { builtinRules } from "eslint/use-at-your-own-risk"
import tseslint from "typescript-eslint"
import reactHooks from "eslint-plugin-react-hooks"
import globals from "globals"

// The widget trees: every tree of React views an MCP host renders (the host bundle's src/ui,
// widget-shell's view half, the connector's widgets, Pulse's building blocks) and the web app's
// page, which renders them outside a chat (apps/web). The first three are excluded from their
// package's tsconfig.json and typed by the browser-only tsconfig.widgets.json / tsconfig.ui.json
// projects instead (PROJECT_TYPED_WIDGET_TREES); the building blocks (packages/core/blocks), which
// the VS Code webview renders too, and the web app are typed by their package's own tsconfig.json.
// The date and number gates (invariant 6) hold all of them, and the runtime view's core and
// webview too (their blocks below carry them in their unions).
const CONNECTOR_WIDGETS = ["packages/connectors/engine/engine-connector/src/widgets/**/*.{ts,tsx}"]
const PROJECT_TYPED_WIDGET_TREES = [
  "apps/mcp-server/src/ui/**/*.{ts,tsx}",
  "packages/core/widget-shell/src/ui/**/*.{ts,tsx}",
  ...CONNECTOR_WIDGETS,
]
const BLOCKS_SRC = "packages/core/blocks/src/**/*.{ts,tsx}"
const WEB_SRC = "apps/web/src/**/*.{ts,tsx}"
/**
 * ESLint's complexity and max-lines under a second name, which the growth packages' baselines
 * never suppress (#688): a bulk suppression counts a file's violations of a rule, not their size,
 * so a baselined file keeps the caps it had before its budget tightened.
 */
const pulseBackstop = {
  rules: { complexity: builtinRules.get("complexity"), "max-lines": builtinRules.get("max-lines") },
}
const WIDGET_TREES = [...PROJECT_TYPED_WIDGET_TREES, BLOCKS_SRC, WEB_SRC]

// Server tests (and the Playwright host simulation) live outside src/ (not
// part of the build tsconfig) and get their type information from the
// dedicated tsconfig.test.json project.
const serverTestFiles = ["apps/mcp-server/test/**/*.ts", "apps/mcp-server/test-host/**/*.ts"]

// Standalone config files that are not part of any tsconfig, so they are typed by
// typescript-eslint's default project. No package's lint script reaches them: `pnpm lint:configs`
// lints this list and every other file at a package's root its lint script does not name
// (scripts/lint-configs.mjs), the pre-commit hook whichever of them a commit stages.
export const DEFAULT_PROJECT_FILES = [
  "vitest.shared.ts",
  "apps/mcp-server/vite.config.ts",
  "apps/mcp-server/vitest.config.ts",
  "apps/web/vite.config.ts",
  "apps/web/vitest.config.ts",
  "packages/connectors/c7/c7-client/vitest.config.ts",
  "packages/connectors/c7/c7-client/openapi-ts.config.ts",
  "packages/connectors/c7/c7-core/vitest.config.ts",
  "packages/connectors/c7/c7-core/vitest.stryker.config.ts",
  "packages/connectors/c8/c8-core/vitest.config.ts",
  "packages/connectors/c8/c8-core/vitest.stryker.config.ts",
  "packages/connectors/engine/engine-connector/vitest.config.ts",
  "packages/connectors/engine/engine-connector/vitest.engines.config.ts",
  "packages/connectors/engine/engine-core/vitest.config.ts",
  "packages/connectors/engine/engine-core/vitest.stryker.config.ts",
  "packages/core/blocks/vitest.config.ts",
  "packages/core/board/vitest.config.ts",
  "packages/core/board/vitest.stryker.config.ts",
  "packages/core/migration-plan/vitest.config.ts",
  "packages/core/screens/vitest.config.ts",
  "packages/core/screens/vitest.stryker.config.ts",
  "packages/core/http/vitest.config.ts",
  "packages/core/http/vitest.stryker.config.ts",
  "packages/core/profile/vitest.config.ts",
  "packages/core/profile/vitest.stryker.config.ts",
  "packages/core/ui/vitest.config.ts",
  "packages/core/ui/vitest.stryker.config.ts",
  "packages/core/widget-shell/vitest.config.ts",
  "packages/core/widget-shell/vitest.stryker.config.ts",
  "docs/.vitepress/config.ts",
  "docs/.vitepress/theme/index.ts",
]

// What only a browser has, which the transport (packages/core/http) never reaches for: its
// tsconfig types the web platform's globals through lib DOM, which brings them along.
export const HTTP_BROWSER_GLOBALS = [
  "window",
  "document",
  "navigator",
  "location",
  "history",
  "self",
  "top",
  "parent",
  "frames",
  "opener",
  "localStorage",
  "sessionStorage",
  "indexedDB",
  "caches",
  "XMLHttpRequest",
  "WebSocket",
  "EventSource",
  "alert",
  "confirm",
  "prompt",
  "open",
  "close",
  "print",
  "HTMLElement",
  "Element",
]

// ── The strict packages and their budgets (#688) ────────────────────────────
// Every package that runs the domain budgets, in ONE table (STRICT_PACKAGES): the blocks below
// take their `files` from it, so a package is named once, and scripts/eslint-budgets.test.mjs pins
// every budget of every row. A row's house says which budgets its shipped code and its tests keep
// (STRICT_HOUSES); the editor houses keep further rules of their own (their section below).

/**
 * The domain budgets of shipped code: complexity 10, depth 3, four parameters, three nested
 * callbacks, 300 lines a file and 60 a function, 20 statements. The line budgets skip comment
 * lines where JSDoc is the house style; the editors' houses, which allow no comment, count them.
 */
const domainBudgets = ({ countComments }) => {
  const lines = (max) => [
    "error",
    countComments
      ? { max, skipBlankLines: true }
      : { max, skipBlankLines: true, skipComments: true },
  ]
  return {
    complexity: ["error", 10],
    "max-depth": ["error", 3],
    "max-params": ["error", 4],
    "max-nested-callbacks": ["error", 3],
    "max-lines": lines(300),
    "max-lines-per-function": lines(60),
    "max-statements": ["error", 20],
  }
}
/** A test file's length: 400 lines, comments not counted (#688: every test tree, F96, F102). */
const TEST_FILE_LINES = ["error", { max: 400, skipBlankLines: true, skipComments: true }]
/** What a test sets aside: a function's budgets, since a `describe` holds its cases. */
const TEST_FUNCTIONS = {
  "max-lines-per-function": "off",
  "max-statements": "off",
  "max-nested-callbacks": "off",
}
const TEST_NESTING = { "max-depth": "off", "max-params": "off" }

/**
 * The budgets of each house, `shipped` for its shipped code and `tests` for its tests:
 * - `cli`, the CLI and what it bundles, from the operate repository, where it grew up: its tests
 *   keep complexity 10, depth 3 and four parameters;
 * - `growth`, the packages where most code grows (owner decision 2026-11-26): their tests the
 *   global complexity 15, and the caps they had before stay below as `pulse-backstop/*`;
 * - `blocks`, Pulse's building blocks, whose code came from the VS Code webview: their tests keep
 *   complexity 10 and 300 lines, as they had before the per-function budgets came (F101);
 * - `editor`, the editor hosts, the runtime view and the family adapters, and `editor-domain`, the
 *   domain packages that keep the extension's house rules: comment lines count, and complexity 10,
 *   depth 3 and four parameters hold their tests and configs too (the house rules' block); an
 *   editor-domain package's test support and configs keep 300 lines;
 * - `scripts`, the repository's scripts and dependency rules: their tests the growth packages'.
 */
const STRICT_HOUSES = {
  cli: {
    shipped: domainBudgets({ countComments: false }),
    tests: { "max-lines": TEST_FILE_LINES, ...TEST_FUNCTIONS },
  },
  growth: {
    shipped: domainBudgets({ countComments: false }),
    tests: {
      complexity: ["error", 15],
      "max-lines": TEST_FILE_LINES,
      ...TEST_NESTING,
      ...TEST_FUNCTIONS,
    },
  },
  blocks: {
    shipped: domainBudgets({ countComments: false }),
    tests: {
      complexity: ["error", 10],
      "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }],
      ...TEST_NESTING,
      ...TEST_FUNCTIONS,
    },
  },
  editor: { shipped: domainBudgets({ countComments: true }) },
  "editor-domain": {
    shipped: domainBudgets({ countComments: true }),
    tests: { "max-lines": ["error", { max: 300, skipBlankLines: true, skipComments: true }] },
  },
  scripts: {
    shipped: domainBudgets({ countComments: false }),
    tests: {
      complexity: ["error", 15],
      "max-lines": TEST_FILE_LINES,
      ...TEST_NESTING,
      ...TEST_FUNCTIONS,
    },
  },
}

/**
 * A package of a house whose shipped code is its src (`shipped`, TypeScript of every extension
 * there) and whose tests sit beside it or in test-support (`tests`).
 */
const srcPackage = (dir, house) => ({
  dir,
  house,
  shipped: [`${dir}/src/**/*.{ts,tsx}`],
  tests: [
    `${dir}/src/**/*.{test,test-support}.{ts,tsx}`,
    `${dir}/src/**/test-support/**/*.{ts,tsx}`,
  ],
})
/**
 * A package of the CLI's house: every TypeScript file of it, its scripts and configs included,
 * keeps the budgets of shipped code but `tests`, which it names. Its ./testing export (fixtures,
 * the fake port, the conformance cases, the transport's loopback engine) ships on npm.
 */
const cliPackage = (dir, tests) => ({
  dir,
  house: "cli",
  shipped: [`${dir}/**/*.ts`],
  tests: tests.map((glob) => `${dir}/${glob}`),
})
/**
 * A domain package of the editors' house: its src (every TypeScript extension, so no file there
 * steps out of the rules by its name), its tests and its config files, which the house rules hold
 * as the editor trees' own. The tests and configs keep 300 lines, a test file 400 (`testFiles`):
 * the budgets their paths held before the package took them.
 */
const editorDomainPackage = (dir) => ({
  dir,
  house: "editor-domain",
  shipped: [`${dir}/src/**/*.{ts,mts,cts,tsx}`],
  tests: [`${dir}/test/**/*.ts`],
  configs: [`${dir}/*.ts`],
  testFiles: [`${dir}/test/**/*.test.ts`],
})

// The editor hosts, the runtime view they share and the family adapters of its contract keep the
// VS Code extension's house rules. The adapters are named by their role, so a new family's adapter
// keeps them from its first file. Their tests and dev tools are no shipped code (their section).
const RUNTIME_VIEW = "packages/core/runtime-view"
const FAMILY_ADAPTERS = "packages/connectors/*/*-adapter"
const editorTree = (dir, shipped) => ({ dir, house: "editor", shipped })

// The engine family's neutral core and the board, migration plan and screens formats, each of which
// left the runtime view for a package of its own, and the core of the Camunda 8 family, whose reads
// left the C8 adapter: they keep the editors' house rules (their section below names their engine
// words and pattern gates).
const ENGINE_CORE = editorDomainPackage("packages/connectors/engine/engine-core")
const BOARD = editorDomainPackage("packages/core/board")
const MIGRATION_PLAN = editorDomainPackage("packages/core/migration-plan")
const SCREENS = editorDomainPackage("packages/core/screens")
const C8_CORE = editorDomainPackage("packages/connectors/c8/c8-core")

// The repository's own scripts: the gates, the repo guards and the local tooling under scripts/
// (their tests beside them) and the dependency rules. `pnpm lint:scripts` lints exactly these,
// lint-staged.config.mjs the staged ones among them.
export const REPO_SCRIPTS = ["scripts/*.mjs", ".dependency-cruiser.cjs"]
const REPO_SCRIPT_TESTS = "scripts/*.test.mjs"

/** Every strict package (a dir may be a glob), by its house: the one place each is named. */
export const STRICT_PACKAGES = [
  cliPackage("apps/cli", ["**/*.test.ts", "test/**/*.ts"]),
  cliPackage("packages/connectors/c7/c7-core", ["**/*.test.ts"]),
  cliPackage("packages/core/profile", ["**/*.test.ts"]),
  cliPackage("packages/core/http", ["test/**/*.ts"]),
  srcPackage("packages/connectors/engine/engine-connector", "growth"),
  srcPackage("packages/core/widget-shell", "growth"),
  srcPackage("packages/core/ui", "growth"),
  srcPackage("apps/web", "growth"),
  srcPackage("packages/core/blocks", "blocks"),
  editorTree("apps/vscode", [
    "apps/vscode/{src,dev,scripts,sandbox}/**/*.{ts,tsx,js,mjs,cjs}",
    "apps/vscode/test/smoke/*.cjs",
  ]),
  editorTree("apps/orca", ["apps/orca/{src,scripts}/**/*.{ts,tsx,js,mjs,cjs}"]),
  editorTree(RUNTIME_VIEW, [
    `${RUNTIME_VIEW}/{src,dev,scripts}/**/*.{ts,tsx,js,mjs,cjs}`,
    `${RUNTIME_VIEW}/test/webview/harness.tsx`,
  ]),
  editorTree(FAMILY_ADAPTERS, [`${FAMILY_ADAPTERS}/src/**/*.{ts,tsx,js,mjs,cjs}`]),
  ENGINE_CORE,
  BOARD,
  MIGRATION_PLAN,
  SCREENS,
  C8_CORE,
  { dir: "scripts", house: "scripts", shipped: REPO_SCRIPTS, tests: [REPO_SCRIPT_TESTS] },
]

/** The rows of `house`. */
const strictOf = (house) => STRICT_PACKAGES.filter((row) => row.house === house)
/** The globs of `part` (shipped, tests, configs, testFiles) of every row of `house`. */
const strictFiles = (house, part) => strictOf(house).flatMap((row) => row[part] ?? [])
/** The editor trees as one glob: the editor house's dirs. */
const EDITOR_TREES = `{${strictOf("editor")
  .map((row) => row.dir)
  .join(",")}}`
/** The editor-domain packages' src, tests and configs: what their house rules hold. */
const EDITOR_DOMAIN_FILES = ["shipped", "tests", "configs"].flatMap((part) =>
  strictFiles("editor-domain", part),
)

// The runtime probes (<package>/test/<layer>/runtime.boundary.ts) expect the globals of their
// layer to be missing, so the package's tsconfig.json (the union the editor and the project
// service use) leaves them out; each is typed by its layer's tsconfig instead.
const editorBoundaryProbes = [`${EDITOR_TREES}/test/*/runtime.boundary.ts`]

// ── Pattern-gate selectors (`no-restricted-syntax`) ─────────────────────────

// Every syntactic route to a member that names it literally (an agent "working around" a gate
// reaches for exactly these). A key concatenated or computed at runtime stays out of any
// selector's reach: that is review's job. Object literals stay allowed: test fakes build
// `{ registerTool } as unknown as ModuleServer`. A parameter's own destructuring stays allowed
// too, a carve-out from when the gated member was the common name `tool`; no source under the
// gates destructures one of these names. Inline `eslint-disable` of this rule (or of
// complexity/max-lines) is caught by scripts/check-ratchets.mjs, not here: a directive could
// disable a rule that polices directives. The string selectors at the end also match what the
// narrower ones above them match, so such a hit reports twice: check-ratchets.mjs never lets this
// list shrink.
/** The parents of a string that sits in a type, which reads nothing. */
const TYPE_PARENTS = "TSLiteralType, TSPropertySignature, TSMethodSignature"
const registrationGate = (member, message) =>
  [
    // x.registerTool(...), x?.registerTool(...), .call/bind/apply(...), const t = x.registerTool,
    // apps.registerAppTool(...) through a namespace import
    `MemberExpression[computed=false][property.name=${member}]`,
    // x["registerTool"], x[`registerTool`]
    `MemberExpression[computed=true][property.value=${member}]`,
    `MemberExpression[computed=true] > TemplateLiteral.property > TemplateElement[value.raw=${member}]`,
    // A pattern at any depth: const { a: { registerTool } } = x, const { "registerTool": t } = x,
    // ({ registerTool } = x), const [{ registerTool }] = xs, for-of, catch, ({ registerTool } = x) => …
    `ObjectPattern:not(:function > ObjectPattern) > Property[key.name=${member}]`,
    `ObjectPattern:not(:function > ObjectPattern) > Property[key.value=${member}]`,
    // import(x).then(({ registerAppTool }) => …): a parameter, yet how a promised import or server
    // destructures, so any .then
    `CallExpression[callee.property.name='then'] > :function > ObjectPattern > Property[key.name=${member}]`,
    // Reflect.get(x, "registerTool"), Reflect.get(x, `registerTool`)
    `CallExpression[callee.object.name='Reflect'][callee.property.name='get'] > Literal.arguments[value=${member}]`,
    `CallExpression[callee.object.name='Reflect'][callee.property.name='get'] > TemplateLiteral.arguments > TemplateElement[value.raw=${member}]`,
    // import { registerAppTool } from "@modelcontextprotocol/ext-apps/server", renamed or by a
    // string name, and export { registerAppTool } from …; import app = apps.registerAppTool
    `ImportSpecifier[imported.name=${member}]`,
    `ImportSpecifier[imported.value=${member}]`,
    `ExportSpecifier[local.name=${member}]`,
    `ExportSpecifier[local.value=${member}]`,
    `TSImportEqualsDeclaration > TSQualifiedName[right.name=${member}]`,
    // The name as a string, whatever reads it: Reflect["get"](x, "registerTool"),
    // Object.getOwnPropertyDescriptor(x, "registerTool"), Object.entries(x).find(([k]) => k ===
    // "registerTool"), const key = `registerTool`. Only the whole string, cooked (an escape in it
    // changes nothing), and no type's: a literal type (Pick<ModuleServer, "registerTool">) or a
    // member's key in an interface or a type literal ({ "registerTool": Register }).
    `:not(${TYPE_PARENTS}) > Literal[value=${member}]`,
    `:not(${TYPE_PARENTS}) > TemplateLiteral > TemplateElement[value.cooked=${member}]`,
  ].map((selector) => ({ selector, message }))

// Every extension of a source in a connector's src: tsc builds .mts and .cts too, ESLint's defaults
// lint .js, .mjs and .cjs, and only a block's `files` makes it read .jsx. Only the registration
// gates' two blocks take it.
const CONNECTOR_SOURCE = "*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"

// Invariant 1: the SDK's method and ext-apps' `registerAppTool`.
const registrarGate = registrationGate(
  "/^(registerTool|registerAppTool)$/",
  "Operations tools are registered through createToolRegistrar (@miragon/pulse-widget-shell/server) in src/tools/ (AGENTS.md, invariant 1); a raw server.registerTool() or ext-apps' registerAppTool() (also via an import, a computed key, .call/.bind/.apply, destructuring or a string that names it) is reserved for the widget-tools files.",
)

// Invariant 3: a customer's module may bring a finished HTML view of its own; the engine
// module's views stay in the host bundle, where the kit, the view host and the design system
// hold them. Everywhere in a connector, the widget-tools files too.
const connectorResourceGate = registrationGate(
  "/^(registerResource|registerAppResource)$/",
  "A connector registers no resource of its own (AGENTS.md invariant 3): its views belong in the host bundle, which the boot serves under ui://views/<tool>.html (showToolBinding), so they stay on the kit and the view host. A finished HTML view is for a customer's module.",
)

// Invariant 7: an answer the engine module's data builds does without a failed read by
// `enrichment` alone. A read through the engine's client alone tells no floor that it failed, so an
// answer built past its failure would be kept without that part, and a handler that takes no error
// cannot tell the caller's cancellation from a failure. So a handler stands in place, where its
// error shows, and no promise collects failures. A handler that takes its error and does not use it
// is `no-unused-vars`'; one that reads it and does too little (it only logs it) or stands under a
// computed key (`read["catch"]`) is review's job.
const swallowedReadGate = [
  "CatchClause:not([param])",
  // .catch(() => null), .catch(none), .catch((() => null) as Handler)
  "CallExpression[callee.property.name='catch'] > .arguments:not(:function[params.length>0])",
  "CallExpression[callee.property.name='then'][arguments.length=2] > .arguments:last-child:not(:function[params.length>0])",
  "MemberExpression[object.name='Promise'][property.name=/^(allSettled|any)$/]",
].map((selector) => ({
  selector,
  message:
    "Do without a read that failed by `enrichment` (src/lib/engine/floor.ts): it tells the floor that the answer misses a part, so none keeps it, and fails the call the caller cancelled, which a handler that drops its error hides (AGENTS.md invariant 7). Wait for several reads by `Promise.all`, a promise you would else quiet until you await it among them, or by `inOrder` (src/lib/engine/in-order.ts) where one failure goes before another. For anything but a read, take the error in a handler written in place, return for the one you expect and throw the rest.",
}))

// Invariant 6: dates and times render through pulse-ui's formatters (`@miragon/pulse-ui`, or
// `@miragon/pulse-ui/format` where no React runs: the VS Code extension's TimeLabels).
const widgetDateGate = [
  {
    selector:
      ":matches(NewExpression, CallExpression)[callee.object.name='Intl'][callee.property.name='DateTimeFormat']",
    message:
      "Use formatTimestamp/formatDate/formatTime/formatClock/formatInstant from @miragon/pulse-ui (/format outside React), the single source for timestamp rendering (AGENTS.md invariant 6).",
  },
  {
    selector:
      ":matches(NewExpression, CallExpression)[callee.object.name='Intl'][callee.property.name='RelativeTimeFormat']",
    message:
      "Use formatRelativeTime from @miragon/pulse-ui (/format outside React) instead of a hand-built Intl.RelativeTimeFormat (AGENTS.md invariant 6).",
  },
  {
    selector: "CallExpression[callee.property.name='toLocaleDateString']",
    message:
      "Use formatDate from @miragon/pulse-ui instead of Date#toLocaleDateString (AGENTS.md invariant 6).",
  },
  {
    selector: "CallExpression[callee.property.name='toLocaleTimeString']",
    message:
      "Use formatTime from @miragon/pulse-ui instead of Date#toLocaleTimeString (AGENTS.md invariant 6).",
  },
]

// Invariant 6: numbers in widget code render through pulse-ui's formatters
// (formatNumber/formatCount/formatCompactCount/formatPercent/formatPercentPoints/formatPeriod/
// formatDuration),
// which read the view's locale. Number#toFixed formats in no locale; a
// toLocaleString() without a locale (no argument, `undefined`, `null`, `[]`)
// in the browser's; a hand-built Intl.NumberFormat bypasses the formatters
// (only pulse-ui's two formatters build one: see their block below).
const NUMBER_FORMAT_SELECTOR =
  ":matches(NewExpression, CallExpression)[callee.object.name='Intl'][callee.property.name='NumberFormat']"
const widgetNumberGate = [
  {
    selector: "CallExpression[callee.property.name='toFixed']",
    message:
      "Use formatNumber/formatPercent/formatPercentPoints from the pulse-ui kit instead of Number#toFixed: it ignores the view's locale (AGENTS.md invariant 6).",
  },
  {
    // Each alternative pins the node type: esquery compares String(value), so
    // a bare [arguments.0.name='undefined'] also matches every argument that
    // has no `name` (a string literal, `current?.locale`).
    selector:
      "CallExpression[callee.property.name='toLocaleString']:matches([arguments.length=0], [arguments.0.type='Identifier'][arguments.0.name='undefined'], [arguments.0.type='Literal'][arguments.0.raw='null'], [arguments.0.type='ArrayExpression'][arguments.0.elements.length=0])",
    message:
      "Use formatNumber from the pulse-ui kit instead of toLocaleString() without a locale: it formats in the browser's locale, not the view's (AGENTS.md invariant 6).",
  },
  {
    selector: NUMBER_FORMAT_SELECTOR,
    message:
      "Use formatNumber/formatCount/formatCompactCount/formatPercent/formatPercentPoints from the pulse-ui kit instead of a hand-built Intl.NumberFormat: they read the view's locale (AGENTS.md invariant 6).",
  },
]
// The kit's formatters themselves: the same gate minus Intl.NumberFormat.
const widgetNumberGateForFormatters = widgetNumberGate.filter(
  (gate) => gate.selector !== NUMBER_FORMAT_SELECTOR,
)

// Invariant 6: widgets reach the host only through widget-shell's view host (`useViewHost`,
// `HostModelContext`) and query hooks, never the MCP Apps runtime of `@modelcontextprotocol/ext-apps`
// itself (its `App`, its React hooks, its app bridge, its types): a widget that speaks to the
// host directly renders neither under `TestViewHost` nor in another host (a web app, a VS Code
// webview) that brings an adapter of its own. The ONE adapter is widget-shell's
// EXT_APPS_HOST_ADAPTER. ext-apps' `/server` is the server half (`registerAppTool`, the view
// resource's MIME type), no host runtime: invariant 1's registrar gate keeps `registerAppTool` to
// the widget-tools files. (The AI sparkle is banned by pulse-ui's scanGlyphs, which every widget
// tree runs in its brand-gates test.)
const EXT_APPS_HOST_ADAPTER = [
  "packages/core/widget-shell/src/ui/view-runtime.ts",
  "packages/core/widget-shell/src/ui/ext-apps-host.tsx",
  "packages/core/widget-shell/src/ui/view-root.tsx",
]
const extAppsRuntimeGate = {
  patterns: [
    {
      // The root and every subpath but `/server` (a `group` cannot re-include a subpath of an
      // excluded root: gitignore semantics).
      regex: "^@modelcontextprotocol/ext-apps(?:/(?!server$).*)?$",
      message:
        "Only widget-shell's host adapter (view-runtime.ts, ext-apps-host.tsx, view-root.tsx) imports the MCP Apps runtime of @modelcontextprotocol/ext-apps; a widget uses the view host (useViewHost) and renders under TestViewHost in tests (AGENTS.md invariant 6).",
    },
  ],
}

// Invariant 6 / CI U4, the other half: ONE hand-off vocabulary across the
// product. A connector widget renders a chat hand-off only through widget-shell's
// HandOffButton, whose function table (HAND_OFF_ACTIONS + kitLabels().handOff)
// gives every function one Lucide icon and one label in every module; an
// AskAiButton with a hand-picked icon and verb let the same function drift
// apart between two modules ("Ursache im Chat klären" next to
// "Ursache im Chat suchen", FileSearch for two functions). The import (also
// renamed) and the element (also through a namespace) are both banned in a
// connector's widgets.
const HAND_OFF_MESSAGE =
  "Render a chat hand-off with widget-shell's HandOffButton (`action` from HAND_OFF_ACTIONS: one Lucide icon and one verb that names the chat per function, in every module), not AskAiButton (CI U4, AGENTS.md invariant 6)."
const widgetHandOffGate = [
  "ImportSpecifier[imported.name='AskAiButton']",
  "JSXOpeningElement[name.name='AskAiButton']",
  "JSXOpeningElement[name.property.name='AskAiButton']",
].map((selector) => ({ selector, message: HAND_OFF_MESSAGE }))

// Every program of the workspace compiles with verbatimModuleSyntax (scripts/module-syntax.mjs),
// so tsc and the bundlers (Vite, esbuild, tsdown) keep each import and re-export not marked `type`
// as it is written. One whose names all carry an inline `type` still loads its module:
// `export { type A } from "./a.js"` emits `export {} from "./a.js"`. typescript-eslint's no-import-type-side-effects reports the
// import; this rule reports the re-export, which no rule of typescript-eslint does, and fixes it to
// `export type { A } from "./a.js"`.
const noExportTypeSideEffects = {
  meta: {
    type: "problem",
    fixable: "code",
    messages: {
      sideEffect:
        "Every name of this re-export carries an inline `type`, so the emitted JavaScript keeps `export {} from` its module and loads it. Write `export type { … } from` instead.",
    },
    schema: [],
  },
  create(context) {
    const { sourceCode } = context
    return {
      ExportNamedDeclaration(node) {
        const { source, specifiers } = node
        if (source === null || node.exportKind === "type" || specifiers.length === 0) return
        if (!specifiers.every((specifier) => specifier.exportKind === "type")) return
        context.report({
          node,
          messageId: "sideEffect",
          *fix(fixer) {
            yield fixer.insertTextAfter(sourceCode.getFirstToken(node), " type")
            for (const specifier of specifiers) {
              const keyword = sourceCode.getFirstToken(specifier)
              yield fixer.removeRange([
                keyword.range[0],
                sourceCode.getTokenAfter(keyword).range[0],
              ])
            }
          },
        })
      },
    }
  },
}

// ── The editor hosts (apps/vscode, apps/orca) and the runtime view they share ──
// Pulse for VS Code, Pulse for Orca, the runtime view (packages/core/runtime-view) and the
// family adapters of its contract (packages/connectors/<family>/<family>-adapter) keep the stricter
// rules the extension was built with (apps/vscode/AGENTS.md,
// apps/vscode/docs/adr/guardrails.md): no comments (the inline rule below, never
// switched off inline: noInlineConfig), behaviour in classes, one class per file,
// budgets (complexity 10, 300 lines, 60 per function, 4 parameters, 20 statements),
// no engine words in the contract, the core, the model reader and the webview, nor in the hosts
// and the host kit outside the composition roots and the engine setups that add a profile to the
// project file (host-kit/connections/setup), no --vscode-* colour in the webview, dates and
// numbers in the runtime view's core and webview through pulse-ui's formatters (the date and
// number gates of the widget trees).
// apps/vscode/test/architecture/lint-rules.test.ts lints a probe per rule. Their
// no-restricted-syntax blocks name these trees only, so they never replace a selector of the MCP
// gates above, but for the family packages under packages/connectors/*/*/src, whose blocks carry
// the connector resource gate in their union. The domain packages of the editors' house
// (`editor-domain` in STRICT_PACKAGES), which left the extension for packages of their own, keep
// every one of these rules: each block that holds them takes their paths from the table
// (EDITOR_DOMAIN_FILES, strictFiles). Their engine words say where they belong in each one's own
// terms (ENGINE_CORE_WORDS_MESSAGE and its siblings), since the packages are not the editor hosts';
// c8-core, a dialect's implementation, speaks its engine's words and has no word gate. The packages
// of a family (engine-core, the engine family's neutral core, and c8-core, the Camunda 8 family's)
// sit under the connector resource gate of the MCP blocks above (packages/connectors/*/*/src), so
// their no-restricted-syntax blocks carry that gate in their union (no-restricted-syntax is ONE
// rule: a later block replaces an earlier one's selectors), as the family adapters' do; the board,
// migration plan and screens formats carry the date and number gates instead, which they kept from
// the runtime view's core: they write counts and times as data, never in a locale.
const ENGINE_CORE_PROBE = `${ENGINE_CORE.dir}/test/runtime.boundary.ts`
const vscodeNoComments = {
  meta: {
    type: "suggestion",
    messages: {
      comment:
        "Comments are not allowed. Express the intent with a well-named function, variable or type instead, and keep the scope small.",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          context.report({ loc: comment.loc, messageId: "comment" })
        }
      },
    }
  },
}

const VSCODE_ENGINE_WORDS =
  "camunda|zeebe|operaton|cib ?seven|processDefinitionKey|processInstanceKey|activityId|\\bc[78]\\b"
// activityId in a kebab or snake spelling (a CLI flag, a column): kept apart from the words above,
// so that their selectors, which the ratchet compares file by file, stay as they were.
const VSCODE_ENGINE_SPELLINGS = "activity[-_]id"
const VSCODE_ENGINE_WORDS_MESSAGE =
  "Engine vocabulary belongs in packages/connectors/<family>/<family>-adapter and the composition roots. Use the neutral words of the contract here (elementId, definitionId, bpmnProcessId, instanceId)."
const ENGINE_CORE_WORDS_MESSAGE =
  "Engine vocabulary belongs in a dialect's implementation (its engine adapter, its core), never in the engine family's neutral core, the contract every dialect implements. Use the contract's neutral words (elementId, definitionId, bpmnProcessId, instanceId)."
const BOARD_WORDS_MESSAGE =
  "Engine vocabulary belongs in a dialect's implementation (its engine adapter, its core), never in the board format and its builder, which every surface reads the same. Use the board's own words and the contract's neutral ones (process, activeElement, elementId, bpmnProcessId, instanceId)."
const MIGRATION_PLAN_WORDS_MESSAGE =
  "Engine vocabulary belongs in a dialect's implementation (its engine adapter, its core), never in the migration plan format, which the CLI and the editors read the same. Use the plan's own words and the contract's neutral ones (bpmnProcessId, version, sourceElementId, targetElementId)."
const SCREENS_WORDS_MESSAGE =
  "Engine vocabulary belongs in a dialect's implementation (its engine adapter, its core), never in the screens' format and builder, which every surface reads the same. Use the contract's neutral words (elementId, bpmnProcessId, definitionId, instanceId)."
const VSCODE_HOST_COLOUR_MESSAGE =
  "The webview takes no colour from VS Code. Use a Miragon token (--cd-*) from packages/core/runtime-view/src/webview/theme instead of a --vscode-* variable."
const VSCODE_CLASS_MESSAGE =
  "Put behaviour in a class: a method of the class that owns the job, or a static method of a utility class named after its topic. See apps/vscode/docs/adr/code-structure.md."

const vscodeForbiddenWords = (words, message) =>
  [
    "Identifier[name",
    "JSXIdentifier[name",
    "Literal[value",
    "TemplateElement[value.raw",
    "JSXText[value",
  ].map((attribute) => ({ selector: `${attribute}=/${words}/i]`, message }))

const vscodeModuleFunctions = (allowedNames) => {
  const allowed = allowedNames === undefined ? "" : `:not([id.name=${allowedNames}])`
  return [
    `Program > FunctionDeclaration${allowed}`,
    `Program > ExportNamedDeclaration > FunctionDeclaration${allowed}`,
    "Program > ExportDefaultDeclaration > FunctionDeclaration",
    `Program > VariableDeclaration > VariableDeclarator${allowed} > :matches(ArrowFunctionExpression, FunctionExpression)`,
    `Program > ExportNamedDeclaration > VariableDeclaration > VariableDeclarator${allowed} > :matches(ArrowFunctionExpression, FunctionExpression)`,
  ].map((selector) => ({ selector, message: VSCODE_CLASS_MESSAGE }))
}

const vscodeNeutralCode = [
  ...vscodeForbiddenWords(VSCODE_ENGINE_WORDS, VSCODE_ENGINE_WORDS_MESSAGE),
  ...vscodeForbiddenWords(VSCODE_ENGINE_SPELLINGS, VSCODE_ENGINE_WORDS_MESSAGE),
]
const engineCoreNeutralCode = [
  ...vscodeForbiddenWords(VSCODE_ENGINE_WORDS, ENGINE_CORE_WORDS_MESSAGE),
  ...vscodeForbiddenWords(VSCODE_ENGINE_SPELLINGS, ENGINE_CORE_WORDS_MESSAGE),
]
const boardNeutralCode = [
  ...vscodeForbiddenWords(VSCODE_ENGINE_WORDS, BOARD_WORDS_MESSAGE),
  ...vscodeForbiddenWords(VSCODE_ENGINE_SPELLINGS, BOARD_WORDS_MESSAGE),
]
const migrationPlanNeutralCode = [
  ...vscodeForbiddenWords(VSCODE_ENGINE_WORDS, MIGRATION_PLAN_WORDS_MESSAGE),
  ...vscodeForbiddenWords(VSCODE_ENGINE_SPELLINGS, MIGRATION_PLAN_WORDS_MESSAGE),
]
const screensNeutralCode = [
  ...vscodeForbiddenWords(VSCODE_ENGINE_WORDS, SCREENS_WORDS_MESSAGE),
  ...vscodeForbiddenWords(VSCODE_ENGINE_SPELLINGS, SCREENS_WORDS_MESSAGE),
]
const vscodeHostColours = vscodeForbiddenWords("--vscode-", VSCODE_HOST_COLOUR_MESSAGE)
const vscodeHostEngineWords = [
  ...vscodeForbiddenWords(`${VSCODE_ENGINE_WORDS}|\\bengine-cli\\b`, VSCODE_ENGINE_WORDS_MESSAGE),
  ...vscodeForbiddenWords(VSCODE_ENGINE_SPELLINGS, VSCODE_ENGINE_WORDS_MESSAGE),
]
const vscodeModuleFunctionGate = vscodeModuleFunctions()
const vscodeComponentFunctionGate = vscodeModuleFunctions("/^(use)?[A-Z]/")
const vscodeEntryFunctionGate = vscodeModuleFunctions("/^(activate|deactivate)$/")

export default tseslint.config(
  {
    ignores: [
      "**/dist/**",
      "**/node_modules/**",
      "**/generated/**",
      // Widget-bundle stand-in read (never executed) by the in-process e2e
      // boots: data, not code; not part of any tsconfig project.
      "apps/mcp-server/test/fixtures/**",
      // Standalone customer-facing workspace, outside the root pnpm workspace
      // and its tsconfig projects, verified by scripts/test-template.sh
      // (build + typecheck + tests) instead of the repo's typed linting.
      "templates/**",
      // Orca's plugin typings, as `orca plugin types` writes them for the Orca release the
      // plugin is checked against (apps/orca/AGENTS.md); never edited by hand.
      "apps/orca/types/**",
    ],
  },

  js.configs.recommended,
  tseslint.configs.recommendedTypeChecked,

  // Typed linting via the project service for everything the package tsconfigs cover
  {
    ignores: [...PROJECT_TYPED_WIDGET_TREES, ...serverTestFiles, ...editorBoundaryProbes],
    languageOptions: {
      parserOptions: {
        projectService: {
          allowDefaultProject: DEFAULT_PROJECT_FILES,
          // Without it typescript-eslint refuses a ninth match in one ESLint run: a commit staging
          // more of them would fail the pre-commit hook, and so would `pnpm lint:configs`.
          maximumDefaultProjectFileMatchCount_THIS_WILL_SLOW_DOWN_LINTING:
            DEFAULT_PROJECT_FILES.length,
        },
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // The widget trees: typed via their dedicated tsconfig projects
  {
    files: PROJECT_TYPED_WIDGET_TREES,
    languageOptions: {
      parserOptions: {
        project: [
          "apps/mcp-server/tsconfig.ui.json",
          "packages/core/widget-shell/tsconfig.widgets.json",
          "packages/connectors/engine/engine-connector/tsconfig.widgets.json",
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Server test files: typed via the dedicated test tsconfig project
  {
    files: serverTestFiles,
    languageOptions: {
      parserOptions: {
        project: ["apps/mcp-server/tsconfig.test.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // The runtime probes of the editor hosts' layers: typed via their layer's tsconfig
  {
    files: editorBoundaryProbes,
    languageOptions: {
      parserOptions: {
        project: [
          `${RUNTIME_VIEW}/tsconfig.ports.json`,
          `${RUNTIME_VIEW}/tsconfig.core.json`,
          `${RUNTIME_VIEW}/tsconfig.webview.json`,
          "apps/vscode/tsconfig.host.json",
        ],
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },

  // Every tree with JSX compiles it with the automatic runtime (react-jsx: React and Orca),
  // which needs no `React` in scope. typescript-eslint takes the classic pragma `React` unless told
  // otherwise, and so counts a JSX file's `import * as React` as used, even where the file names
  // React only in types: consistent-type-imports then misses the import that verbatimModuleSyntax
  // keeps in the emitted JavaScript.
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    languageOptions: { parserOptions: { jsxPragma: null } },
  },

  {
    plugins: { pulse: { rules: { "no-export-type-side-effects": noExportTypeSideEffects } } },
    rules: {
      // The type-safety rules (no-explicit-any, no-unsafe-*, no-base-to-string) stay at the
      // recommendedTypeChecked level, error. require-await is off everywhere but the CLI,
      // c7-core and the VS Code extension, whose blocks below set it at error again: in the
      // MCP trees an async function without await is how they satisfy a Promise-returning
      // signature (the SDK's tool, prompt and resource callbacks, the health probes and the fetch
      // stubs of the tests), where the rule only asks for a Promise.resolve
      // wrapper.
      "@typescript-eslint/require-await": "off",
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
      // An import or re-export whose names all carry an inline `type` stays in the emitted
      // JavaScript as a side-effect import (verbatimModuleSyntax): both rules fix it to
      // `import type` / `export type`.
      "@typescript-eslint/no-import-type-side-effects": "error",
      "pulse/no-export-type-side-effects": "error",
      "no-console": ["warn", { allow: ["warn", "error"] }],
    },
  },

  // React hooks for all UI/widget code
  {
    files: [
      "apps/mcp-server/src/**/*.{ts,tsx}",
      "apps/web/{src,test}/**/*.{ts,tsx}",
      "packages/**/src/**/*.{ts,tsx}",
    ],
    plugins: { "react-hooks": reactHooks },
    rules: reactHooks.configs["recommended-latest"].rules,
  },

  // ── Architecture pattern gates ──────────────────────────────────────────
  // The AST-checkable slices of the AGENTS.md invariants; the dependency
  // rules live in .dependency-cruiser.cjs (`pnpm lint:architecture`).

  // `no-restricted-syntax` is ONE rule: in flat config a later block REPLACES
  // an earlier block's options for every file both match; selector lists
  // are never merged. Each gate's selectors therefore live in a constant
  // (top of file), and a glob two gates share gets ONE block carrying the
  // union (the connector widgets below). scripts/eslint-gates.test.mjs pins
  // the effective options per path and lints known-bad spellings.

  // Invariant 3: no connector registers a resource: its views belong in the host bundle. Every
  // family's package, whose next blocks carry this gate in their union.
  {
    files: [`packages/connectors/*/*/src/**/${CONNECTOR_SOURCE}`],
    rules: { "no-restricted-syntax": ["error", ...connectorResourceGate] },
  },

  // Invariant 1: operations tools go through createToolRegistrar. A raw
  // server.registerTool() or registerAppTool() is reserved for the
  // widget-tools path (the view tools and *_data feeds), exactly the ignores
  // list below. The union with the resource gate of the block above.
  {
    files: [`packages/connectors/engine/engine-connector/src/**/${CONNECTOR_SOURCE}`],
    ignores: [
      "packages/connectors/engine/engine-connector/src/widget-tools.ts",
      "packages/connectors/engine/engine-connector/src/widget-tools/**",
    ],
    rules: { "no-restricted-syntax": ["error", ...registrarGate, ...connectorResourceGate] },
  },

  // Invariant 7: the engine module's data drops no read's error: the union with the block above.
  // Its tests may, so they get that block's options back.
  {
    files: [`packages/connectors/engine/engine-connector/src/data/**/${CONNECTOR_SOURCE}`],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...registrarGate,
        ...connectorResourceGate,
        ...swallowedReadGate,
      ],
    },
  },
  {
    files: ["packages/connectors/engine/engine-connector/src/data/**/*.{test,test-support}.ts"],
    rules: { "no-restricted-syntax": ["error", ...registrarGate, ...connectorResourceGate] },
  },

  // Invariant 6: every widget tree renders dates and numbers through pulse-ui's
  // formatters, so every module renders them the same way in the view's locale (date
  // and number gates). After the registrar block, whose options it replaces for the
  // connector widgets: they get the union in the next block.
  {
    files: WIDGET_TREES,
    rules: { "no-restricted-syntax": ["error", ...widgetDateGate, ...widgetNumberGate] },
  },
  // Connector widgets sit under the registrar, resource, date and number gates and render every
  // hand-off through widget-shell's HandOffButton (hand-off gate): one block with the union,
  // after the registrar and WIDGET_TREES blocks (whose options it replaces for these files).
  {
    files: CONNECTOR_WIDGETS,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...registrarGate,
        ...connectorResourceGate,
        ...widgetDateGate,
        ...widgetNumberGate,
        ...widgetHandOffGate,
      ],
    },
  },
  // Invariant 6, numbers: pulse-ui's code too (the kit, not a widget tree: it builds the
  // date formatters the date gate points at).
  {
    files: ["packages/core/ui/src/**/*.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...widgetNumberGate] },
  },
  // The kit's two number formatters: `format/numbers.ts` (the view's locale, set by LocaleGate
  // or the VS Code extension) and `formatCountIn` in `ui-messages.ts` (the components' own
  // locale). After the general pulse-ui block: a later block replaces `no-restricted-syntax` for
  // both files.
  {
    files: ["packages/core/ui/src/format/numbers.ts", "packages/core/ui/src/locale/ui-messages.ts"],
    rules: { "no-restricted-syntax": ["error", ...widgetNumberGateForFormatters] },
  },
  // Invariant 6, imports: no MCP Apps runtime (`@modelcontextprotocol/ext-apps` but its
  // `/server`) in any MCP source or test but widget-shell's host adapter, nor in the web app's
  // page, which is no chat. Its own rule (`no-restricted-imports` is ONE rule too: a glob two
  // import gates share gets their union), so it never collides with the no-restricted-syntax
  // unions above.
  {
    files: [
      "apps/mcp-server/{src,test,test-host}/**/*.{ts,tsx}",
      "apps/web/{src,test}/**/*.{ts,tsx}",
      "packages/core/ui/src/**/*.{ts,tsx}",
      "packages/core/widget-shell/src/**/*.{ts,tsx}",
      "packages/connectors/*/*/src/**/*.{ts,tsx}",
    ],
    rules: { "no-restricted-imports": ["error", extAppsRuntimeGate] },
  },
  {
    files: EXT_APPS_HOST_ADAPTER,
    rules: { "no-restricted-imports": "off" },
  },
  // ── Ratchet metrics: complexity + file-length budgets ───────────────────
  // Global targets for all source code; scripts/check-ratchets.mjs keeps them
  // from loosening.
  {
    files: [
      "apps/*/src/**/*.{ts,tsx}",
      "packages/core/*/src/**/*.{ts,tsx}",
      "packages/connectors/*/*/src/**/*.{ts,tsx}",
    ],
    rules: {
      complexity: ["error", 15],
      "max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
  // Every test tree outside a src (a package's test/, the MCP server's Playwright host simulation
  // test-host/) gets a test file's 400 lines (owner decision 2026-11-28, #688: F96, F102); a tree
  // with a stricter budget of its own sets it in a later block (the editor-domain packages' test
  // support, the editors' harness and smoke tests). What broke it on that day sits in the package's
  // eslint-suppressions.json, as the growth packages' violations do.
  {
    files: [
      "{apps/*,packages/core/*,packages/connectors/*/*}/{test,test-host}/**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}",
    ],
    rules: { "max-lines": TEST_FILE_LINES },
  },
  // engine-connector, widget-shell, pulse-ui and the web app, where most code grows, run the
  // domain packages' budgets (owner decision 2026-11-26, #688): the `growth` house of
  // STRICT_PACKAGES; comments do not count, since JSDoc is these packages' house style (the editor
  // trees, which count them, allow none). Their tests get 400 lines a file and no per-function
  // budget, as the scripts': a colocated test keeps the global complexity 15. What broke a budget on
  // that day sits in each package's eslint-suppressions.json: ESLint fails on a violation beyond it
  // and on a suppression no longer needed until it is pruned, and lint:ratchets lets the file only
  // shrink. A package lints from its own folder (its lint script, lint-staged.config.mjs), since
  // ESLint reads the file's paths relative to it. A suppression counts violations, not their size,
  // so the caps the packages had before (complexity 15, 400 lines) stay below every file as
  // `pulse-backstop/*`, which no baseline may suppress.
  {
    files: strictFiles("growth", "shipped"),
    plugins: { "pulse-backstop": pulseBackstop },
    rules: {
      "pulse-backstop/complexity": ["error", 15],
      "pulse-backstop/max-lines": ["error", { max: 400, skipBlankLines: true, skipComments: true }],
    },
  },
  {
    files: strictFiles("growth", "shipped"),
    rules: STRICT_HOUSES.growth.shipped,
  },
  {
    files: strictFiles("growth", "tests"),
    rules: STRICT_HOUSES.growth.tests,
  },
  // i18n message catalogs are data, not code: no length budget.
  {
    files: ["packages/connectors/*/*/src/messages/*.sweep.ts"],
    rules: { "max-lines": "off", "pulse-backstop/max-lines": "off" },
  },
  // Pulse's building blocks (packages/core/blocks) keep pulse-ui's house rules (function
  // components, JSDoc) with the budgets of the code they came from, the VS Code webview's: the
  // domain budgets (`blocks` in STRICT_HOUSES; F101: they had complexity 10 and 300 lines alone, the
  // day's violations of the rest sit in their eslint-suppressions.json), and react-hooks'
  // recommended-latest with every rule an error, as the webview has it (pnpm lint fails on errors
  // only).
  {
    files: strictFiles("blocks", "shipped"),
    plugins: { "react-hooks": reactHooks },
    rules: {
      ...STRICT_HOUSES.blocks.shipped,
      ...Object.fromEntries(
        Object.keys(reactHooks.configs["recommended-latest"].rules).map((rule) => [rule, "error"]),
      ),
    },
  },
  {
    files: strictFiles("blocks", "tests"),
    rules: STRICT_HOUSES.blocks.tests,
  },
  // ── The CLI (apps/cli) ───────────────────────────────────────────────────
  // Brought along from the operate repository, where the CLI grew up: typescript-eslint's
  // strict and stylistic type-checked sets for every CLI file (src, scripts, test, the configs),
  // which set the type-safety rules and require-await (off in the global block above) at error,
  // and budgets stricter than the global ones: complexity 10 (global 15) and 300 effective
  // lines per file (global 400) for the shipped code and the scripts, plus depth, parameter,
  // nesting, function length and statement budgets. No `ignores` and no no-restricted-syntax
  // here: the tests get their own block below, and a no-restricted-syntax setting would REPLACE
  // the pattern gates. The CLI's workflow domain, @miragon/pulse-c7-core
  // (packages/connectors/c7/c7-core, the core of the Camunda 7 REST dialect family), keeps these
  // budgets, and so do the profile format and the transport the CLI bundles too,
  // @miragon/pulse-profile (packages/core/profile) and @miragon/pulse-http (packages/core/http):
  // the `cli` house of STRICT_PACKAGES.
  {
    files: strictFiles("cli", "shipped"),
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
    rules: {
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "no-console": "error",
      eqeqeq: ["error", "always"],
      "prefer-const": "error",
      ...STRICT_HOUSES.cli.shipped,
    },
  },
  // The CLI's tests (colocated *.test.ts, test/ with its fakes and the engine suites): the
  // global test budget of 400 effective lines, also for the tests and fakes outside src/ (the
  // global budget block reads apps/*/src only), and none of the per-function budgets; the
  // non-null assertion and the unsafe assignment/member access that fixtures need stay allowed.
  // The same for c7-core's, the profile format's and the transport's tests (the transport's
  // fakes under its test/ too). Their ./testing exports (fixtures, the fake port, the
  // conformance cases, the transport's loopback engine under src/testing/loopback) ship on npm
  // and keep the budgets of shipped code.
  {
    files: strictFiles("cli", "tests"),
    rules: {
      ...STRICT_HOUSES.cli.tests,
      "@typescript-eslint/no-non-null-assertion": "off",
      "@typescript-eslint/no-unsafe-assignment": "off",
      "@typescript-eslint/no-unsafe-member-access": "off",
    },
  },
  // The transport (packages/core/http) runs over the fetch it is handed, in Node, in the VS Code
  // extension host and wherever else fetch exists: its tsconfig types the web platform's globals
  // (lib DOM) and no Node, and this keeps out what only a browser has (HTTP_BROWSER_GLOBALS:
  // the window, the page, the browser's own requests and sockets, its dialogs and storage).
  {
    files: ["packages/core/http/src/**/*.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        ...HTTP_BROWSER_GLOBALS.map((name) => ({
          name,
          message: "The transport runs outside a browser: only fetch's globals.",
        })),
      ],
    },
  },
  // The CLI's build and catalog scripts report on the console.
  {
    files: ["apps/cli/scripts/**/*.ts"],
    rules: { "no-console": "off" },
  },
  // ── The repository's scripts (scripts/, .dependency-cruiser.cjs) ─────────
  // The gates, the repo guards and the local tooling (pnpm play, pnpm check) under scripts/, and
  // the dependency rules (F71, #688): plain JavaScript for Node, linted by `pnpm lint:scripts` from
  // the root. A file that says `// @ts-check` is type-checked by scripts/tsconfig.json
  // (`pnpm typecheck:scripts`), so no type-aware rule of typescript-eslint reads them. They report
  // on the console and drop a key by destructuring the rest. Their budgets are the domain
  // packages': complexity 10, depth 3, four parameters, three nested callbacks, 300 lines a file
  // and 60 a function, 20 statements, comments not counted (JSDoc types them); their tests the
  // domain packages' tests', complexity 15 and 400 lines a file. What broke a budget on the day
  // sits in the root eslint-suppressions.json, which `pnpm lint:scripts` and the pre-commit hook
  // read from the root and lint:ratchets lets only shrink.
  {
    files: REPO_SCRIPTS,
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
    rules: {
      "no-console": "off",
      "@typescript-eslint/no-unused-vars": ["error", { ignoreRestSiblings: true }],
      ...STRICT_HOUSES.scripts.shipped,
    },
  },
  {
    files: [".dependency-cruiser.cjs"],
    languageOptions: { sourceType: "commonjs" },
  },
  {
    files: strictFiles("scripts", "tests"),
    rules: STRICT_HOUSES.scripts.tests,
  },
  // ── The editor hosts (apps/vscode, apps/orca) and the runtime view they share ──
  {
    files: [`${EDITOR_TREES}/**/*.{ts,tsx}`, ...EDITOR_DOMAIN_FILES],
    extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
  },
  // The JS files keep the strict and stylistic rules that need no types. Only their rule
  // sets: the configs' eslint-recommended part switches core checks such as no-undef off,
  // which TypeScript does for TS files but nothing does for JS.
  {
    files: [`${EDITOR_TREES}/**/*.{js,mjs,cjs}`],
    extends: [
      tseslint.configs.strict.find(({ name }) => name === "typescript-eslint/strict"),
      tseslint.configs.stylistic.find(({ name }) => name === "typescript-eslint/stylistic"),
    ],
  },
  {
    files: [`${EDITOR_TREES}/**/*.{ts,tsx,js,mjs,cjs}`, ...EDITOR_DOMAIN_FILES],
    plugins: { "pulse-vscode": { rules: { "no-comments": vscodeNoComments } } },
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" },
    rules: {
      "pulse-vscode/no-comments": "error",
      complexity: ["error", 10],
      "max-depth": ["error", 3],
      "max-params": ["error", 4],
      "no-console": ["error", {}],
      eqeqeq: ["error", "always"],
      "@typescript-eslint/consistent-type-imports": "error",
      "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
      "@typescript-eslint/no-extraneous-class": ["error", { allowStaticOnly: true }],
    },
  },
  // The shipped code of the editors' houses (STRICT_PACKAGES: `editor` and `editor-domain`, the
  // runtime view's webview harness and the extension's smoke tests among it) keeps their budgets,
  // comment lines counted; complexity, depth and parameters the house rules' block above sets for
  // every file of theirs, tests and configs too.
  {
    files: [...strictFiles("editor", "shipped"), ...strictFiles("editor-domain", "shipped")],
    rules: { ...STRICT_HOUSES.editor.shipped },
  },
  {
    files: [
      `${EDITOR_TREES}/test/**/*.ts`,
      `${EDITOR_TREES}/test/**/*.test.tsx`,
      ...strictFiles("editor-domain", "tests"),
    ],
    rules: { "@typescript-eslint/no-non-null-assertion": "off" },
  },
  // The editor-domain packages' tests and config files keep the budgets their paths held before the
  // packages took them, as the CLI's and c7-core's have them: 300 effective lines for a config file
  // and a test support module, 400 for a test file.
  {
    files: [...strictFiles("editor-domain", "tests"), ...strictFiles("editor-domain", "configs")],
    rules: STRICT_HOUSES["editor-domain"].tests,
  },
  {
    files: strictFiles("editor-domain", "testFiles"),
    rules: { "max-lines": TEST_FILE_LINES },
  },
  {
    files: [...editorBoundaryProbes, ENGINE_CORE_PROBE],
    rules: { "pulse-vscode/no-comments": "off" },
  },
  {
    files: [`${EDITOR_TREES}/dev/**/*.{ts,tsx}`],
    rules: { "no-console": "off" },
  },
  {
    files: [`${EDITOR_TREES}/**/*.{js,mjs}`],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
    rules: { "no-console": "off" },
  },
  {
    files: [`${EDITOR_TREES}/**/*.cjs`],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: { ...globals.node, ...globals.mocha }, sourceType: "commonjs" },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  // Every layer of the runtime view is engine-neutral and keeps behaviour in classes (its ports
  // and its model reader, which reads a model in the vocabulary of the BPMN dialects the adapters
  // bring, take exactly this); the blocks of the core, the webview and the host kit below replace
  // it with their own unions.
  {
    files: [`${RUNTIME_VIEW}/src/**/*.ts`],
    rules: { "no-restricted-syntax": ["error", ...vscodeNeutralCode, ...vscodeModuleFunctionGate] },
  },
  // engine-core's src: its engine words and module functions, with the connector resource gate
  // of every family's package in the union (the block that set it is replaced here).
  {
    files: ENGINE_CORE.shipped,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...engineCoreNeutralCode,
        ...vscodeModuleFunctionGate,
        ...connectorResourceGate,
      ],
    },
  },
  // The board format's src: its engine words and module functions, and the date and number gates
  // it kept from the runtime view's core, whose problem texts both editors show: it writes its
  // counts in plain digits, never in a locale. No family's package, so no connector resource gate
  // in its union.
  {
    files: BOARD.shipped,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...boardNeutralCode,
        ...vscodeModuleFunctionGate,
        ...widgetDateGate,
        ...widgetNumberGate,
      ],
    },
  },
  // The migration plan format's src: its engine words and module functions, and the date and
  // number gates of the board format, whose rules it keeps: it writes its counts in plain digits,
  // never in a locale. No family's package, so no connector resource gate in its union.
  {
    files: MIGRATION_PLAN.shipped,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...migrationPlanNeutralCode,
        ...vscodeModuleFunctionGate,
        ...widgetDateGate,
        ...widgetNumberGate,
      ],
    },
  },
  // The screens' src: its engine words and module functions, and the date and number gates of the
  // board format, whose rules it keeps: a screen holds counts and times as data, never in a locale.
  // No family's package, so no connector resource gate in its union.
  {
    files: SCREENS.shipped,
    rules: {
      "no-restricted-syntax": [
        "error",
        ...screensNeutralCode,
        ...vscodeModuleFunctionGate,
        ...widgetDateGate,
        ...widgetNumberGate,
      ],
    },
  },
  // The branded id constructors are module functions by design: this block replaces the
  // package's selectors for the one file (flat config never merges a rule's options), the
  // resource gate kept in the union.
  {
    files: [`${ENGINE_CORE.dir}/src/model/ids.ts`],
    rules: {
      "no-restricted-syntax": ["error", ...engineCoreNeutralCode, ...connectorResourceGate],
    },
  },
  // A family's adapter and the c8 family's core are packages of a family: the connector resource
  // gate stays in their union.
  {
    files: [`${FAMILY_ADAPTERS}/src/**/*.ts`, ...C8_CORE.shipped],
    rules: {
      "no-restricted-syntax": ["error", ...vscodeModuleFunctionGate, ...connectorResourceGate],
    },
  },
  // The core and the webview format dates and numbers through pulse-ui's foundation
  // (`@miragon/pulse-ui/format`, behind TimeLabels, CountLabels and Labels): the date and number
  // gates of the widget trees join each block's union.
  {
    files: [`${RUNTIME_VIEW}/src/core/**/*.ts`],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...vscodeNeutralCode,
        ...vscodeModuleFunctionGate,
        ...widgetDateGate,
        ...widgetNumberGate,
      ],
    },
  },
  {
    files: [`${RUNTIME_VIEW}/src/webview/**/*.ts`],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...vscodeNeutralCode,
        ...vscodeHostColours,
        ...vscodeModuleFunctionGate,
        ...widgetDateGate,
        ...widgetNumberGate,
      ],
    },
  },
  {
    files: [`${RUNTIME_VIEW}/src/webview/**/*.tsx`],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...vscodeNeutralCode,
        ...vscodeHostColours,
        ...vscodeComponentFunctionGate,
        ...widgetDateGate,
        ...widgetNumberGate,
      ],
    },
  },
  {
    files: [
      "apps/vscode/src/host/**/*.ts",
      `${RUNTIME_VIEW}/src/host-kit/**/*.ts`,
      "apps/orca/src/**/*.ts",
    ],
    rules: {
      "no-restricted-syntax": ["error", ...vscodeHostEngineWords, ...vscodeModuleFunctionGate],
    },
  },
  {
    files: [
      "apps/vscode/src/host/composition-root.ts",
      `${RUNTIME_VIEW}/src/host-kit/connections/setup/**/*.ts`,
      "apps/orca/src/worker/composition-root.ts",
    ],
    rules: { "no-restricted-syntax": ["error", ...vscodeModuleFunctionGate] },
  },
  {
    files: ["apps/vscode/src/host/extension.ts", "apps/orca/src/worker/main.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...vscodeHostEngineWords, ...vscodeEntryFunctionGate],
    },
  },
  {
    files: [`${EDITOR_TREES}/src/**/*.{ts,tsx}`, ...strictFiles("editor-domain", "shipped")],
    rules: {
      "max-classes-per-file": ["error", 1],
      "@typescript-eslint/member-ordering": [
        "error",
        {
          default: [
            "signature",
            "field",
            "constructor",
            "public-method",
            "protected-method",
            "private-method",
          ],
        },
      ],
    },
  },
  // The webview and its tests follow react-hooks' recommended-latest, the React Compiler rules
  // included, as the plugin version the workspace pins defines them (D9's follow-up to the switch):
  // no ref read or written during render, no setState in an effect's body, a pure render, no
  // mutation of props, state or a hook's result, dependencies as written. Every rule of the set is
  // an error there, its three warnings (exhaustive-deps, incompatible-library, unsupported-syntax)
  // included, since pnpm lint fails on errors only. The rest of the editor trees renders nothing
  // with React, so the set stays off there.
  {
    files: [`${EDITOR_TREES}/**/*.{ts,tsx}`],
    plugins: { "react-hooks": reactHooks },
    rules: Object.fromEntries(
      Object.keys(reactHooks.configs["recommended-latest"].rules).map((rule) => [rule, "off"]),
    ),
  },
  {
    files: [`${RUNTIME_VIEW}/{src,test}/webview/**/*.{ts,tsx}`],
    plugins: { "react-hooks": reactHooks },
    rules: Object.fromEntries(
      Object.keys(reactHooks.configs["recommended-latest"].rules).map((rule) => [rule, "error"]),
    ),
  },
)
