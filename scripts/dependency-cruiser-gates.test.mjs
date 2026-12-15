import assert from "node:assert/strict"
import fs from "node:fs"
import { createRequire } from "node:module"
import os from "node:os"
import path from "node:path"
import { after, before, describe, it } from "node:test"
import { fileURLToPath } from "node:url"
import { cruise, format } from "dependency-cruiser"
import extractDepcruiseOptions from "dependency-cruiser/config-utl/extract-depcruise-options"
import extractTSConfig from "dependency-cruiser/config-utl/extract-ts-config"
import { CONNECTOR_ROLES } from "./check-package-naming.mjs"
import { APP_TEST_LEAVES, APP_TEST_SUITES } from "./dependency-cruiser-app-tests.mjs"
import { CLI_C8_LAYERS, CLI_C8_SUITES } from "./dependency-cruiser-cli-c8.mjs"

/**
 * Self-test of the dependency rules in .dependency-cruiser.cjs (a gate that has never been
 * red is decoration). It builds a pnpm-shaped fixture workspace under os.tmpdir() that holds
 * the apps and packages the rules are about, cruises it ONCE with the REAL
 * config over the paths of the pinned `pnpm lint:architecture`, `lint:architecture:cli` and
 * `lint:architecture:app-tests` commands (the last one's suite in dependency-cruiser-app-tests.mjs,
 * the CLI's c8 layers' in dependency-cruiser-cli-c8.mjs), and asserts the EXACT set of rules each
 * planted import trips. Exact, so an edge that only no-cross-package-deep-imports catches never
 * passes as "some violation".
 *
 * Every import is planted in all the shapes the header of .dependency-cruiser.cjs names:
 * a relative escape, a declared dependency resolved through the importer's own
 * node_modules symlink (the fixture links every workspace package into every importer, as
 * pnpm does for a declared dependency), and a bare specifier (any subpath, `vscode`).
 *
 * A new or changed rule adds its cases here: the last suite fails while a rule of the
 * config has no case that expects it.
 */

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const CONFIG = path.join(repoRoot, ".dependency-cruiser.cjs")

// The fixture workspace: directory -> package.json extras. Every package's `main` is its
// src/index.ts, so nothing needs a build, but engine-core's: its main is its build, as in the repo,
// so a dialect core's import of it resolves to the one shape family-core-is-a-leaf admits.
const SERVER = "apps/mcp-server"
const CLI = "apps/cli"
const EXT = "apps/vscode"
const ORCA = "apps/orca"
const WEB = "apps/web"
const RUNTIME_VIEW = "packages/core/runtime-view"
const C7_ADAPTER = "packages/connectors/c7/c7-adapter"
const C8_ADAPTER = "packages/connectors/c8/c8-adapter"
const SHELL = "packages/core/widget-shell"
const UI = "packages/core/ui"
const PROFILE = "packages/core/profile"
const BOARD = "packages/core/board"
const MIGRATION_PLAN = "packages/core/migration-plan"
const SCREENS = "packages/core/screens"
const BLOCKS = "packages/core/blocks"
const HTTP = "packages/core/http"
const ENGINE_CORE = "packages/connectors/engine/engine-core"
const C7 = "packages/connectors/c7/c7-core"
const C8 = "packages/connectors/c8/c8-core"
const C7_CLIENT = "packages/connectors/c7/c7-client"
const ENGINE_CONNECTOR = "packages/connectors/engine/engine-connector"
// No such family exists: a second family's client, connector and core prove the family rules
// key on the roles.
const BILLING_CLIENT = "packages/connectors/billing/billing-client"
const BILLING_CONNECTOR = "packages/connectors/billing/billing-connector"
const BILLING_CORE = "packages/connectors/billing/billing-core"
// No such package exists: a second family's adapter proves the adapter rules key on the role.
const BILLING_ADAPTER = "packages/connectors/billing/billing-adapter"

const WORKSPACE = {
  [SERVER]: { name: "@miragon/pulse-mcp-server", private: true },
  [CLI]: { name: "@miragon/pulse-cli" },
  [EXT]: { name: "pulse-cockpit", engines: { vscode: "^1.101.0" } },
  [ORCA]: { name: "@miragon/pulse-orca", private: true },
  [WEB]: { name: "@miragon/pulse-web", private: true },
  [RUNTIME_VIEW]: { name: "@miragon/pulse-runtime-view", private: true },
  [C7_ADAPTER]: { name: "@miragon/pulse-c7-adapter", private: true },
  [C8_ADAPTER]: { name: "@miragon/pulse-c8-adapter", private: true },
  [SHELL]: { name: "@miragon/pulse-widget-shell" },
  [UI]: { name: "@miragon/pulse-ui" },
  [PROFILE]: { name: "@miragon/pulse-profile" },
  [BOARD]: { name: "@miragon/pulse-board" },
  [MIGRATION_PLAN]: { name: "@miragon/pulse-migration-plan", private: true },
  [SCREENS]: { name: "@miragon/pulse-screens" },
  [BLOCKS]: { name: "@miragon/pulse-blocks" },
  [HTTP]: { name: "@miragon/pulse-http", main: "dist/index.js" },
  [ENGINE_CORE]: { name: "@miragon/pulse-engine-core", main: "dist/index.js" },
  [C7]: { name: "@miragon/pulse-c7-core" },
  [C8]: { name: "@miragon/pulse-c8-core", main: "dist/index.js" },
  [C7_CLIENT]: { name: "@miragon/pulse-c7-client" },
  [ENGINE_CONNECTOR]: { name: "@miragon/pulse-engine-connector" },
  [BILLING_CLIENT]: { name: "@miragon/pulse-billing-client" },
  [BILLING_CONNECTOR]: { name: "@miragon/pulse-billing-connector" },
  [BILLING_CORE]: { name: "@miragon/pulse-billing-core" },
  [BILLING_ADAPTER]: { name: "@miragon/pulse-billing-adapter", private: true },
}

// The links the fixture leaves out, importer directory -> package name: the billing core imports
// engine-core as a tree before its build does, bare and unresolved (shape 3), where c7-core's
// import resolves to the build (shape 2), so family-core-is-a-leaf meets both.
const UNLINKED = new Map([[BILLING_CORE, WORKSPACE[ENGINE_CORE].name]])

// Third-party stubs installed into every importer's own node_modules. `vscode` is left out
// on purpose: the extension host provides it at runtime, so it stays a bare specifier.
// `reactive`, `pulse-tools` and `@miragon/pulse-mcp-server-kit` prove the name patterns are
// anchored (the last is no app, only a package whose name starts like the server's).
const THIRD_PARTY = [
  "react",
  "react-dom",
  "lucide-react",
  "@tanstack/react-query",
  "@modelcontextprotocol/server",
  "@modelcontextprotocol/node",
  "@modelcontextprotocol/ext-apps",
  "@modelcontextprotocol/ext-apps-extra",
  "hono",
  "jose",
  "prom-client",
  "zod",
  "@hey-api/client-fetch",
  "preact",
  "bpmn-js",
  "diagram-js",
  "@miragon/modeler-shell",
  "commander",
  "vitest",
  "reactive",
  "pulse-tools",
  "@miragon/pulse-mcp-server-kit",
]

const PEERS = "connectors-are-peers"
const OWN_FAMILY = "connectors-own-their-family"
const SPANS = "engine-connector-spans-the-dialects"
const CLIENT_LEAF = "clients-are-leaves"
const CLIENT_USERS = "client-consumers"
const CORE = "core-is-foundation"
const UI_LEAF = "ui-is-a-leaf"
const UI_BPMN = "ui-bpmn-in-its-entry-alone"
const UI_BPMN_ROOT = "ui-bpmn-reaches-the-kit-by-its-root"
const UI_FOUNDATION = "ui-foundation-entries-import-nothing"
const SHELL_VIEWS = "widget-shell-views-browser-only"
const SHELL_HEADLESS = "widget-shell-server-headless"
const SHELL_PROTOCOL = "widget-shell-protocol-is-a-leaf"
const SHELL_CLAUDE = "widget-shell-claude-artifact-alone"
const EXT_APPS = "ext-apps-runtime-in-the-adapter"
const WIDGETS_BROWSER = "connector-widgets-are-browser-code"
const WIDGETS_SHARED_LIB = "connector-widgets-only-shared-lib"
const POINT_DOWN = "connector-data-and-lib-point-down"
const NO_APP = "packages-never-import-the-app"
const APP_APP = "apps-never-import-apps"
const HEADLESS = "cli-is-headless"
const WEB_PAGE = "web-is-a-page"
const WEB_SCREENS_TYPES = "web-names-screens-by-type"
const CORE_LEAF = "family-core-is-a-leaf"
const PROFILE_LEAF = "profile-is-a-leaf"
const PROFILE_USERS = "profile-consumers"
const BOARD_LEAF = "board-format-is-a-leaf"
const BOARD_USERS = "board-consumers"
const BOARD_BUILDER = "board-builder-builds-on-the-engine-contract"
const BOARD_BUILDER_USERS = "board-builder-consumers"
const BOARD_TESTS = "board-tests-build-on-the-engine-contract"
const MIGRATION_PLAN_LEAF = "migration-plan-is-a-leaf"
const MIGRATION_PLAN_USERS = "migration-plan-consumers"
const SCREENS_LEAF = "screens-format-is-a-leaf"
const SCREENS_BUILDER = "screens-builder-builds-on-the-engine-contract"
const SCREENS_TESTS = "screens-tests-build-on-the-engine-contract"
const SCREENS_USERS = "screens-format-consumers"
const SCREENS_BUILDER_USERS = "screens-builder-consumers"
const BLOCKS_LEAF = "blocks-are-building-blocks"
const BLOCKS_USERS = "blocks-consumers"
const VIEW_MODELS_BOARD = "connector-view-models-board-types-only"
const HTTP_LEAF = "http-is-a-leaf"
const HTTP_USERS = "http-consumers"
const HTTP_LOOPBACK = "http-loopback-only-its-sockets"
const SHELL_OAUTH_HTTP = "widget-shell-oauth-by-the-oauth-entry"
const SHELL_OAUTH_TYPES = "widget-shell-oauth-types-by-the-entries"
const ENGINE_CORE_USERS = "engine-core-consumers"
const CONNECTOR_CONTRACT = "engine-connector-contract-by-its-main-entry"
const C8_LAYER = "engine-connector-c8-core-in-its-engine-layer"
const C8_ENTRY = "engine-connector-c8-core-by-its-main-entry"
const CORE_USERS = "family-core-consumers"
const ADAPTER_FAMILY = "adapters-own-their-family"
const ADAPTER_TESTS = "adapter-tests-own-their-family"
const VIEW_USERS = "runtime-view-consumers"
const VIEW_ENGINE = "runtime-view-builds-on-the-engine-contract"
const ADAPTER_USERS = "adapter-consumers"
const HOSTS = "editor-hosts-reach-dialects-through-adapters"
const CLI_CORE_LAYERS = "cli-family-core-only-in-named-layers"
const CLI_RUNTIME = "cli-without-the-c7-runtime"
const NO_TESTING = "shipped-code-not-to-testing"
const DEEP = "no-cross-package-deep-imports"
const CIRCULAR = "no-circular"
const CLI_CYCLE = "cli-no-circular"
const CLI_DEPRECATED = "cli-no-deprecated-core"
const CLI_NOT_TEST = "cli-not-to-test"
const CLI_SRC_SCRIPTS = "cli-src-not-to-scripts-or-test"
const CLI_SUPPORT = "cli-test-support-only-from-tests"
const CLI_LAYER_BIN = "cli-command-layer-only-from-bin"
const CLI_COMMANDER = "cli-commander-only-in-command-layer"
const CLI_PURE = "cli-pure-layers-no-builtins"
const CLI_OPERATION_PATH = "cli-operation-only-path-builtin"
const CLI_DOCS = "cli-docs-only-catalog-errors-util"
const CLI_AUTH = "cli-auth-allowed-imports"
const CLI_CONFIG_AUTH = "cli-config-not-to-auth"
const CLI_LOGIN = "cli-interactive-login-only-from-auth-command"
const CLI_WORKFLOW_DEPS = "cli-workflow-not-to-cli-config-auth-bin"
const CLI_WORKFLOW_USERS = "cli-workflow-only-from-command-layer"
const CLI_API_ENGINE = "cli-api-only-workflow-engine"
const CLI_WORKFLOW_PORT = "cli-workflow-only-engine-port"
const CLI_PORT_TYPES = "cli-engine-port-types-only"
const CLI_API_ADAPTERS = "cli-api-only-from-adapters"
const CLI_API_API = "cli-api-not-to-other-api"
const CLI_ENGINES = "cli-engines-not-to-each-other"
const CLI_HTTP = "cli-http-not-to-config-cli-operation"
const CLI_GENERATED = "cli-generated-catalog-only-via-catalog-ts-or-adapters"
const CLI_OUTPUT = "cli-output-only-operation-result"
const CLI_OUTPUT_TYPES = "cli-output-operation-result-type-only"
const CLI_SCRIPTS = "cli-scripts-only-catalog-types-and-schema"

const CLI_SRC = `${CLI}/src/index.ts`
const SERVER_SRC = `${SERVER}/src/index.ts`
const EXT_SRC = `${EXT}/src/extension.ts`
const ORCA_SRC = `${ORCA}/src/worker/main.ts`
const WEB_SRC = `${WEB}/src/main.tsx`
const VIEW_SRC = `${RUNTIME_VIEW}/src/index.ts`
const ADAPTER_SRC = `${C7_ADAPTER}/src/index.ts`
const BILLING_ADAPTER_SRC = `${BILLING_ADAPTER}/src/index.ts`
const VIEW = "@miragon/pulse-runtime-view"
const ADAPTER = "@miragon/pulse-c7-adapter"
const C8_ADAPTER_SRC = `${C8_ADAPTER}/src/index.ts`
const C8_ADAPTER_NAME = "@miragon/pulse-c8-adapter"
const SHELL_SRC = `${SHELL}/src/index.ts`
const UI_SRC = `${UI}/src/index.ts`
const C7_SRC = `${C7}/src/index.ts`
const C7_CORE = "@miragon/pulse-c7-core"
const C8_SRC = `${C8}/src/index.ts`
const C8_CORE = "@miragon/pulse-c8-core"
const BILLING_CORE_NAME = "@miragon/pulse-billing-core"
const PROFILE_NAME = "@miragon/pulse-profile"
const PROFILE_SRC = `${PROFILE}/src/index.ts`
const BOARD_NAME = "@miragon/pulse-board"
const BOARD_SRC = `${BOARD}/src/index.ts`
const BOARD_BUILDER_SRC = `${BOARD}/src/builder/index.ts`
const MIGRATION_PLAN_NAME = "@miragon/pulse-migration-plan"
const MIGRATION_PLAN_SRC = `${MIGRATION_PLAN}/src/index.ts`
const SCREENS_NAME = "@miragon/pulse-screens"
const SCREENS_SRC = `${SCREENS}/src/index.ts`
const SCREENS_BUILDER_SRC = `${SCREENS}/src/builder/index.ts`
const BLOCKS_NAME = "@miragon/pulse-blocks"
const BLOCKS_SRC = `${BLOCKS}/src/index.ts`
const HTTP_NAME = "@miragon/pulse-http"
const HTTP_SRC = `${HTTP}/src/index.ts`
const ENGINE_CORE_NAME = "@miragon/pulse-engine-core"
const ENGINE_CORE_SRC = `${ENGINE_CORE}/src/index.ts`
const BILLING_CORE_SRC = `${BILLING_CORE}/src/index.ts`
const C7_CLIENT_SRC = `${C7_CLIENT}/src/index.ts`
// The hey-api SDK the config never follows (options.doNotFollow) and one file of it.
const GENERATED_SDK = `${C7_CLIENT}/src/generated/`
const GENERATED_CLIENT = `${GENERATED_SDK}client.gen.ts`
const ENGINE_CONNECTOR_SRC = `${ENGINE_CONNECTOR}/src/index.ts`
const BILLING_CONNECTOR_SRC = `${BILLING_CONNECTOR}/src/index.ts`

// Leaf modules the relative escapes point at. They import nothing, so no probe forms a cycle
// unless a case plants one on purpose.
const LEAVES = [
  `${WEB}/src/lib.ts`,
  `${SERVER}/src/target.ts`,
  `${SERVER}/src/lib.ts`,
  `${CLI}/src/target.ts`,
  `${CLI}/src/lib.ts`,
  `${CLI}/src/cli/target.ts`,
  `${CLI}/src/workflow/target.ts`,
  `${CLI}/src/workflow/engine.ts`,
  `${CLI}/src/api/rest/target.ts`,
  `${CLI}/src/api/other/target.ts`,
  `${CLI}/src/engines/b/target.ts`,
  `${CLI}/src/auth/target.ts`,
  `${CLI}/src/auth/oauth/login.ts`,
  `${CLI}/src/config/target.ts`,
  `${CLI}/src/catalog/target.ts`,
  `${CLI}/src/catalog/types.ts`,
  `${CLI}/src/operation/target.ts`,
  `${CLI}/src/operation/result.ts`,
  `${CLI}/src/output/target.ts`,
  `${CLI}/src/http/client.ts`,
  `${CLI}/src/http/mapping.ts`,
  `${CLI}/src/http/target.ts`,
  `${CLI}/src/http/types.ts`,
  `${CLI}/src/engine-port/target.ts`,
  `${CLI}/src/errors.ts`,
  `${CLI}/src/runtime.ts`,
  `${CLI}/src/a.test.ts`,
  `${CLI}/scripts/target.ts`,
  `${CLI}/test/support/fake.ts`,
  `${SHELL}/src/target.ts`,
  `${UI}/src/target.ts`,
  `${UI}/src/lib.ts`,
  `${UI}/src/bpmn/diagram.ts`,
  `${UI}/src/bpmn/marks.ts`,
  `${UI}/src/testing/glyphs.ts`,
  `${UI}/src/tones/situations.ts`,
  `${UI}/src/format/numbers.ts`,
  `${UI}/src/glossary/rules.ts`,
  `${UI}/src/glossary/catalog.ts`,
  `${C7}/src/target.ts`,
  `${C7}/src/lib.ts`,
  `${C7}/src/testing/fixture.ts`,
  `${C7}/src/runtime/json-view.ts`,
  `${C7}/dist/runtime/index.js`,
  `${C8}/src/target.ts`,
  `${C8}/dist/index.js`,
  `${C8}/dist/testing/index.js`,
  `${PROFILE}/src/target.ts`,
  `${PROFILE}/src/lib.ts`,
  `${BOARD}/src/target.ts`,
  `${BOARD}/src/format/lib.ts`,
  `${BOARD}/src/builder/lib.ts`,
  `${BOARD}/dist/builder/index.js`,
  `${MIGRATION_PLAN}/src/target.ts`,
  `${MIGRATION_PLAN}/src/format/lib.ts`,
  `${SCREENS}/src/target.ts`,
  `${SCREENS}/src/format/lib.ts`,
  `${SCREENS}/src/builder/lib.ts`,
  `${SCREENS}/dist/builder/index.js`,
  `${BLOCKS}/src/target.ts`,
  `${BLOCKS}/src/lib.ts`,
  `${HTTP}/src/target.ts`,
  `${HTTP}/src/lib.ts`,
  `${HTTP}/dist/index.js`,
  `${HTTP}/dist/oauth/index.js`,
  `${HTTP}/dist/oauth/token.js`,
  `${ENGINE_CORE}/src/target.ts`,
  `${ENGINE_CORE}/src/lib.ts`,
  `${ENGINE_CORE}/dist/index.js`,
  `${ENGINE_CORE}/dist/testing/index.js`,
  `${ENGINE_CORE}/dist/model/root-causes.js`,
  `${BILLING_CORE}/src/lib.ts`,
  `${BILLING_CORE}/src/a.test.ts`,
  `${C7_CLIENT}/src/target.ts`,
  `${C7_CLIENT}/src/lib.ts`,
  `${C7_CLIENT}/src/x-connector/y.ts`,
  `${C7_CLIENT}/src/generated/sdk.gen.ts`,
  `${ENGINE_CONNECTOR}/src/generated/catalog.ts`,
  `${SHELL}/src/composed-server.ts`,
  `${SHELL}/src/tool-registrar.ts`,
  `${SHELL}/src/ui/lib.ts`,
  `${SHELL}/src/ui/target.ts`,
  `${SHELL}/src/ui/claude-artifact/target.ts`,
  `${SHELL}/src/ui/claude-artifacts.ts`,
  `${SHELL}/dist/ui/claude-artifact/index.js`,
  `${SHELL}/src/protocol/tool-result.ts`,
  `${SHELL}/src/protocol/view-name.ts`,
  `${ENGINE_CONNECTOR}/src/tools/target.ts`,
  `${ENGINE_CONNECTOR}/src/data/target.ts`,
  `${ENGINE_CONNECTOR}/src/lib/engine/with-engine.ts`,
  `${ENGINE_CONNECTOR}/src/lib/mcp/toolsets.ts`,
  `${ENGINE_CONNECTOR}/src/lib/shared/environments.ts`,
  `${ENGINE_CONNECTOR}/src/lib/shared/task-completion.ts`,
  `${ENGINE_CONNECTOR}/src/lib/shared-server/target.ts`,
  `${ENGINE_CONNECTOR}/src/widget-tools/target.ts`,
  `${ENGINE_CONNECTOR}/src/widget-tools.ts`,
  `${ENGINE_CONNECTOR}/src/plugin.ts`,
  `${ENGINE_CONNECTOR}/src/module.ts`,
  `${ENGINE_CONNECTOR}/src/plugin-names.ts`,
  `${ENGINE_CONNECTOR}/src/feed-contracts.ts`,
  `${ENGINE_CONNECTOR}/src/instructions.ts`,
  `${ENGINE_CONNECTOR}/src/engine-provider.ts`,
  `${ENGINE_CONNECTOR}/src/providers/target.ts`,
  `${ENGINE_CONNECTOR}/src/view-models.ts`,
  `${ENGINE_CONNECTOR}/src/view-models.health.ts`,
  `${ENGINE_CONNECTOR}/src/tool-names.ts`,
  `${ENGINE_CONNECTOR}/src/messages/use-t.ts`,
  `${ENGINE_CONNECTOR}/src/widgets/lib/engine-action.ts`,
  `${BILLING_CONNECTOR}/src/tools/target.ts`,
  `${BILLING_CONNECTOR}/src/bpmn-names.ts`,
  `${BILLING_CONNECTOR}/src/instructions.ts`,
  `${BILLING_CONNECTOR}/src/summary.ts`,
  `${BILLING_CONNECTOR}/src/lib/engine/target.ts`,
  `${BILLING_CONNECTOR}/src/widget-tools.ts`,
  `${BILLING_CONNECTOR}/src/plugin.ts`,
  `${BILLING_CONNECTOR}/src/lib/shared/environments.ts`,
]
const JSON_LEAVES = [
  `${CLI}/src/generated/commands.json`,
  `${CLI}/src/generated/catalog.a.json`,
  `${PROFILE}/src/testing/fixtures.json`,
  `${MIGRATION_PLAN}/src/testing/fixtures.json`,
]

/**
 * One suite per rule: [importer, specifier, exact rules, form?]. `form` "type" plants an
 * `import type`, "dynamic" an `import()`, the default a side-effect `import`.
 */
const SUITES = [
  {
    rule: HEADLESS,
    title: "the CLI imports no workspace package but the ones it bundles, nor the MCP/UI stack",
    cases: [
      ...[
        "@miragon/pulse-widget-shell",
        "@miragon/pulse-widget-shell/server",
        "@miragon/pulse-engine-connector",
        "react",
        "react-dom/client",
        "lucide-react",
        "@tanstack/react-query",
        "@modelcontextprotocol/server",
        "@modelcontextprotocol/node",
        "@modelcontextprotocol/ext-apps/server",
        "@modelcontextprotocol/client",
        "hono",
        "hono/cors",
        "@hono/node-server",
        "jose",
        "prom-client",
        "zod",
        "@hey-api/client-fetch",
        "preact",
        "bpmn-js",
        "diagram-js",
        "@miragon/modeler-shell",
        "vscode",
      ].map((spec) => [CLI_SRC, spec, [HEADLESS]]),
      // A family's client is client-consumers' as well: no app imports one.
      ...[
        "@miragon/pulse-c7-client",
        "@miragon/pulse-c7-client/sdk",
        "@miragon/pulse-c7-client/routes",
      ].map((spec) => [CLI_SRC, spec, [HEADLESS, CLIENT_USERS]]),
      // The MCP Apps runtime is the host adapter's rule as well.
      ...["@modelcontextprotocol/ext-apps", "@modelcontextprotocol/ext-apps/react"].map((spec) => [
        CLI_SRC,
        spec,
        [HEADLESS, EXT_APPS],
      ]),
      // An app is the app rule's (apps-never-import-apps), not this one's.
      [CLI_SRC, "pulse-cockpit", [APP_APP]],
      [CLI_SRC, "@miragon/pulse-ui", [HEADLESS]],
      [
        `${CLI}/src/escape-package.ts`,
        "../../../packages/core/widget-shell/src/target.ts",
        [HEADLESS, DEEP],
      ],
      // Allowed: the CLI's own libraries and Node built-ins.
      [CLI_SRC, "commander", [CLI_COMMANDER]],
      [`${CLI}/src/cli/program.ts`, "commander", []],
      [CLI_SRC, "node:fs", []],
      [CLI_SRC, "./lib.ts", []],
      [CLI_SRC, "reactive", []],
      [CLI_SRC, "pulse-tools", []],
      // The exemption is anchored: a look-alike name and a relative escape stay violations.
      [`${CLI}/src/workflow/x.ts`, "@miragon/pulse-c7-corex", [HEADLESS]],
      [
        `${CLI}/src/workflow/escape-core.ts`,
        "../../../../packages/connectors/c7/c7-core/src/target.ts",
        [HEADLESS, DEEP],
      ],
      // It names the cores the CLI bundles: another family's core stays a violation, and so do a
      // look-alike of the c8 family's core and a relative escape into its tree.
      [`${CLI}/src/workflow/other-core.ts`, BILLING_CORE_NAME, [HEADLESS]],
      [`${CLI}/src/api/camunda8-rest/x.ts`, `${C8_CORE}x`, [HEADLESS]],
      [
        `${CLI}/src/api/camunda8-rest/escape-core.ts`,
        "../../../../../packages/connectors/c8/c8-core/src/target.ts",
        [HEADLESS, DEEP],
      ],
      // The profile format is bundled too (CLI_BUNDLES): its name is exempt, anchored, and its
      // tree is not (profile-consumers decides where in the CLI it is read).
      [`${CLI}/src/config/profile-x.ts`, "@miragon/pulse-profilex", [HEADLESS]],
      [
        `${CLI}/src/config/escape-profile.ts`,
        "../../../../packages/core/profile/src/target.ts",
        [HEADLESS, DEEP],
      ],
      // So is the transport (CLI_BUNDLES): its name is exempt, anchored, and its tree is not
      // (http-consumers decides where in the CLI it is used).
      [`${CLI}/src/http/http-x.ts`, "@miragon/pulse-httpx", [HEADLESS]],
      [
        `${CLI}/src/http/escape-http.ts`,
        "../../../../packages/core/http/src/target.ts",
        [HEADLESS, DEEP],
      ],
      // And the migration plan format (CLI_BUNDLES): its name is exempt, anchored, and its tree
      // is not (migration-plan-consumers decides where in the CLI it is read).
      [`${CLI}/src/workflow/plan-x.ts`, `${MIGRATION_PLAN_NAME}x`, [HEADLESS]],
      [
        `${CLI}/src/workflow/escape-plan.ts`,
        "../../../../packages/core/migration-plan/src/target.ts",
        [HEADLESS, DEEP],
      ],
    ],
  },
  {
    rule: WEB_PAGE,
    title: "the web app's page imports the kit, the view half of the view runtime and the views",
    cases: [
      // What a page is made of, each by its entry.
      ...[
        "react",
        "react-dom/client",
        "lucide-react",
        "@miragon/pulse-ui",
        "@miragon/pulse-ui/bpmn",
        "@miragon/pulse-ui/theme.css",
        "@miragon/pulse-widget-shell/widgets",
        "@miragon/pulse-engine-connector/widgets",
        // Its own screens compose the blocks over a screen's JSON form (D10).
        BLOCKS_NAME,
        "./lib.ts",
      ].map((spec) => [WEB_SRC, spec, []]),
      [`${WEB}/src/screens/engine/feed.ts`, SCREENS_NAME, [], "type"],
      // Nothing of a server, no other entry and no other library.
      ...[
        "@miragon/pulse-widget-shell",
        "@miragon/pulse-widget-shell/server",
        "@miragon/pulse-engine-connector",
        "@miragon/pulse-ui/format",
        "@miragon/pulse-ui/globals.css",
        "@miragon/pulse-ui/bpmn-x",
        "@miragon/pulse-ui-x",
        "@tanstack/react-query",
        "@modelcontextprotocol/server",
        "hono",
        "zod",
        "bpmn-js",
        "node:fs",
      ].map((spec) => [WEB_SRC, spec, [WEB_PAGE]]),
      // The rules of what the page would reach fire beside it.
      [WEB_SRC, "@miragon/pulse-ui/testing", [NO_TESTING, WEB_PAGE]],
      [WEB_SRC, "@miragon/pulse-widget-shell/testing", [NO_TESTING, WEB_PAGE]],
      [WEB_SRC, "@modelcontextprotocol/ext-apps", [EXT_APPS, WEB_PAGE]],
      [WEB_SRC, HTTP_NAME, [HTTP_USERS, WEB_PAGE]],
      // A screen's builder, the engine contract and another entry of the blocks or the screens
      // never reach the page: the server builds a screen, the page renders its JSON form.
      [WEB_SRC, `${BLOCKS_NAME}/board`, [WEB_PAGE]],
      [WEB_SRC, `${SCREENS_NAME}/testing`, [NO_TESTING, WEB_PAGE, WEB_SCREENS_TYPES]],
      [WEB_SRC, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS, WEB_PAGE]],
      [WEB_SRC, "@miragon/pulse-c7-client", [CLIENT_USERS, WEB_PAGE]],
      [WEB_SRC, "@miragon/pulse-mcp-server", [APP_APP, WEB_PAGE]],
      [`${WEB}/src/escape.ts`, "../../../packages/core/ui/src/target.ts", [DEEP, WEB_PAGE]],
      [`${WEB}/src/escape-app.ts`, "../../mcp-server/src/target.ts", [APP_APP, DEEP, WEB_PAGE]],
      // Its tests import what they test with.
      [`${WEB}/src/page.test.tsx`, "@miragon/pulse-ui/testing", []],
      [`${WEB}/src/page.test.tsx`, "@miragon/pulse-widget-shell/server", []],
    ],
  },
  {
    rule: WEB_SCREENS_TYPES,
    title: "the web app names the screens' JSON forms by type alone, the blocks apply their rules",
    cases: [
      // A value of the format (a rule, its sums) is the blocks' to apply, never the page's own.
      [`${WEB}/src/screens/engine/filter.ts`, SCREENS_NAME, [WEB_SCREENS_TYPES]],
      [`${WEB}/src/screens/start/sums.ts`, SCREENS_NAME, [WEB_SCREENS_TYPES]],
      [
        `${WEB}/src/escape-screens.ts`,
        "../../../packages/core/screens/src/target.ts",
        [WEB_PAGE, WEB_SCREENS_TYPES, DEEP],
      ],
      // Allowed: a type, and its tests' values.
      [`${WEB}/src/screens/engine/rows.ts`, SCREENS_NAME, [], "type"],
      [`${WEB}/src/screens/engine/screen.test.tsx`, SCREENS_NAME, []],
      [`${WEB}/src/screens/engine/world.test.tsx`, `${SCREENS_NAME}/testing`, []],
    ],
  },
  {
    rule: PROFILE_LEAF,
    title:
      "the profile format imports only its own modules: no package, no npm module, no built-in",
    cases: [
      // Not even a sibling of packages/core: core-is-foundation lets the others import one.
      [PROFILE_SRC, "@miragon/pulse-ui", [PROFILE_LEAF]],
      [PROFILE_SRC, "@miragon/pulse-widget-shell/server", [PROFILE_LEAF]],
      [PROFILE_SRC, C7_CORE, [CORE, PROFILE_LEAF]],
      [PROFILE_SRC, "@miragon/pulse-c7-client", [CORE, PROFILE_LEAF, CLIENT_USERS]],
      [PROFILE_SRC, "@miragon/pulse-cli", [NO_APP, PROFILE_LEAF]],
      ...["zod", "react", "commander", "reactive", "node:fs"].map((spec) => [
        PROFILE_SRC,
        spec,
        [PROFILE_LEAF],
      ]),
      [`${PROFILE}/src/url.ts`, "url", [PROFILE_LEAF]],
      [`${PROFILE}/src/escape.ts`, "../../ui/src/target.ts", [PROFILE_LEAF, DEEP]],
      // The shipped ./testing export is no test file: it loads its fixtures as JSON, no vitest.
      [`${PROFILE}/src/testing/index.ts`, "vitest", [PROFILE_LEAF]],
      [`${PROFILE}/src/testing/fixtures.ts`, "./fixtures.json", []],
      [`${PROFILE}/src/testing/types.ts`, "../lib.ts", []],
      [`${PROFILE}/src/parse.ts`, "./lib.ts", []],
      [`${PROFILE}/src/a.test.ts`, "vitest", []],
    ],
  },
  {
    rule: PROFILE_USERS,
    title: "the profile format is read where a surface reads its profiles, and in tests",
    cases: [
      [SERVER_SRC, PROFILE_NAME, [PROFILE_USERS]],
      [SHELL_SRC, PROFILE_NAME, [PROFILE_USERS]],
      [UI_SRC, PROFILE_NAME, [UI_LEAF, PROFILE_USERS]],
      [C7_SRC, PROFILE_NAME, [CORE_LEAF, PROFILE_USERS]],
      [C7_CLIENT_SRC, PROFILE_NAME, [CLIENT_LEAF, PROFILE_USERS]],
      [ENGINE_CONNECTOR_SRC, PROFILE_NAME, [PROFILE_USERS]],
      [
        `${ENGINE_CONNECTOR}/src/widgets/profile.ts`,
        PROFILE_NAME,
        [WIDGETS_BROWSER, PROFILE_USERS],
      ],
      [`${ENGINE_CONNECTOR}/src/tools/profile.ts`, PROFILE_NAME, [PROFILE_USERS]],
      // The readers are named files: a look-alike or a deeper module.ts is none.
      [`${ENGINE_CONNECTOR}/src/engine-profiles-x.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${ENGINE_CONNECTOR}/src/lib/engine/module.ts`, PROFILE_NAME, [PROFILE_USERS]],
      // Another family's module reads no engine profiles.
      [`${BILLING_CONNECTOR}/src/engine-profiles.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${CLI}/src/workflow/profile.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${CLI}/src/configx/profile.ts`, PROFILE_NAME, [PROFILE_USERS]],
      // The editor hosts parse their project files in the runtime view's host kit, never
      // themselves: their own connections read no profile.
      [`${EXT}/src/host/connections/profile.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${ORCA}/src/worker/profile.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${RUNTIME_VIEW}/src/core/profile.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${RUNTIME_VIEW}/src/host-kit/panels/profile.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [ADAPTER_SRC, PROFILE_NAME, [ADAPTER_FAMILY, PROFILE_USERS]],
      [
        `${SERVER}/src/escape-profile.ts`,
        "../../../packages/core/profile/src/target.ts",
        [PROFILE_USERS, DEEP],
      ],
      // Unresolved subpaths (shape 3: dependency-cruiser reads no exports map).
      [`${SHELL}/src/profile-sub.ts`, `${PROFILE_NAME}/sub`, [PROFILE_USERS]],
      // widget-shell reads the rules of this machine in its two URL rule files and the secret
      // header rule in its request log, nowhere else.
      [`${SHELL}/src/web/settings.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${SHELL}/src/oauth-shared-x.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${SHELL}/src/request-log-x.ts`, PROFILE_NAME, [PROFILE_USERS]],
      [`${SERVER}/src/profile-testing.ts`, `${PROFILE_NAME}/testing`, [PROFILE_USERS, NO_TESTING]],
      // A reader's shipped code reaches no ./testing entry either.
      [`${CLI}/src/config/fixtures.ts`, `${PROFILE_NAME}/testing`, [NO_TESTING]],
      // Allowed: the readers, and tests anywhere.
      [`${CLI}/src/config/profiles.ts`, PROFILE_NAME, []],
      [`${RUNTIME_VIEW}/src/host-kit/connections/profiles.ts`, PROFILE_NAME, []],
      [`${RUNTIME_VIEW}/test/host-kit/fixtures.test.ts`, `${PROFILE_NAME}/testing`, []],
      [`${ENGINE_CONNECTOR}/src/engine-profiles.ts`, PROFILE_NAME, []],
      [`${ENGINE_CONNECTOR}/src/engine-profile-auth.ts`, PROFILE_NAME, []],
      [`${ENGINE_CONNECTOR}/src/engine-profile-words.ts`, PROFILE_NAME, []],
      [`${ENGINE_CONNECTOR}/src/module.test.ts`, `${PROFILE_NAME}/testing`, []],
      [`${SHELL}/src/profile.test.ts`, PROFILE_NAME, []],
      [`${SHELL}/src/oauth-shared.ts`, PROFILE_NAME, []],
      [`${SHELL}/src/http-edge.ts`, PROFILE_NAME, []],
      [`${SHELL}/src/request-log.ts`, PROFILE_NAME, []],
      [`${CLI}/test/support/profiles.ts`, `${PROFILE_NAME}/testing`, []],
    ],
  },
  {
    rule: BOARD_LEAF,
    title: "the board format imports only its own modules: no package, no npm module, no built-in",
    cases: [
      // Not even a sibling of packages/core: core-is-foundation lets the others import one.
      [BOARD_SRC, "@miragon/pulse-ui", [BOARD_LEAF]],
      [BOARD_SRC, PROFILE_NAME, [BOARD_LEAF, PROFILE_USERS]],
      [BOARD_SRC, ENGINE_CORE_NAME, [BOARD_LEAF, CORE, ENGINE_CORE_USERS]],
      [BOARD_SRC, C7_CORE, [CORE, BOARD_LEAF]],
      [BOARD_SRC, "@miragon/pulse-cli", [NO_APP, BOARD_LEAF]],
      ...["zod", "react", "reactive", "node:fs"].map((spec) => [BOARD_SRC, spec, [BOARD_LEAF]]),
      [`${BOARD}/src/format/escape.ts`, "../../../ui/src/target.ts", [BOARD_LEAF, DEEP]],
      // The format never reaches its builder: the main entry, the format and ./testing stay free
      // of the engine contract the builder reads.
      [`${BOARD}/src/format/builds.ts`, "../builder/lib.ts", [BOARD_LEAF]],
      [`${BOARD}/src/builds.ts`, "./builder/lib.ts", [BOARD_LEAF]],
      [`${BOARD}/src/testing/builds.ts`, "../builder/lib.ts", [BOARD_LEAF]],
      [`${BOARD}/src/format/parser.ts`, "./lib.ts", []],
      [`${BOARD}/src/entry.ts`, "./format/lib.ts", []],
      [`${BOARD}/src/a.test.ts`, "vitest", []],
    ],
  },
  {
    rule: BOARD_BUILDER,
    title:
      "the board builder imports its own modules, the format and engine-core's main entry: no " +
      "other package, no npm module, no built-in",
    cases: [
      [BOARD_BUILDER_SRC, `${ENGINE_CORE_NAME}/testing`, [BOARD_BUILDER, NO_TESTING]],
      [`${BOARD}/src/builder/model.ts`, `${ENGINE_CORE_NAME}/model`, [BOARD_BUILDER]],
      [
        `${BOARD}/src/builder/escape.ts`,
        "../../../../connectors/engine/engine-core/src/target.ts",
        [BOARD_BUILDER, DEEP],
      ],
      [
        `${BOARD}/src/builder/escape-build.ts`,
        "../../../../connectors/engine/engine-core/dist/index.js",
        [BOARD_BUILDER, DEEP],
      ],
      [BOARD_BUILDER_SRC, C7_CORE, [BOARD_BUILDER]],
      [BOARD_BUILDER_SRC, "@miragon/pulse-c7-client", [BOARD_BUILDER, CLIENT_USERS]],
      [BOARD_BUILDER_SRC, "@miragon/pulse-ui", [BOARD_BUILDER]],
      [BOARD_BUILDER_SRC, PROFILE_NAME, [BOARD_BUILDER, PROFILE_USERS]],
      ...["zod", "react", "reactive", "node:fs"].map((spec) => [
        BOARD_BUILDER_SRC,
        spec,
        [BOARD_BUILDER],
      ]),
      [`${BOARD}/src/builder/escape-ui.ts`, "../../../ui/src/target.ts", [BOARD_BUILDER, DEEP]],
      // Allowed: engine-core's main entry, the format, its own modules, and in its tests vitest
      // and the kit (the package's test tree reads engine-core like the runtime view's).
      [BOARD_BUILDER_SRC, ENGINE_CORE_NAME, []],
      [`${BOARD}/src/builder/reads.ts`, ENGINE_CORE_NAME, [], "type"],
      [`${BOARD}/src/builder/tiles.ts`, "../format/lib.ts", []],
      [`${BOARD}/src/builder/builder.ts`, "./lib.ts", []],
      [`${BOARD}/src/builder/a.test.ts`, "vitest", []],
      [`${BOARD}/test/builder/support/world.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${BOARD}/test/builder/tiles.test.ts`, ENGINE_CORE_NAME, []],
    ],
  },
  {
    rule: BOARD_TESTS,
    title:
      "the board package's tests read the engine contract: engine-core by its entries, no other " +
      "family's package",
    cases: [
      // Its test tree, a test file or a support module, and the builder's own test files.
      [`${BOARD}/test/builder/support/probe.ts`, C7_CORE, [BOARD_TESTS]],
      [`${BOARD}/test/builder/probe.test.ts`, C7_CORE, [BOARD_TESTS]],
      [`${BOARD}/test/format/routes.test.ts`, `${C7_CORE}/routes`, [BOARD_TESTS]],
      [`${BOARD}/src/builder/probe.test.ts`, C7_CORE, [BOARD_TESTS]],
      [`${BOARD}/test/builder/support/module.ts`, "@miragon/pulse-engine-connector", [BOARD_TESTS]],
      [`${BOARD}/test/builder/client.test.ts`, "@miragon/pulse-c7-client", [BOARD_TESTS]],
      [`${BOARD}/test/builder/adapter.test.ts`, ADAPTER, [ADAPTER_USERS, BOARD_TESTS]],
      [`${BOARD}/test/builder/billing.test.ts`, BILLING_CORE_NAME, [BOARD_TESTS]],
      [
        `${BOARD}/test/builder/escape-c7.test.ts`,
        "../../../../connectors/c7/c7-core/src/target.ts",
        [BOARD_TESTS, DEEP],
      ],
      // Not engine-core by path either: its package entries only.
      [
        `${BOARD}/test/builder/support/escape.ts`,
        "../../../../../connectors/engine/engine-core/src/target.ts",
        [BOARD_TESTS, DEEP],
      ],
      // Allowed: engine-core's main entry and its kit, the package's own modules, the runner.
      [`${BOARD}/test/builder/support/fake.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${BOARD}/test/builder/reads.test.ts`, ENGINE_CORE_NAME, []],
      [`${BOARD}/src/builder/kit.test.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${BOARD}/test/builder/own.test.ts`, "../../src/builder/lib.ts", []],
      [`${BOARD}/test/format/runner.test.ts`, "vitest", []],
    ],
  },
  {
    rule: BOARD_USERS,
    title: "the board format is read where a surface reads its board files, and in tests",
    cases: [
      [SERVER_SRC, BOARD_NAME, [BOARD_USERS]],
      [SHELL_SRC, BOARD_NAME, [BOARD_USERS]],
      [UI_SRC, BOARD_NAME, [UI_LEAF, BOARD_USERS]],
      [PROFILE_SRC, BOARD_NAME, [PROFILE_LEAF, BOARD_USERS]],
      [C7_SRC, BOARD_NAME, [CORE_LEAF, BOARD_USERS]],
      [CLI_SRC, BOARD_NAME, [HEADLESS, BOARD_USERS]],
      // The engine connector reads board files in its board layers alone: not its root, widgets,
      // shared lib, tools or widget tools, nor a look-alike of a board layer.
      [ENGINE_CONNECTOR_SRC, BOARD_NAME, [BOARD_USERS]],
      [`${ENGINE_CONNECTOR}/src/widgets/board.ts`, BOARD_NAME, [WIDGETS_BROWSER, BOARD_USERS]],
      [`${ENGINE_CONNECTOR}/src/lib/shared/board.ts`, BOARD_NAME, [WIDGETS_BROWSER, BOARD_USERS]],
      [`${ENGINE_CONNECTOR}/src/tools/board.ts`, BOARD_NAME, [BOARD_USERS]],
      [`${ENGINE_CONNECTOR}/src/widget-tools/board.ts`, BOARD_NAME, [BOARD_USERS]],
      [`${ENGINE_CONNECTOR}/src/engine-boards-x.ts`, BOARD_NAME, [BOARD_USERS]],
      [`${ENGINE_CONNECTOR}/src/data-x/board.ts`, BOARD_NAME, [BOARD_USERS]],
      [`${BILLING_CONNECTOR}/src/data/board.ts`, BOARD_NAME, [BOARD_USERS]],
      // An adapter's src reads none (adapter-tests-own-their-family admits it in its tests).
      [ADAPTER_SRC, BOARD_NAME, [ADAPTER_FAMILY, BOARD_USERS]],
      // Of the runtime view only its core reads board files.
      [`${RUNTIME_VIEW}/src/host-kit/board.ts`, BOARD_NAME, [BOARD_USERS]],
      [`${RUNTIME_VIEW}/src/webview/board.ts`, BOARD_NAME, [BOARD_USERS]],
      [`${RUNTIME_VIEW}/src/ports/board.ts`, BOARD_NAME, [BOARD_USERS]],
      [`${RUNTIME_VIEW}/src/corex/board.ts`, BOARD_NAME, [BOARD_USERS]],
      [
        `${SERVER}/src/escape-board.ts`,
        "../../../packages/core/board/src/target.ts",
        [BOARD_USERS, DEEP],
      ],
      // An unresolved subpath (shape 3: dependency-cruiser reads no exports map).
      [`${SHELL}/src/board-sub.ts`, `${BOARD_NAME}/sub`, [BOARD_USERS]],
      // Allowed: the runtime view's core, the editor hosts' src, the engine connector's board
      // layers (its view models by type, connector-view-models-board-types-only), and tests
      // anywhere.
      [`${RUNTIME_VIEW}/src/core/boards/board-panel.ts`, BOARD_NAME, []],
      [EXT_SRC, BOARD_NAME, []],
      [ORCA_SRC, BOARD_NAME, []],
      [`${ENGINE_CONNECTOR}/src/engine-boards.ts`, BOARD_NAME, []],
      [`${ENGINE_CONNECTOR}/src/board-files.ts`, BOARD_NAME, []],
      [`${ENGINE_CONNECTOR}/src/data/board-data.ts`, BOARD_NAME, []],
      [`${ENGINE_CONNECTOR}/src/view-models.types.ts`, BOARD_NAME, [], "type"],
      [`${RUNTIME_VIEW}/test/core/board.test.ts`, BOARD_NAME, []],
      [`${RUNTIME_VIEW}/test/core/support/board.ts`, BOARD_NAME, []],
      [`${SHELL}/test/support/board.ts`, BOARD_NAME, []],
      [`${SHELL}/src/board.test.ts`, BOARD_NAME, []],
    ],
  },
  {
    rule: MIGRATION_PLAN_LEAF,
    title:
      "the migration plan format imports only its own modules: no package, no npm module, no built-in",
    cases: [
      [MIGRATION_PLAN_SRC, "@miragon/pulse-ui", [MIGRATION_PLAN_LEAF]],
      [MIGRATION_PLAN_SRC, BOARD_NAME, [MIGRATION_PLAN_LEAF, BOARD_USERS]],
      [MIGRATION_PLAN_SRC, PROFILE_NAME, [MIGRATION_PLAN_LEAF, PROFILE_USERS]],
      [MIGRATION_PLAN_SRC, ENGINE_CORE_NAME, [MIGRATION_PLAN_LEAF, CORE, ENGINE_CORE_USERS]],
      [MIGRATION_PLAN_SRC, C7_CORE, [CORE, MIGRATION_PLAN_LEAF]],
      [MIGRATION_PLAN_SRC, "@miragon/pulse-cli", [NO_APP, MIGRATION_PLAN_LEAF]],
      ...["zod", "ajv", "reactive", "node:fs"].map((spec) => [
        MIGRATION_PLAN_SRC,
        spec,
        [MIGRATION_PLAN_LEAF],
      ]),
      [
        `${MIGRATION_PLAN}/src/format/escape.ts`,
        "../../../ui/src/target.ts",
        [MIGRATION_PLAN_LEAF, DEEP],
      ],
      // The shipped ./testing export is no test file: it loads its fixtures as JSON, no vitest.
      [`${MIGRATION_PLAN}/src/testing/index.ts`, "vitest", [MIGRATION_PLAN_LEAF]],
      [`${MIGRATION_PLAN}/src/testing/fixtures.ts`, "./fixtures.json", []],
      [`${MIGRATION_PLAN}/src/testing/types.ts`, "../format/lib.ts", []],
      [`${MIGRATION_PLAN}/src/format/parser.ts`, "./lib.ts", []],
      [`${MIGRATION_PLAN}/src/a.test.ts`, "vitest", []],
      [`${MIGRATION_PLAN}/test/format/schema.test.ts`, "ajv", []],
    ],
  },
  {
    rule: MIGRATION_PLAN_USERS,
    title:
      "the migration plan format is read where the CLI writes a plan file and the preview reads one",
    cases: [
      // Of the CLI only the workflow commands write a plan file: not its root, command layer or
      // config, nor a look-alike of the workflow layer.
      [CLI_SRC, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [`${CLI}/src/cli/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [`${CLI}/src/config/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [`${CLI}/src/workflowx/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      // Of the runtime view only the preview reads a plan file: not its other core layers, the
      // webview or the host kit.
      [`${RUNTIME_VIEW}/src/core/views/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [`${RUNTIME_VIEW}/src/core/plansx/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [`${RUNTIME_VIEW}/src/webview/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [`${RUNTIME_VIEW}/src/host-kit/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      // The editor hosts hand the preview the file's text and read no plan themselves.
      [`${EXT}/src/host/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [`${ORCA}/src/worker/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [`${ENGINE_CONNECTOR}/src/data/plan.ts`, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [SERVER_SRC, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [SHELL_SRC, MIGRATION_PLAN_NAME, [MIGRATION_PLAN_USERS]],
      [ADAPTER_SRC, MIGRATION_PLAN_NAME, [ADAPTER_FAMILY, MIGRATION_PLAN_USERS]],
      [
        `${SERVER}/src/escape-plan.ts`,
        "../../../packages/core/migration-plan/src/target.ts",
        [MIGRATION_PLAN_USERS, DEEP],
      ],
      // A reader's shipped code reaches no ./testing entry either.
      [`${CLI}/src/workflow/plan-fixtures.ts`, `${MIGRATION_PLAN_NAME}/testing`, [NO_TESTING]],
      // Allowed: the readers, and tests anywhere.
      [`${CLI}/src/workflow/plan.ts`, MIGRATION_PLAN_NAME, []],
      [`${RUNTIME_VIEW}/src/core/plans/plan.ts`, MIGRATION_PLAN_NAME, []],
      [`${CLI}/src/workflow/plan.test.ts`, `${MIGRATION_PLAN_NAME}/testing`, []],
      [`${CLI}/test/support/plan.ts`, MIGRATION_PLAN_NAME, []],
      [`${RUNTIME_VIEW}/test/core/plan.test.ts`, `${MIGRATION_PLAN_NAME}/testing`, []],
    ],
  },
  {
    rule: SCREENS_LEAF,
    title:
      "the screens' format imports only its own modules: no package, no npm module, no built-in",
    cases: [
      // Not even a sibling of packages/core: core-is-foundation lets the others import one.
      [SCREENS_SRC, "@miragon/pulse-ui", [SCREENS_LEAF]],
      [SCREENS_SRC, BOARD_NAME, [SCREENS_LEAF, BOARD_USERS]],
      [SCREENS_SRC, ENGINE_CORE_NAME, [SCREENS_LEAF, CORE, ENGINE_CORE_USERS]],
      [SCREENS_SRC, C7_CORE, [CORE, SCREENS_LEAF]],
      [SCREENS_SRC, "@miragon/pulse-cli", [NO_APP, SCREENS_LEAF]],
      ...["zod", "react", "reactive", "node:fs"].map((spec) => [SCREENS_SRC, spec, [SCREENS_LEAF]]),
      [`${SCREENS}/src/format/escape.ts`, "../../../ui/src/target.ts", [SCREENS_LEAF, DEEP]],
      // The format never reaches its builder: the main entry, the format and ./testing stay free
      // of the engine contract the builder reads.
      [`${SCREENS}/src/format/builds.ts`, "../builder/lib.ts", [SCREENS_LEAF]],
      [`${SCREENS}/src/builds.ts`, "./builder/lib.ts", [SCREENS_LEAF]],
      [`${SCREENS}/src/testing/builds.ts`, "../builder/lib.ts", [SCREENS_LEAF]],
      [`${SCREENS}/src/testing/figures.ts`, "../format/lib.ts", []],
      [`${SCREENS}/src/format/filter.ts`, "./lib.ts", []],
      [`${SCREENS}/src/entry.ts`, "./format/lib.ts", []],
      [`${SCREENS}/src/a.test.ts`, "vitest", []],
    ],
  },
  {
    rule: SCREENS_BUILDER,
    title:
      "the screens' builder imports its own modules, the format, engine-core's main entry and the " +
      "board builder's entry: no other package, no npm module, no built-in",
    cases: [
      [SCREENS_BUILDER_SRC, `${ENGINE_CORE_NAME}/testing`, [SCREENS_BUILDER, NO_TESTING]],
      [`${SCREENS}/src/builder/model.ts`, `${ENGINE_CORE_NAME}/model`, [SCREENS_BUILDER]],
      [
        `${SCREENS}/src/builder/escape.ts`,
        "../../../../connectors/engine/engine-core/src/target.ts",
        [SCREENS_BUILDER, DEEP],
      ],
      [
        `${SCREENS}/src/builder/escape-build.ts`,
        "../../../../connectors/engine/engine-core/dist/index.js",
        [SCREENS_BUILDER, DEEP],
      ],
      [SCREENS_BUILDER_SRC, C7_CORE, [SCREENS_BUILDER]],
      [SCREENS_BUILDER_SRC, "@miragon/pulse-c7-client", [SCREENS_BUILDER, CLIENT_USERS]],
      [SCREENS_BUILDER_SRC, "@miragon/pulse-ui", [SCREENS_BUILDER]],
      [SCREENS_BUILDER_SRC, PROFILE_NAME, [SCREENS_BUILDER, PROFILE_USERS]],
      [SCREENS_BUILDER_SRC, BOARD_NAME, [SCREENS_BUILDER, BOARD_USERS]],
      // Of the board package only the builder's entry: never its ./testing, a subpath of the
      // builder or a file of its tree.
      [SCREENS_BUILDER_SRC, `${BOARD_NAME}/testing`, [SCREENS_BUILDER, BOARD_USERS, NO_TESTING]],
      [`${SCREENS}/src/builder/shapes.ts`, `${BOARD_NAME}/builder/shapes`, [SCREENS_BUILDER]],
      [
        `${SCREENS}/src/builder/escape-board.ts`,
        "../../../board/src/builder/lib.ts",
        [SCREENS_BUILDER, DEEP],
      ],
      ...["zod", "react", "reactive", "node:fs"].map((spec) => [
        SCREENS_BUILDER_SRC,
        spec,
        [SCREENS_BUILDER],
      ]),
      [`${SCREENS}/src/builder/escape-ui.ts`, "../../../ui/src/target.ts", [SCREENS_BUILDER, DEEP]],
      // Allowed: engine-core's main entry, the board builder's entry (the instance screen's
      // markers roll up onto collapsed sub-processes with its CollapsedShapes), the format, its own
      // modules, and in its tests vitest and the kit (the package's test tree reads engine-core
      // like the board package's).
      [SCREENS_BUILDER_SRC, ENGINE_CORE_NAME, []],
      [`${SCREENS}/src/builder/instance-markers.ts`, `${BOARD_NAME}/builder`, []],
      [`${SCREENS}/src/builder/reads.ts`, ENGINE_CORE_NAME, [], "type"],
      [`${SCREENS}/src/builder/engine-screen.ts`, "../format/lib.ts", []],
      [`${SCREENS}/src/builder/json.ts`, "./lib.ts", []],
      [`${SCREENS}/src/builder/a.test.ts`, "vitest", []],
      [`${SCREENS}/test/builder/support/world.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${SCREENS}/test/builder/screen.test.ts`, ENGINE_CORE_NAME, []],
    ],
  },
  {
    rule: SCREENS_TESTS,
    title:
      "the screens package's tests read the engine contract: engine-core by its entries, no " +
      "other family's package",
    cases: [
      // Its test tree, a test file or a support module, and the builder's own test files.
      [`${SCREENS}/test/builder/support/probe.ts`, C7_CORE, [SCREENS_TESTS]],
      [`${SCREENS}/test/builder/probe.test.ts`, `${C7_CORE}/testing`, [SCREENS_TESTS]],
      [`${SCREENS}/test/format/routes.test.ts`, `${C7_CORE}/routes`, [SCREENS_TESTS]],
      [`${SCREENS}/src/builder/probe.test.ts`, C7_CORE, [SCREENS_TESTS]],
      [
        `${SCREENS}/test/builder/support/module.ts`,
        "@miragon/pulse-engine-connector",
        [SCREENS_TESTS],
      ],
      [`${SCREENS}/test/builder/client.test.ts`, "@miragon/pulse-c7-client", [SCREENS_TESTS]],
      [`${SCREENS}/test/builder/adapter.test.ts`, ADAPTER, [ADAPTER_USERS, SCREENS_TESTS]],
      [`${SCREENS}/test/builder/billing.test.ts`, BILLING_CORE_NAME, [SCREENS_TESTS]],
      [
        `${SCREENS}/test/builder/escape-c7.test.ts`,
        "../../../../connectors/c7/c7-core/src/target.ts",
        [SCREENS_TESTS, DEEP],
      ],
      // Not engine-core by path either: its package entries only.
      [
        `${SCREENS}/test/builder/support/escape.ts`,
        "../../../../../connectors/engine/engine-core/src/target.ts",
        [SCREENS_TESTS, DEEP],
      ],
      // Allowed: engine-core's main entry and its kit, the package's own modules, the runner.
      [`${SCREENS}/test/builder/support/fake.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${SCREENS}/test/builder/reads.test.ts`, ENGINE_CORE_NAME, []],
      [`${SCREENS}/src/builder/kit.test.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${SCREENS}/test/builder/own.test.ts`, "../../src/builder/lib.ts", []],
      [`${SCREENS}/test/format/runner.test.ts`, "vitest", []],
    ],
  },
  {
    rule: SCREENS_USERS,
    title: "the screens' format is read where a surface builds a shared screen, and in tests",
    cases: [
      [SERVER_SRC, SCREENS_NAME, [SCREENS_USERS]],
      [SHELL_SRC, SCREENS_NAME, [SCREENS_USERS]],
      [`${SHELL}/src/ui/screen.ts`, SCREENS_NAME, [SHELL_VIEWS, SCREENS_USERS]],
      [UI_SRC, SCREENS_NAME, [UI_LEAF, SCREENS_USERS]],
      [BOARD_SRC, SCREENS_NAME, [BOARD_LEAF, SCREENS_USERS]],
      [PROFILE_SRC, SCREENS_NAME, [PROFILE_LEAF, SCREENS_USERS]],
      [C7_SRC, SCREENS_NAME, [CORE_LEAF, SCREENS_USERS]],
      [CLI_SRC, SCREENS_NAME, [HEADLESS, SCREENS_USERS]],
      [EXT_SRC, SCREENS_NAME, [SCREENS_USERS]],
      [ORCA_SRC, SCREENS_NAME, [SCREENS_USERS]],
      // The web app names a screen's JSON form, by type alone (web-names-screens-by-type).
      [WEB_SRC, SCREENS_NAME, [], "type"],
      [`${WEB}/src/screens/engine/list.ts`, SCREENS_NAME, [WEB_SCREENS_TYPES]],
      // Of the engine connector only its data builders build a screen: not its root, widgets,
      // shared lib, view models, tools or widget tools, nor a look-alike of its data folder.
      [ENGINE_CONNECTOR_SRC, SCREENS_NAME, [SCREENS_USERS]],
      [`${ENGINE_CONNECTOR}/src/widgets/screen.ts`, SCREENS_NAME, [WIDGETS_BROWSER, SCREENS_USERS]],
      [
        `${ENGINE_CONNECTOR}/src/lib/shared/screen.ts`,
        SCREENS_NAME,
        [WIDGETS_BROWSER, SCREENS_USERS],
      ],
      [`${ENGINE_CONNECTOR}/src/view-models.screens.ts`, SCREENS_NAME, [SCREENS_USERS], "type"],
      [`${ENGINE_CONNECTOR}/src/tools/screen.ts`, SCREENS_NAME, [SCREENS_USERS]],
      [`${ENGINE_CONNECTOR}/src/widget-tools/screen.ts`, SCREENS_NAME, [SCREENS_USERS]],
      [`${ENGINE_CONNECTOR}/src/data-x/screen.ts`, SCREENS_NAME, [SCREENS_USERS]],
      [`${BILLING_CONNECTOR}/src/data/screen.ts`, SCREENS_NAME, [SCREENS_USERS]],
      // An adapter's src builds none (adapter-tests-own-their-family admits it in its tests).
      [ADAPTER_SRC, SCREENS_NAME, [ADAPTER_FAMILY, SCREENS_USERS]],
      // Of the runtime view only its core, never its protocol's neighbours outside the core.
      [`${RUNTIME_VIEW}/src/host-kit/screen.ts`, SCREENS_NAME, [SCREENS_USERS]],
      [`${RUNTIME_VIEW}/src/webview/screen.ts`, SCREENS_NAME, [SCREENS_USERS], "type"],
      [`${RUNTIME_VIEW}/src/ports/screen.ts`, SCREENS_NAME, [SCREENS_USERS]],
      [`${RUNTIME_VIEW}/src/corex/screen.ts`, SCREENS_NAME, [SCREENS_USERS]],
      [
        `${SERVER}/src/escape-screens.ts`,
        "../../../packages/core/screens/src/target.ts",
        [SCREENS_USERS, DEEP],
      ],
      // An unresolved subpath (shape 3: dependency-cruiser reads no exports map).
      [`${SHELL}/src/screens-sub.ts`, `${SCREENS_NAME}/sub`, [SCREENS_USERS]],
      // The readers this rule admits take the main entry only: ./testing ships the recorded
      // worlds, which shipped code never imports.
      [`${ENGINE_CONNECTOR}/src/data/screens/world.ts`, `${SCREENS_NAME}/testing`, [NO_TESTING]],
      [`${RUNTIME_VIEW}/src/core/views/world.ts`, `${SCREENS_NAME}/testing`, [NO_TESTING]],
      // The blocks take the format by its main entry alone: its recorded screens ship in
      // ./testing, which shipped code never imports.
      [`${BLOCKS}/src/screens/world.ts`, `${SCREENS_NAME}/testing`, [BLOCKS_LEAF, NO_TESTING]],
      // Allowed: the runtime view's core, the engine connector's data builders (shape 2 too),
      // the building blocks, which render a screen's JSON form and filter in the browser, and
      // tests anywhere.
      [`${BLOCKS}/src/screens/table.ts`, SCREENS_NAME, [], "type"],
      [`${BLOCKS}/src/screens/list.ts`, SCREENS_NAME, []],
      [`${RUNTIME_VIEW}/src/core/views/engine-view-builder.ts`, SCREENS_NAME, []],
      [`${ENGINE_CONNECTOR}/src/data/screens/engine.ts`, SCREENS_NAME, []],
      [`${ENGINE_CONNECTOR}/src/data/screens/types.ts`, SCREENS_NAME, [], "type"],
      [`${RUNTIME_VIEW}/test/core/screen.test.ts`, `${SCREENS_NAME}/testing`, []],
      [`${C7_ADAPTER}/test/screen.test.ts`, SCREENS_NAME, []],
      [`${SHELL}/test/support/screen.ts`, SCREENS_NAME, []],
      [`${SHELL}/src/screen.test.ts`, SCREENS_NAME, []],
    ],
  },
  {
    rule: SCREENS_BUILDER_USERS,
    title: "the screens' builder is imported where a surface builds a shared screen, and in tests",
    cases: [
      // The editor hosts and the surfaces that render a screen build none.
      [EXT_SRC, `${SCREENS_NAME}/builder`, [SCREENS_BUILDER_USERS]],
      [ORCA_SRC, `${SCREENS_NAME}/builder`, [SCREENS_BUILDER_USERS]],
      [
        `${BLOCKS}/src/screens/table.ts`,
        `${SCREENS_NAME}/builder`,
        [BLOCKS_LEAF, SCREENS_BUILDER_USERS],
      ],
      [WEB_SRC, `${SCREENS_NAME}/builder`, [WEB_PAGE, SCREENS_BUILDER_USERS, WEB_SCREENS_TYPES]],
      // Shape 2: resolved through the importer's node_modules to the build.
      [
        `${EXT}/src/host/built.ts`,
        `${SCREENS_NAME}/dist/builder/index.js`,
        [SCREENS_BUILDER_USERS],
      ],
      [
        `${EXT}/src/host/escape-screens.ts`,
        "../../../../packages/core/screens/src/builder/lib.ts",
        [SCREENS_BUILDER_USERS, DEEP],
      ],
      // The engine connector builds a screen in its data builders alone: not its root, its view
      // models (not even by type), its widgets or its tools.
      [ENGINE_CONNECTOR_SRC, `${SCREENS_NAME}/builder`, [SCREENS_BUILDER_USERS]],
      [
        `${ENGINE_CONNECTOR}/src/view-models.screens.ts`,
        `${SCREENS_NAME}/dist/builder/index.js`,
        [SCREENS_BUILDER_USERS],
        "type",
      ],
      [
        `${ENGINE_CONNECTOR}/src/widgets/screen.ts`,
        `${SCREENS_NAME}/builder`,
        [WIDGETS_BROWSER, SCREENS_BUILDER_USERS],
      ],
      [
        `${ENGINE_CONNECTOR}/src/tools/screen.ts`,
        `${SCREENS_NAME}/builder`,
        [SCREENS_BUILDER_USERS],
      ],
      [SERVER_SRC, `${SCREENS_NAME}/builder`, [SCREENS_BUILDER_USERS]],
      [SHELL_SRC, `${SCREENS_NAME}/builder`, [SCREENS_BUILDER_USERS]],
      [
        `${SERVER}/src/escape-screens-builder.ts`,
        "../../../packages/core/screens/src/builder/lib.ts",
        [SCREENS_BUILDER_USERS, DEEP],
      ],
      [
        `${C7_ADAPTER}/src/screen.ts`,
        `${SCREENS_NAME}/builder`,
        [ADAPTER_FAMILY, SCREENS_BUILDER_USERS],
      ],
      // Of the runtime view only its core builds a screen.
      [
        `${RUNTIME_VIEW}/src/host-kit/screen.ts`,
        `${SCREENS_NAME}/builder`,
        [SCREENS_BUILDER_USERS],
      ],
      [`${RUNTIME_VIEW}/src/webview/screen.ts`, `${SCREENS_NAME}/builder`, [SCREENS_BUILDER_USERS]],
      // Allowed: the runtime view's core, the engine connector's data builders, and tests
      // anywhere.
      [`${RUNTIME_VIEW}/src/core/views/engine-view-builder.ts`, `${SCREENS_NAME}/builder`, []],
      [`${ENGINE_CONNECTOR}/src/data/screens/engine.ts`, `${SCREENS_NAME}/builder`, []],
      [`${RUNTIME_VIEW}/test/core/engine-panel.test.ts`, `${SCREENS_NAME}/builder`, []],
      [`${C7_ADAPTER}/test/support/screens.ts`, `${SCREENS_NAME}/builder`, []],
      [`${EXT}/src/host/screen.test.ts`, `${SCREENS_NAME}/builder`, []],
    ],
  },
  {
    rule: BLOCKS_LEAF,
    title:
      "the building blocks import React, Lucide, pulse-ui's root, /format and /tones and the main entries of the board format and the screens",
    cases: [
      // A host's view runtime, a family, the engine contract, the builder, another subpath.
      [BLOCKS_SRC, "@miragon/pulse-widget-shell/widgets", [BLOCKS_LEAF]],
      [BLOCKS_SRC, "@modelcontextprotocol/ext-apps", [BLOCKS_LEAF, EXT_APPS]],
      [BLOCKS_SRC, ENGINE_CORE_NAME, [BLOCKS_LEAF, CORE, ENGINE_CORE_USERS]],
      [BLOCKS_SRC, C7_CORE, [CORE, BLOCKS_LEAF]],
      [BLOCKS_SRC, `${BOARD_NAME}/builder`, [BLOCKS_LEAF, BOARD_BUILDER_USERS]],
      [BLOCKS_SRC, `${BOARD_NAME}/testing`, [BLOCKS_LEAF, NO_TESTING]],
      [BLOCKS_SRC, "@miragon/pulse-ui/testing", [BLOCKS_LEAF, NO_TESTING]],
      [BLOCKS_SRC, "@miragon/pulse-ui/kit", [BLOCKS_LEAF]],
      [BLOCKS_SRC, PROFILE_NAME, [BLOCKS_LEAF, PROFILE_USERS]],
      [BLOCKS_SRC, "@miragon/pulse-cli", [NO_APP, BLOCKS_LEAF]],
      ...["zod", "@tanstack/react-query", "bpmn-js", "reactive", "node:fs"].map((spec) => [
        BLOCKS_SRC,
        spec,
        [BLOCKS_LEAF],
      ]),
      [`${BLOCKS}/src/escape.ts`, "../../ui/src/target.ts", [BLOCKS_LEAF, DEEP]],
      [`${BLOCKS}/src/board/escape.ts`, "../../../board/src/target.ts", [BLOCKS_LEAF, DEEP]],
      // The screens' format only: never its builder, its fixtures, a subpath or its tree.
      [
        `${BLOCKS}/src/screens/table.ts`,
        `${SCREENS_NAME}/dist/builder/index.js`,
        [BLOCKS_LEAF, SCREENS_BUILDER_USERS],
      ],
      [`${BLOCKS}/src/screens/table.ts`, `${SCREENS_NAME}/testing`, [BLOCKS_LEAF, NO_TESTING]],
      [`${BLOCKS}/src/screens/table.ts`, `${SCREENS_NAME}/sub`, [BLOCKS_LEAF]],
      [`${BLOCKS}/src/screens/escape.ts`, "../../../screens/src/target.ts", [BLOCKS_LEAF, DEEP]],
      // Allowed: React, Lucide, the kit's root and its two framework-free entries, the main
      // entries of the board format and the screens, its own modules; its tests import what they
      // need.
      ...["react", "react-dom", "lucide-react", "@miragon/pulse-ui"].map((spec) => [
        `${BLOCKS}/src/board/tile.ts`,
        spec,
        [],
      ]),
      [`${BLOCKS}/src/board/words.ts`, "@miragon/pulse-ui/format", []],
      [`${BLOCKS}/src/board/tones.ts`, "@miragon/pulse-ui/tones", []],
      [`${BLOCKS}/src/board/tile.ts`, BOARD_NAME, [], "type"],
      [`${BLOCKS}/src/screens/process-list.ts`, SCREENS_NAME, []],
      [`${BLOCKS}/src/screens/slots.ts`, SCREENS_NAME, [], "type"],
      [`${BLOCKS}/src/board/grid.ts`, "../lib.ts", []],
      [`${BLOCKS}/src/board/tile.test.ts`, "vitest", []],
      [`${BLOCKS}/src/board/words.test.ts`, `${BOARD_NAME}/testing`, []],
      [`${BLOCKS}/src/screens/table.test.tsx`, `${SCREENS_NAME}/testing`, []],
      [`${BLOCKS}/src/brand-gates.test.ts`, "@miragon/pulse-ui/testing", []],
    ],
  },
  {
    rule: BLOCKS_USERS,
    title: "the building blocks are rendered where a surface shows them, and in tests",
    cases: [
      [SERVER_SRC, BLOCKS_NAME, [BLOCKS_USERS]],
      [SHELL_SRC, BLOCKS_NAME, [BLOCKS_USERS]],
      [`${SHELL}/src/ui/board.ts`, BLOCKS_NAME, [SHELL_VIEWS, BLOCKS_USERS]],
      [UI_SRC, BLOCKS_NAME, [UI_LEAF, BLOCKS_USERS]],
      [BOARD_SRC, BLOCKS_NAME, [BOARD_LEAF, BLOCKS_USERS]],
      [CLI_SRC, BLOCKS_NAME, [HEADLESS, BLOCKS_USERS]],
      [EXT_SRC, BLOCKS_NAME, [BLOCKS_USERS]],
      [ORCA_SRC, BLOCKS_NAME, [BLOCKS_USERS]],
      // Of the engine connector only its widgets render them (the cockpit's board route): not its
      // data builders, tools or the lib folder the widgets share with the server.
      [`${ENGINE_CONNECTOR}/src/data/board.ts`, BLOCKS_NAME, [BLOCKS_USERS]],
      [`${ENGINE_CONNECTOR}/src/tools/board.ts`, BLOCKS_NAME, [BLOCKS_USERS]],
      [`${ENGINE_CONNECTOR}/src/lib/shared/board.ts`, BLOCKS_NAME, [BLOCKS_USERS]],
      [`${ENGINE_CONNECTOR}/src/widget-tools/board.ts`, BLOCKS_NAME, [BLOCKS_USERS]],
      // Of the runtime view only its webview renders them.
      [`${RUNTIME_VIEW}/src/core/board.ts`, BLOCKS_NAME, [BLOCKS_USERS]],
      [`${RUNTIME_VIEW}/src/host-kit/board.ts`, BLOCKS_NAME, [BLOCKS_USERS]],
      [`${RUNTIME_VIEW}/src/webviewx/board.ts`, BLOCKS_NAME, [BLOCKS_USERS]],
      [
        `${SERVER}/src/escape-blocks.ts`,
        "../../../packages/core/blocks/src/target.ts",
        [BLOCKS_USERS, DEEP],
      ],
      // An unresolved subpath (shape 3: dependency-cruiser reads no exports map).
      [`${SHELL}/src/blocks-sub.ts`, `${BLOCKS_NAME}/board`, [BLOCKS_USERS]],
      // Allowed: the runtime view's webview, the engine connector's widgets (shape 2 too), the
      // web app's src (its screens), and tests anywhere.
      [`${WEB}/src/screens/slots.tsx`, BLOCKS_NAME, [], "type"],
      [`${WEB}/src/screens/engine/screen.tsx`, BLOCKS_NAME, []],
      [`${RUNTIME_VIEW}/src/webview/screens/board.ts`, BLOCKS_NAME, []],
      [`${ENGINE_CONNECTOR}/src/widgets/board/board-view.tsx`, BLOCKS_NAME, []],
      [`${ENGINE_CONNECTOR}/src/widgets/board/built.tsx`, `${BLOCKS_NAME}/dist/index.js`, []],
      [`${RUNTIME_VIEW}/test/webview/board.test.ts`, BLOCKS_NAME, []],
      [`${ENGINE_CONNECTOR}/src/data/board.test.ts`, BLOCKS_NAME, []],
      [`${SHELL}/test/support/blocks.ts`, BLOCKS_NAME, []],
    ],
  },
  {
    rule: BOARD_BUILDER_USERS,
    title: "the board builder is imported where a surface builds a board's numbers, and in tests",
    cases: [
      // The editor hosts read board files; the runtime view builds their numbers.
      [EXT_SRC, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      [ORCA_SRC, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      // Shape 2: resolved through the importer's node_modules to the build.
      [`${EXT}/src/host/built.ts`, `${BOARD_NAME}/dist/builder/index.js`, [BOARD_BUILDER_USERS]],
      [
        `${EXT}/src/host/escape-builder.ts`,
        "../../../../packages/core/board/src/builder/lib.ts",
        [BOARD_BUILDER_USERS, DEEP],
      ],
      // The engine connector builds a board's numbers in its data builders alone: not its root,
      // its board files' reader, its view models (not even by type) or its widgets.
      [ENGINE_CONNECTOR_SRC, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      [`${ENGINE_CONNECTOR}/src/engine-boards.ts`, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      // Shape 2, resolved to the build, so the type import reads as one.
      [
        `${ENGINE_CONNECTOR}/src/view-models.board.ts`,
        `${BOARD_NAME}/dist/builder/index.js`,
        [BOARD_BUILDER_USERS],
        "type",
      ],
      [
        `${ENGINE_CONNECTOR}/src/widgets/builder.ts`,
        `${BOARD_NAME}/builder`,
        [WIDGETS_BROWSER, BOARD_BUILDER_USERS],
      ],
      [`${ENGINE_CONNECTOR}/src/tools/builder.ts`, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      [SERVER_SRC, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      [SHELL_SRC, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      [
        `${SERVER}/src/escape-builder.ts`,
        "../../../packages/core/board/src/builder/lib.ts",
        [BOARD_BUILDER_USERS, DEEP],
      ],
      // Of the runtime view only its core builds a board's numbers.
      [`${RUNTIME_VIEW}/src/host-kit/builder.ts`, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      [`${RUNTIME_VIEW}/src/webview/builder.ts`, `${BOARD_NAME}/builder`, [BOARD_BUILDER_USERS]],
      // The screens' format stays a leaf: only their builder rolls a screen's markers up.
      [
        `${SCREENS}/src/format/shapes.ts`,
        `${BOARD_NAME}/builder`,
        [SCREENS_LEAF, BOARD_BUILDER_USERS],
      ],
      // Allowed: the runtime view's core (the board panel, the views that draw the roll-up), the
      // screens' builder (the instance screen's markers), and tests anywhere.
      [`${SCREENS}/src/builder/markers.ts`, `${BOARD_NAME}/builder`, []],
      [`${RUNTIME_VIEW}/src/core/boards/board-panel.ts`, `${BOARD_NAME}/builder`, []],
      [`${RUNTIME_VIEW}/src/core/views/element-badges.ts`, `${BOARD_NAME}/builder`, [], "type"],
      [`${ENGINE_CONNECTOR}/src/data/board-data.ts`, `${BOARD_NAME}/builder`, []],
      [`${RUNTIME_VIEW}/test/core/board-views.test.ts`, `${BOARD_NAME}/builder`, []],
      [`${RUNTIME_VIEW}/test/core/support/builder.ts`, `${BOARD_NAME}/builder`, []],
      [`${EXT}/src/host/builder.test.ts`, `${BOARD_NAME}/builder`, []],
    ],
  },
  {
    rule: VIEW_MODELS_BOARD,
    title: "the engine connector's view models name a built board's JSON form by type only",
    cases: [
      [`${ENGINE_CONNECTOR}/src/view-models.board.ts`, BOARD_NAME, [VIEW_MODELS_BOARD]],
      [
        `${ENGINE_CONNECTOR}/src/view-models.cockpit.ts`,
        BOARD_NAME,
        [VIEW_MODELS_BOARD],
        "dynamic",
      ],
      [
        `${ENGINE_CONNECTOR}/src/view-models.board.ts`,
        "../../../../core/board/src/target.ts",
        [VIEW_MODELS_BOARD, DEEP],
      ],
      // Allowed: the board format's types, from any of the view models.
      [`${ENGINE_CONNECTOR}/src/view-models.flow.ts`, BOARD_NAME, [], "type"],
      // Another module of the connector answers to board-consumers.
      [`${ENGINE_CONNECTOR}/src/view-models-board/x.ts`, BOARD_NAME, [BOARD_USERS], "type"],
    ],
  },
  {
    rule: HTTP_LEAF,
    title: "the transport imports only its own modules: no package, no npm module, no built-in",
    cases: [
      // Not even a sibling of packages/core: core-is-foundation lets the others import one.
      [HTTP_SRC, "@miragon/pulse-ui", [HTTP_LEAF]],
      [HTTP_SRC, "@miragon/pulse-widget-shell/server", [HTTP_LEAF]],
      [HTTP_SRC, PROFILE_NAME, [HTTP_LEAF, PROFILE_USERS]],
      [HTTP_SRC, C7_CORE, [CORE, HTTP_LEAF]],
      [HTTP_SRC, "@miragon/pulse-c7-client", [CORE, HTTP_LEAF, CLIENT_USERS]],
      [HTTP_SRC, "@miragon/pulse-cli", [NO_APP, HTTP_LEAF]],
      // No HTTP library under the injected fetch, no token verifier, no schema, no UI.
      ...["undici", "jose", "zod", "react", "reactive", "node:http"].map((spec) => [
        HTTP_SRC,
        spec,
        [HTTP_LEAF],
      ]),
      [`${HTTP}/src/url.ts`, "url", [HTTP_LEAF]],
      [`${HTTP}/src/escape.ts`, "../../ui/src/target.ts", [HTTP_LEAF, DEEP]],
      // The shipped ./testing export is no test file: its conformance cases are data, no vitest.
      [`${HTTP}/src/testing/index.ts`, "vitest", [HTTP_LEAF]],
      [`${HTTP}/src/testing/cases.ts`, "../lib.ts", []],
      [`${HTTP}/src/http.ts`, "./lib.ts", []],
      [`${HTTP}/src/a.test.ts`, "vitest", []],
      // Its Node sockets live in the loopback engine alone, and no other testing module gets them.
      [`${HTTP}/src/testing/parts.ts`, "node:http", [HTTP_LEAF]],
      [`${HTTP}/src/testing/loopback/server.ts`, "node:http", []],
      // No other module of the package reaches the loopback engine, so neither the ./testing
      // entry nor the transport itself takes its sockets in.
      [`${HTTP}/src/testing/index.ts`, "./loopback/index.ts", [HTTP_LEAF]],
      [`${HTTP}/src/http.ts`, "./testing/loopback/index.ts", [HTTP_LEAF, NO_TESTING]],
      [`${HTTP}/src/testing/loopback/index.ts`, "./server.ts", []],
    ],
  },
  {
    rule: HTTP_LOOPBACK,
    title: "the loopback engine of the conformance cases imports its sockets and nothing else",
    cases: [
      [`${HTTP}/src/testing/loopback/plain.ts`, "node:http", []],
      [`${HTTP}/src/testing/loopback/tls.ts`, "node:https", []],
      [`${HTTP}/src/testing/loopback/certificate.ts`, "node:crypto", []],
      [`${HTTP}/src/testing/loopback/types.ts`, "../../lib.ts", []],
      [`${HTTP}/src/testing/loopback/files.ts`, "node:fs", [HTTP_LOOPBACK]],
      [`${HTTP}/src/testing/loopback/spawn.ts`, "node:child_process", [HTTP_LOOPBACK]],
      [`${HTTP}/src/testing/loopback/agent.ts`, "undici", [HTTP_LOOPBACK]],
      [`${HTTP}/src/testing/loopback/ui.ts`, "@miragon/pulse-ui", [HTTP_LOOPBACK]],
      [
        `${HTTP}/src/testing/loopback/escape.ts`,
        "../../../../ui/src/target.ts",
        [HTTP_LOOPBACK, DEEP],
      ],
      // A wiring's test runs the cases against it; shipped code never reaches it.
      [`${ENGINE_CONNECTOR}/src/lib/engine/cases.test.ts`, `${HTTP_NAME}/testing/loopback`, []],
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/cases.ts`,
        `${HTTP_NAME}/testing/loopback`,
        [NO_TESTING],
      ],
    ],
  },
  {
    rule: HTTP_USERS,
    title: "the transport is used where a surface sends its engine requests, and in tests",
    cases: [
      [SERVER_SRC, HTTP_NAME, [HTTP_USERS]],
      [SHELL_SRC, HTTP_NAME, [HTTP_USERS]],
      [UI_SRC, HTTP_NAME, [UI_LEAF, HTTP_USERS]],
      [PROFILE_SRC, HTTP_NAME, [PROFILE_LEAF, HTTP_USERS]],
      [C7_SRC, HTTP_NAME, [CORE_LEAF, HTTP_USERS]],
      [C7_CLIENT_SRC, HTTP_NAME, [CLIENT_LEAF, HTTP_USERS]],
      // A connector's src/lib/engine may, its widgets may not: they are browser code.
      [`${ENGINE_CONNECTOR}/src/widgets/http.ts`, HTTP_NAME, [WIDGETS_BROWSER, HTTP_USERS]],
      // Nor its tools, data builders or root: they reach an engine through resolveEngine.
      [`${ENGINE_CONNECTOR}/src/tools/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${ENGINE_CONNECTOR}/src/data/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${ENGINE_CONNECTOR}/src/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${BILLING_CONNECTOR}/src/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${CLI}/src/workflow/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${CLI}/src/config/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${CLI}/src/httpx/client.ts`, HTTP_NAME, [HTTP_USERS]],
      // Of the CLI's APIs only the cluster's, c8-core's transport port over the CLI's wire.
      [`${CLI}/src/api/camunda7-rest/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${CLI}/src/api/camunda8-restx/http.ts`, HTTP_NAME, [HTTP_USERS]],
      // The editor hosts and the runtime view but its sign-in send nothing: the adapters do.
      [`${EXT}/src/host/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${ORCA}/src/worker/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${RUNTIME_VIEW}/src/core/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${RUNTIME_VIEW}/src/host-kit/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [`${RUNTIME_VIEW}/src/host-kit/connections/http.ts`, HTTP_NAME, [HTTP_USERS]],
      [
        `${SERVER}/src/escape-http.ts`,
        "../../../packages/core/http/src/target.ts",
        [HTTP_USERS, DEEP],
      ],
      // Unresolved subpaths (shape 3: dependency-cruiser reads no exports map).
      [`${SHELL}/src/http-sub.ts`, `${HTTP_NAME}/oauth`, [HTTP_USERS]],
      [`${SERVER}/src/http-testing.ts`, `${HTTP_NAME}/testing`, [HTTP_USERS, NO_TESTING]],
      // A user's shipped code reaches no ./testing entry either.
      [`${CLI}/src/http/cases.ts`, `${HTTP_NAME}/testing`, [NO_TESTING]],
      // Allowed: the layers that send, a connector of any family, and tests anywhere.
      [`${CLI}/src/http/transport.ts`, HTTP_NAME, []],
      [`${CLI}/src/auth/http.ts`, HTTP_NAME, []],
      [`${CLI}/src/operation/http.ts`, HTTP_NAME, []],
      [`${CLI}/src/api/camunda8-rest/transport.ts`, HTTP_NAME, []],
      [`${C7_ADAPTER}/src/http.ts`, HTTP_NAME, []],
      [`${BILLING_ADAPTER}/src/http.ts`, `${HTTP_NAME}/oauth`, []],
      [`${ENGINE_CONNECTOR}/src/lib/engine/http.ts`, HTTP_NAME, []],
      [`${BILLING_CONNECTOR}/src/lib/engine/http.ts`, HTTP_NAME, []],
      [`${ENGINE_CONNECTOR}/src/tools/http.test.ts`, HTTP_NAME, []],
      [`${ENGINE_CONNECTOR}/src/http.test.ts`, `${HTTP_NAME}/testing`, []],
      [`${SHELL}/src/http.test.ts`, HTTP_NAME, []],
      // The runtime view's sign-in, a person's sign-in to an engine in an editor (#929).
      [`${RUNTIME_VIEW}/src/host-kit/connections/sign-in/tokens.ts`, `${HTTP_NAME}/oauth`, []],
      // widget-shell's web sign-in and its provider's discovery
      // (widget-shell-oauth-by-the-oauth-entry narrows them to ./oauth); no other file of it.
      [`${SHELL}/src/web/oauth-client.ts`, `${HTTP_NAME}/oauth`, []],
      [`${SHELL}/src/oauth-discovery-keys.ts`, `${HTTP_NAME}/oauth`, [HTTP_USERS]],
      [`${SHELL}/src/lib/oauth-discovery.ts`, `${HTTP_NAME}/oauth`, [HTTP_USERS]],
      [`${CLI}/test/support/http.ts`, `${HTTP_NAME}/testing`, []],
      [`${C7_ADAPTER}/src/http.test.ts`, `${HTTP_NAME}/testing`, []],
      [`${SERVER}/src/http.test.ts`, HTTP_NAME, []],
    ],
  },
  {
    rule: SHELL_OAUTH_HTTP,
    title:
      "widget-shell's web sign-in and its provider's discovery reach the transport by ./oauth " +
      "alone at runtime",
    cases: [
      // ./oauth bare (shape 3, as the repo's cruise leaves the subpath) and resolved to the build.
      [`${SHELL}/src/web/login.ts`, `${HTTP_NAME}/oauth`, []],
      [`${SHELL}/src/web/built.ts`, `${HTTP_NAME}/dist/oauth/index.js`, []],
      // The main entry at runtime trips: the sign-in sends nothing through the engine transport.
      [`${SHELL}/src/web/send.ts`, HTTP_NAME, [SHELL_OAUTH_HTTP]],
      [`${SHELL}/src/web/send-built.ts`, `${HTTP_NAME}/dist/index.js`, [SHELL_OAUTH_HTTP]],
      // Never ./testing, never a file of the package.
      [`${SHELL}/src/web/testing.ts`, `${HTTP_NAME}/testing`, [SHELL_OAUTH_HTTP, NO_TESTING]],
      [`${SHELL}/src/web/deep.ts`, `${HTTP_NAME}/dist/oauth/token.js`, [SHELL_OAUTH_HTTP]],
      [`${SHELL}/src/web/escape.ts`, "../../../http/src/target.ts", [SHELL_OAUTH_HTTP, DEEP]],
      // The provider's discovery alike: ./oauth (bare and built); one case per specifier and file.
      [`${SHELL}/src/oauth-discovery.ts`, `${HTTP_NAME}/oauth`, []],
      [`${SHELL}/src/oauth-discovery.ts`, `${HTTP_NAME}/dist/oauth/index.js`, []],
      [`${SHELL}/src/oauth-discovery.ts`, HTTP_NAME, [SHELL_OAUTH_HTTP]],
      [`${SHELL}/src/oauth-discovery.ts`, `${HTTP_NAME}/testing`, [SHELL_OAUTH_HTTP, NO_TESTING]],
      // Their tests import what they need.
      [`${SHELL}/src/web/login.test.ts`, HTTP_NAME, []],
      [`${SHELL}/src/web/fake.test.ts`, `${HTTP_NAME}/testing`, []],
      [`${SHELL}/src/oauth-discovery.test.ts`, `${HTTP_NAME}/testing`, []],
      // The rest of widget-shell imports none of it, its gate included (http-consumers).
      [`${SHELL}/src/oauth-gate.ts`, `${HTTP_NAME}/oauth`, [HTTP_USERS]],
      [`${SHELL}/src/oauth-types.ts`, HTTP_NAME, [HTTP_USERS], "type"],
    ],
  },
  {
    rule: SHELL_OAUTH_TYPES,
    title:
      "widget-shell's web sign-in and its provider's discovery take types from ./oauth and the " +
      "transport's main entry alone",
    cases: [
      // ./oauth and the main entry by type, the discovery's resolved to the build.
      [`${SHELL}/src/web/oauth-types.ts`, `${HTTP_NAME}/oauth`, [], "type"],
      [`${SHELL}/src/web/context.ts`, HTTP_NAME, [], "type"],
      [`${SHELL}/src/oauth-discovery.ts`, `${HTTP_NAME}/dist/index.js`, [], "type"],
      // Never a type of a file of the package.
      [
        `${SHELL}/src/web/deep-type.ts`,
        `${HTTP_NAME}/dist/oauth/token.js`,
        [SHELL_OAUTH_TYPES],
        "type",
      ],
      [
        `${SHELL}/src/oauth-discovery.ts`,
        `${HTTP_NAME}/dist/oauth/token.js`,
        [SHELL_OAUTH_TYPES],
        "type",
      ],
    ],
  },
  {
    rule: ENGINE_CORE_USERS,
    title:
      "engine-core is imported where a dialect is implemented, where the runtime view reads " +
      "its answers, in tests and in an adapter's scripts",
    cases: [
      [SERVER_SRC, ENGINE_CORE_NAME, [CORE_USERS, ENGINE_CORE_USERS]],
      [SHELL_SRC, ENGINE_CORE_NAME, [CORE, ENGINE_CORE_USERS]],
      [UI_SRC, ENGINE_CORE_NAME, [UI_LEAF, CORE, ENGINE_CORE_USERS]],
      [PROFILE_SRC, ENGINE_CORE_NAME, [PROFILE_LEAF, CORE, ENGINE_CORE_USERS]],
      [HTTP_SRC, ENGINE_CORE_NAME, [HTTP_LEAF, CORE, ENGINE_CORE_USERS]],
      [C7_CLIENT_SRC, ENGINE_CORE_NAME, [CLIENT_LEAF, ENGINE_CORE_USERS]],
      // The engine connector runs the contract in its server layers alone (src/lib/engine,
      // src/lib/core-adapter, src/data: the CONNECTOR_CONTRACT suite). Its root, view models,
      // widgets, src/lib/shared, other lib folders, tools and widget tools stay out, a type import
      // too. In all three shapes: resolved, bare (a subpath) and a relative escape.
      [ENGINE_CONNECTOR_SRC, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [
        `${ENGINE_CONNECTOR}/src/view-models.board.ts`,
        ENGINE_CORE_NAME,
        [ENGINE_CORE_USERS],
        "type",
      ],
      [
        `${ENGINE_CONNECTOR}/src/widgets/board.ts`,
        ENGINE_CORE_NAME,
        [WIDGETS_BROWSER, ENGINE_CORE_USERS],
      ],
      [
        `${ENGINE_CONNECTOR}/src/widgets/board-types.ts`,
        ENGINE_CORE_NAME,
        [ENGINE_CORE_USERS],
        "type",
      ],
      [
        `${ENGINE_CONNECTOR}/src/lib/shared/board.ts`,
        ENGINE_CORE_NAME,
        [WIDGETS_BROWSER, ENGINE_CORE_USERS],
      ],
      [`${ENGINE_CONNECTOR}/src/lib/mcp/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${ENGINE_CONNECTOR}/src/lib/bpmn/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${ENGINE_CONNECTOR}/src/tools/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${ENGINE_CONNECTOR}/src/widget-tools/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      // Anchored on the folder: a look-alike of src/data or src/lib/engine is none.
      [`${ENGINE_CONNECTOR}/src/data-x/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${ENGINE_CONNECTOR}/src/lib/engines/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${ENGINE_CONNECTOR}/src/core-model.ts`, `${ENGINE_CORE_NAME}/model`, [ENGINE_CORE_USERS]],
      [
        `${ENGINE_CONNECTOR}/src/escape-engine-core.ts`,
        "../../engine-core/src/target.ts",
        [ENGINE_CORE_USERS, DEEP],
      ],
      [BILLING_CONNECTOR_SRC, ENGINE_CORE_NAME, [OWN_FAMILY, ENGINE_CORE_USERS]],
      // The CLI serves a second dialect: its c8 layers read a cluster through the contract, and
      // no other layer of it, a look-alike of those folders included (the layer rule holds the
      // CLI to them and to the main entry); its test support reaches no kit.
      [`${CLI}/src/api/camunda8-rest/failures.ts`, ENGINE_CORE_NAME, []],
      [`${CLI}/src/engines/camunda8/adapter.ts`, ENGINE_CORE_NAME, [], "type"],
      [`${CLI}/src/workflow/contract.ts`, ENGINE_CORE_NAME, [CLI_C8_LAYERS, ENGINE_CORE_USERS]],
      [
        `${CLI}/src/engines/camunda8x/contract.ts`,
        ENGINE_CORE_NAME,
        [CLI_C8_LAYERS, ENGINE_CORE_USERS],
      ],
      [`${CLI}/test/support/contract.ts`, `${ENGINE_CORE_NAME}/testing`, [ENGINE_CORE_USERS]],
      [
        `${CLI}/src/workflow/escape-engine-core.ts`,
        "../../../../packages/connectors/engine/engine-core/src/target.ts",
        [HEADLESS, ENGINE_CORE_USERS, DEEP],
      ],
      // A package's ./testing entry ships on npm: no test file, so the rule holds it too.
      [`${ENGINE_CONNECTOR}/src/testing/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${SHELL}/src/testing/contract.ts`, ENGINE_CORE_NAME, [CORE, ENGINE_CORE_USERS]],
      [`${CLI}/src/testing/contract.ts`, ENGINE_CORE_NAME, [CLI_C8_LAYERS, ENGINE_CORE_USERS]],
      // The runtime view: the layers that speak the contract, never its webview, which renders
      // protocol view models, nor a folder beside the layers.
      [`${RUNTIME_VIEW}/src/webview/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${RUNTIME_VIEW}/src/contract/index.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${RUNTIME_VIEW}/src/corex/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [
        `${RUNTIME_VIEW}/src/webview/escape-contract.ts`,
        "../../../../connectors/engine/engine-core/src/target.ts",
        [VIEW_ENGINE, ENGINE_CORE_USERS, DEEP],
      ],
      // A reader imports the package, never its tree, and no ./testing entry in shipped code.
      [
        `${RUNTIME_VIEW}/src/core/escape-contract.ts`,
        "../../../../connectors/engine/engine-core/src/target.ts",
        [VIEW_ENGINE, DEEP],
      ],
      [`${RUNTIME_VIEW}/src/core/kit.ts`, `${ENGINE_CORE_NAME}/testing`, [NO_TESTING]],
      [`${EXT}/src/host/kit.ts`, `${ENGINE_CORE_NAME}/testing`, [NO_TESTING]],
      [`${C7_ADAPTER}/src/kit.ts`, `${ENGINE_CORE_NAME}/testing`, [NO_TESTING]],
      // Unresolved subpaths (shape 3: dependency-cruiser reads no exports map).
      [
        `${RUNTIME_VIEW}/src/webview/contract-sub.ts`,
        `${ENGINE_CORE_NAME}/model`,
        [ENGINE_CORE_USERS],
      ],
      // Unresolved subpaths (shape 3: dependency-cruiser reads no exports map).
      [`${SHELL}/src/contract-sub.ts`, `${ENGINE_CORE_NAME}/model`, [CORE, ENGINE_CORE_USERS]],
      // Only the test trees of the runtime view and the adapters import it from a module that
      // is no test file: another package's test support reaches it as its src would.
      [`${HTTP}/test/support/contract.ts`, ENGINE_CORE_NAME, [CORE, ENGINE_CORE_USERS]],
      [
        `${ENGINE_CONNECTOR}/test/support/contract.ts`,
        `${ENGINE_CORE_NAME}/testing`,
        [ENGINE_CORE_USERS],
      ],
      [
        `${SERVER}/src/contract-testing.ts`,
        `${ENGINE_CORE_NAME}/testing`,
        [CORE_USERS, ENGINE_CORE_USERS, NO_TESTING],
      ],
      // Allowed: a dialect core's src (family-core-is-a-leaf holds it to the main entry), a
      // family adapter's src, the runtime view's layers that speak the contract, the editor
      // hosts' src (their closed worlds hold them to the main entry), the package's own modules,
      // tests anywhere, and the test trees of the runtime view and the adapters.
      [C7_SRC, ENGINE_CORE_NAME, []],
      [`${C7_ADAPTER}/src/contract.ts`, ENGINE_CORE_NAME, []],
      [`${BILLING_ADAPTER}/src/contract.ts`, ENGINE_CORE_NAME, [], "type"],
      [`${RUNTIME_VIEW}/src/ports/engine-adapter.ts`, ENGINE_CORE_NAME, [], "type"],
      [`${RUNTIME_VIEW}/src/core/contract.ts`, ENGINE_CORE_NAME, []],
      [`${RUNTIME_VIEW}/src/model/contract.ts`, ENGINE_CORE_NAME, []],
      [`${RUNTIME_VIEW}/src/host-kit/contract.ts`, ENGINE_CORE_NAME, []],
      [`${EXT}/src/host/ids.ts`, ENGINE_CORE_NAME, []],
      [`${ORCA}/src/worker/ids.ts`, ENGINE_CORE_NAME, []],
      [`${RUNTIME_VIEW}/test/core/support/fake.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${C7_ADAPTER}/test/support/world.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${BILLING_ADAPTER}/test/support/world.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      // A family adapter's scripts seed the stack they start by hand with the kit's world; the
      // scripts of another package do not (anchored on the adapter's folder).
      [`${C8_ADAPTER}/scripts/stack.mjs`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${BILLING_ADAPTER}/scripts/stack.mjs`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${ENGINE_CONNECTOR}/scripts/stack.mjs`, `${ENGINE_CORE_NAME}/testing`, [ENGINE_CORE_USERS]],
      [`${ENGINE_CONNECTOR}/src/core-adapter.test.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${C7}/src/cause.test.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${ENGINE_CONNECTOR}/src/contract.test-support.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${ENGINE_CORE}/src/testing/kit.ts`, "../ports.ts", []],
      // The board builder reads the contract's main entry, the board package's tests its kit;
      // the format never.
      [`${BOARD}/src/builder/contract.ts`, ENGINE_CORE_NAME, []],
      [`${BOARD}/test/builder/world.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${BOARD}/src/format/contract.ts`, ENGINE_CORE_NAME, [BOARD_LEAF, CORE, ENGINE_CORE_USERS]],
      // So do the screens' builder and tests; the screens' format never.
      [`${SCREENS}/src/builder/contract.ts`, ENGINE_CORE_NAME, []],
      [`${SCREENS}/test/builder/world.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [
        `${SCREENS}/src/format/contract.ts`,
        ENGINE_CORE_NAME,
        [SCREENS_LEAF, CORE, ENGINE_CORE_USERS],
      ],
    ],
  },
  {
    rule: CONNECTOR_CONTRACT,
    title: "the engine module's server layers read engine-core by its main entry alone",
    cases: [
      // Its data builders, its routing and runtime, its dialect port: the main entry, resolved
      // to the build (shape 2), at runtime and as a type, in a nested folder too.
      [`${ENGINE_CONNECTOR}/src/data/board.ts`, ENGINE_CORE_NAME, []],
      [`${ENGINE_CONNECTOR}/src/data/nested/reads.ts`, ENGINE_CORE_NAME, []],
      [`${ENGINE_CONNECTOR}/src/lib/engine/runtime.ts`, ENGINE_CORE_NAME, []],
      [`${ENGINE_CONNECTOR}/src/lib/core-adapter/contract.ts`, ENGINE_CORE_NAME, [], "type"],
      // Never its kit, another subpath, a file of its build or a relative escape into its tree.
      [
        `${ENGINE_CONNECTOR}/src/data/kit.ts`,
        `${ENGINE_CORE_NAME}/testing`,
        [CONNECTOR_CONTRACT, NO_TESTING],
      ],
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/model.ts`,
        `${ENGINE_CORE_NAME}/model`,
        [CONNECTOR_CONTRACT],
      ],
      [
        `${ENGINE_CONNECTOR}/src/lib/core-adapter/deep-model.ts`,
        `${ENGINE_CORE_NAME}/dist/model/root-causes.js`,
        [CONNECTOR_CONTRACT],
      ],
      [
        `${ENGINE_CONNECTOR}/src/data/deep-kit.ts`,
        `${ENGINE_CORE_NAME}/dist/testing/index.js`,
        [CONNECTOR_CONTRACT],
      ],
      [
        `${ENGINE_CONNECTOR}/src/data/escape-contract.ts`,
        "../../../engine-core/src/target.ts",
        [CONNECTOR_CONTRACT, DEEP],
      ],
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/escape-build.ts`,
        "../../../../engine-core/dist/index.js",
        [CONNECTOR_CONTRACT, DEEP],
      ],
      // Their tests and test-support read the kit.
      [`${ENGINE_CONNECTOR}/src/data/board.test.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/world.test-support.ts`,
        `${ENGINE_CORE_NAME}/testing`,
        [],
      ],
    ],
  },
  {
    rule: C8_ENTRY,
    title: "the engine module's src/lib/engine imports c8-core by its main entry alone",
    cases: [
      // The server's Camunda 8 wire, its words and its runtime: the main entry, resolved to the
      // build (shape 2), at runtime and as a type, in a nested folder too.
      [`${ENGINE_CONNECTOR}/src/lib/engine/c8-runtime.ts`, C8_CORE, []],
      [`${ENGINE_CONNECTOR}/src/lib/engine/c8-port.ts`, C8_CORE, [], "type"],
      [`${ENGINE_CONNECTOR}/src/lib/engine/nested/c8-words.ts`, C8_CORE, []],
      // Never its ./testing, a file of its build or a relative escape into its tree.
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/c8-board.ts`,
        `${C8_CORE}/testing`,
        [C8_ENTRY, NO_TESTING],
      ],
      // The entry's own file resolves to the entry (TypeScript refuses the specifier through the
      // exports map); any other file of the build trips.
      [`${ENGINE_CONNECTOR}/src/lib/engine/c8-build.ts`, `${C8_CORE}/dist/index.js`, []],
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/c8-deep-kit.ts`,
        `${C8_CORE}/dist/testing/index.js`,
        [C8_ENTRY],
      ],
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/c8-escape.ts`,
        "../../../../../c8/c8-core/src/target.ts",
        [C8_ENTRY, DEEP],
      ],
    ],
  },
  {
    rule: C8_LAYER,
    title: "of the engine module's shipped code, only src/lib/engine imports c8-core",
    cases: [
      // Any other shipped layer of the module, as a type too: it reads the contract's answers.
      [`${ENGINE_CONNECTOR}/src/data/c8-board.ts`, C8_CORE, [C8_LAYER]],
      [`${ENGINE_CONNECTOR}/src/data/c8-types.ts`, C8_CORE, [C8_LAYER], "type"],
      [`${ENGINE_CONNECTOR}/src/tools/c8.ts`, C8_CORE, [C8_LAYER]],
      [`${ENGINE_CONNECTOR}/src/providers/c8.ts`, C8_CORE, [C8_LAYER]],
      [`${ENGINE_CONNECTOR}/src/widget-tools/c8.ts`, C8_CORE, [C8_LAYER]],
      [`${ENGINE_CONNECTOR}/src/lib/core-adapter/c8.ts`, C8_CORE, [C8_LAYER]],
      [`${ENGINE_CONNECTOR}/src/plugin-c8.ts`, C8_CORE, [C8_LAYER]],
      [`${ENGINE_CONNECTOR}/src/widgets/c8.tsx`, C8_CORE, [C8_LAYER, WIDGETS_BROWSER]],
      [`${ENGINE_CONNECTOR}/src/lib/shared/c8.ts`, C8_CORE, [C8_LAYER, WIDGETS_BROWSER]],
      // The module reaches no adapter of the editor hosts, and the server app no dialect core.
      [`${ENGINE_CONNECTOR}/src/lib/engine/c8-adapter.ts`, C8_ADAPTER_NAME, [ADAPTER_USERS]],
      [`${SERVER}/src/c8.ts`, C8_CORE, [CORE_USERS]],
      // Its tests and test-support import it anywhere, its kit included.
      [`${ENGINE_CONNECTOR}/src/data/board.c8.test.ts`, C8_CORE, []],
      [`${ENGINE_CONNECTOR}/src/data/board.c8.test.ts`, `${C8_CORE}/testing`, []],
      [`${ENGINE_CONNECTOR}/src/lib/engine/test-support/c8-world.ts`, `${C8_CORE}/testing`, []],
    ],
  },
  {
    rule: CORE_LEAF,
    title:
      "a family core imports only its own modules and engine-core's main entry: no other " +
      "package, no npm module, no built-in",
    cases: [
      [C7_SRC, "@miragon/pulse-c7-client", [CORE_LEAF, CLIENT_USERS]],
      // The engine module imports the core, never the other way round.
      [C7_SRC, "@miragon/pulse-engine-connector", [CORE_LEAF]],
      [C7_SRC, BILLING_CORE_NAME, [CORE_LEAF]],
      [C7_SRC, "@miragon/pulse-ui", [CORE_LEAF]],
      [C7_SRC, "@miragon/pulse-widget-shell/server", [CORE_LEAF]],
      [C7_SRC, "@miragon/pulse-cli", [NO_APP, CORE_LEAF]],
      ...[
        "zod",
        "@modelcontextprotocol/server",
        "react",
        "commander",
        "reactive",
        "node:fs",
        "path",
      ].map((spec) => [C7_SRC, spec, [CORE_LEAF]]),
      [`${C7}/src/escape.ts`, "../../../../core/ui/src/target.ts", [CORE_LEAF, DEEP]],
      [
        `${C7}/src/escape-client.ts`,
        "../../c7-client/src/target.ts",
        [CORE_LEAF, CLIENT_USERS, DEEP],
      ],
      // The shipped ./testing export is no test file: only *.test.ts may import vitest.
      [`${C7}/src/testing/index.ts`, "vitest", [CORE_LEAF]],
      // Its one edge out: engine-core's main entry, resolved to the build (c7-core) or bare
      // before a build (the billing core, UNLINKED). Never another subpath, its ./testing entry
      // least of all, unresolved or resolved into the build, never a relative escape into its
      // sources or its build, never a look-alike name. A specifier naming the entry's own file is
      // that entry. The dialect core's own ./testing entry ships its fixtures, so
      // engine-core-consumers keeps engine-core out of it, its main entry too.
      [`${C7}/src/cause.ts`, ENGINE_CORE_NAME, []],
      [`${C7}/src/testing/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${C7}/src/entry-file.ts`, `${ENGINE_CORE_NAME}/dist/index.js`, []],
      [`${C7}/src/kit.ts`, `${ENGINE_CORE_NAME}/testing`, [CORE_LEAF, NO_TESTING]],
      [`${C7}/src/testing/kit.ts`, `${ENGINE_CORE_NAME}/testing`, [CORE_LEAF, ENGINE_CORE_USERS]],
      [`${C7}/src/contract-model.ts`, `${ENGINE_CORE_NAME}/model`, [CORE_LEAF]],
      [
        `${C7}/src/testing/deep-kit.ts`,
        `${ENGINE_CORE_NAME}/dist/testing/index.js`,
        [CORE_LEAF, ENGINE_CORE_USERS],
      ],
      [`${C7}/src/deep-model.ts`, `${ENGINE_CORE_NAME}/dist/model/root-causes.js`, [CORE_LEAF]],
      [`${C7}/src/contract-x.ts`, `${ENGINE_CORE_NAME}x`, [CORE_LEAF]],
      [
        `${C7}/src/escape-contract.ts`,
        "../../../engine/engine-core/src/target.ts",
        [CORE_LEAF, DEEP],
      ],
      [
        `${C7}/src/escape-contract-build.ts`,
        "../../../engine/engine-core/dist/index.js",
        [CORE_LEAF, DEEP],
      ],
      [C7_SRC, "./lib.ts", []],
      [`${C7}/src/a.test.ts`, "vitest", []],
      // The c8 family's core is a dialect's core too (DIALECT_FAMILIES): engine-core's main
      // entry is its one edge out. Not engine-core's ./testing, not the transport (each surface
      // brings its own wire and words its failures), not the runtime view's ports, not the c7
      // family's core and no Node built-in.
      [C8_SRC, ENGINE_CORE_NAME, []],
      [`${C8}/src/kit.ts`, `${ENGINE_CORE_NAME}/testing`, [CORE_LEAF, NO_TESTING]],
      [`${C8}/src/wire.ts`, HTTP_NAME, [CORE_LEAF, HTTP_USERS]],
      [`${C8}/src/ports.ts`, `${VIEW}/ports`, [CORE_LEAF, VIEW_USERS]],
      [`${C8}/src/c7.ts`, C7_CORE, [CORE_LEAF]],
      [`${C8}/src/files.ts`, "node:fs", [CORE_LEAF]],
      [`${C8}/src/testing/contract.ts`, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [`${C8}/test/support/fake.ts`, ENGINE_CORE_NAME, []],
      [`${C8}/test/support/world.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      // Keyed on the role: any family's core is a leaf, by the layout alone. The main entry of
      // engine-core passes the leaf rule here too (bare, shape 3), but only a dialect's core may
      // import it (engine-core-consumers): the billing core stands for a family core of another
      // source than a dialect (a metrics store, say), which DIALECT_FAMILIES leaves out.
      [BILLING_CORE_SRC, "@miragon/pulse-billing-client", [CORE_LEAF, CLIENT_USERS]],
      [BILLING_CORE_SRC, "zod", [CORE_LEAF]],
      [BILLING_CORE_SRC, ENGINE_CORE_NAME, [ENGINE_CORE_USERS]],
      [BILLING_CORE_SRC, "./lib.ts", []],
      // engine-core is a family core like any other: no package, no npm module, no built-in.
      [ENGINE_CORE_SRC, "@miragon/pulse-ui", [CORE_LEAF]],
      [ENGINE_CORE_SRC, "@miragon/pulse-widget-shell/server", [CORE_LEAF]],
      [ENGINE_CORE_SRC, PROFILE_NAME, [CORE_LEAF, PROFILE_USERS]],
      [ENGINE_CORE_SRC, HTTP_NAME, [CORE_LEAF, HTTP_USERS]],
      // No dialect below it: a dialect's core implements engine-core, never the other way round.
      [ENGINE_CORE_SRC, C7_CORE, [CORE_LEAF]],
      [ENGINE_CORE_SRC, "@miragon/pulse-c7-client", [CORE_LEAF, CLIENT_USERS]],
      [ENGINE_CORE_SRC, "pulse-cockpit", [NO_APP, CORE_LEAF]],
      ...["zod", "react", "preact", "reactive", "node:fs"].map((spec) => [
        ENGINE_CORE_SRC,
        spec,
        [CORE_LEAF],
      ]),
      [`${ENGINE_CORE}/src/escape.ts`, "../../../../core/ui/src/target.ts", [CORE_LEAF, DEEP]],
      // The shipped ./testing export (kit, world, fake) is no test file: no vitest in it.
      [`${ENGINE_CORE}/src/testing/index.ts`, "vitest", [CORE_LEAF]],
      [`${ENGINE_CORE}/src/testing/fake.ts`, "../lib.ts", []],
      [`${ENGINE_CORE}/src/ports.ts`, "./lib.ts", []],
      [`${ENGINE_CORE}/src/a.test.ts`, "vitest", []],
    ],
  },
  {
    rule: CORE_USERS,
    title: "a family core is imported by its family's connector and the apps that bundle it",
    cases: [
      [SERVER_SRC, C7_CORE, [CORE_USERS]],
      [SERVER_SRC, BILLING_CORE_NAME, [CORE_USERS]],
      [
        `${SERVER}/src/escape-core.ts`,
        "../../../packages/connectors/c7/c7-core/src/target.ts",
        [CORE_USERS, DEEP],
      ],
      // The other packages answer to their own rule, each edge to exactly one.
      [BILLING_CONNECTOR_SRC, C7_CORE, [OWN_FAMILY]],
      [ENGINE_CONNECTOR_SRC, BILLING_CORE_NAME, [SPANS]],
      [SHELL_SRC, C7_CORE, [CORE]],
      [SHELL_SRC, BILLING_CORE_NAME, [CORE]],
      [UI_SRC, C7_CORE, [CORE, UI_LEAF]],
      [C7_CLIENT_SRC, C7_CORE, [CLIENT_LEAF]],
      [C7_CLIENT_SRC, `${C7_CORE}/testing`, [CLIENT_LEAF, NO_TESTING]],
      [`${RUNTIME_VIEW}/src/core/c7.ts`, C7_CORE, [VIEW_ENGINE]],
      [EXT_SRC, C7_CORE, [HOSTS]],
      [`${ORCA}/src/worker/a.ts`, C7_CORE, [HOSTS]],
      // The C7 adapter runs its own family's core (its own node_modules), and its shipped code
      // reaches no ./testing entry.
      [`${C7_ADAPTER}/src/testing.ts`, `${C7_CORE}/testing`, [NO_TESTING]],
      [`${C7_ADAPTER}/src/escape-core.ts`, "../../c7-core/src/target.ts", [ADAPTER_FAMILY, DEEP]],
      // c8-core: of the apps the CLI alone bundles it (in its c8 layers, the CLI_C8_LAYERS
      // suite), the editor hosts reach it through the C8 adapter, the engine module in its
      // src/lib/engine alone (the C8_LAYER suite).
      [SERVER_SRC, C8_CORE, [CORE_USERS]],
      [`${CLI}/src/workflow/c8.ts`, C8_CORE, [CLI_C8_LAYERS]],
      [`${EXT}/src/host/c8.ts`, C8_CORE, [HOSTS]],
      [`${ENGINE_CONNECTOR}/src/data/c8.ts`, C8_CORE, [C8_LAYER]],
      [`${C8_ADAPTER}/src/escape-core.ts`, "../../c8-core/src/target.ts", [ADAPTER_FAMILY, DEEP]],
      [`${C8_ADAPTER}/src/reads.ts`, C8_CORE, []],
      [`${C8_ADAPTER}/test/support/reads.ts`, C8_CORE, []],
      // Allowed: the engine module, which spans the dialect families, the CLI, which bundles
      // c7-core, and the C7 adapter.
      [`${C7_ADAPTER}/src/inspect.ts`, C7_CORE, []],
      [`${C7_ADAPTER}/src/engine-rest/inspect/port.ts`, C7_CORE, [], "type"],
      [ENGINE_CONNECTOR_SRC, C7_CORE, []],
      [BILLING_CONNECTOR_SRC, BILLING_CORE_NAME, []],
      [`${CLI}/src/workflow/inspect.ts`, C7_CORE, []],
      [`${CLI}/src/engine-port/port.ts`, C7_CORE, [], "type"],
      // The types-only rule of the engine port still bites on the new package.
      [`${CLI}/src/engine-port/value.ts`, C7_CORE, [CLI_PORT_TYPES]],
    ],
  },
  {
    rule: ADAPTER_FAMILY,
    title:
      "a family's adapter imports its own family's core, engine-core, the runtime view and the " +
      "transport",
    cases: [
      [BILLING_ADAPTER_SRC, "@miragon/pulse-billing-connector", [ADAPTER_FAMILY]],
      [BILLING_ADAPTER_SRC, C7_CORE, [ADAPTER_FAMILY]],
      [BILLING_ADAPTER_SRC, "@miragon/pulse-widget-shell", [ADAPTER_FAMILY]],
      [BILLING_ADAPTER_SRC, ADAPTER, [ADAPTER_FAMILY]],
      [`${BILLING_ADAPTER}/src/c7-sub.ts`, `${C7_CORE}/routes`, [ADAPTER_FAMILY]],
      [
        `${BILLING_ADAPTER}/src/escape-view.ts`,
        "../../../../core/runtime-view/src/index.ts",
        [ADAPTER_FAMILY, DEEP],
      ],
      // The C7 adapter is the c7 family's: no connector, another family's core, client or
      // adapter, or the UI, in each shape (resolved, a bare subpath, a relative escape). Its own
      // family's client is client-consumers' alone, another family's client trips both rules
      // (that suite plants them).
      [ADAPTER_SRC, "@miragon/pulse-engine-connector", [ADAPTER_FAMILY]],
      [ADAPTER_SRC, BILLING_CORE_NAME, [ADAPTER_FAMILY]],
      [ADAPTER_SRC, "@miragon/pulse-widget-shell", [ADAPTER_FAMILY]],
      [ADAPTER_SRC, "@miragon/pulse-ui", [ADAPTER_FAMILY]],
      [ADAPTER_SRC, "@miragon/pulse-billing-adapter", [ADAPTER_FAMILY]],
      [`${C7_ADAPTER}/src/billing-sub.ts`, `${BILLING_CORE_NAME}/sub`, [ADAPTER_FAMILY]],
      [
        `${C7_ADAPTER}/src/escape-view.ts`,
        "../../../../core/runtime-view/src/index.ts",
        [ADAPTER_FAMILY, DEEP],
      ],
      // Allowed: its own modules and family core, engine-core (the contract it implements), the
      // runtime view (whose ports name the plug it provides), the transport and third-party
      // libraries.
      [BILLING_ADAPTER_SRC, BILLING_CORE_NAME, []],
      [BILLING_ADAPTER_SRC, ENGINE_CORE_NAME, []],
      [`${BILLING_ADAPTER}/src/view.ts`, VIEW, [], "type"],
      [BILLING_ADAPTER_SRC, "./lib.ts", []],
      [BILLING_ADAPTER_SRC, "reactive", []],
      // The C7 adapter runs its family's core in every shape a package entry takes (its closed
      // world holds its src to the main entry).
      [`${C7_ADAPTER}/src/a.ts`, ENGINE_CORE_NAME, []],
      [`${C7_ADAPTER}/src/c7.ts`, C7_CORE, []],
      [`${C7_ADAPTER}/src/routes.ts`, `${C7_CORE}/routes`, []],
      [`${C7_ADAPTER}/test/support/inspect.ts`, `${C7_CORE}/testing`, []],
      [`${C7_ADAPTER}/src/ports.ts`, `${VIEW}/ports`, [], "type"],
      // Its src, its shipped ./testing entry and its scripts import no board, the format or its
      // builder, which only its tests do (adapter-tests-own-their-family).
      [
        `${C7_ADAPTER}/src/board.ts`,
        `${BOARD_NAME}/builder`,
        [ADAPTER_FAMILY, BOARD_BUILDER_USERS],
      ],
      [`${C7_ADAPTER}/src/testing/board.ts`, BOARD_NAME, [ADAPTER_FAMILY]],
      [`${C7_ADAPTER}/src/testing/screens.ts`, SCREENS_NAME, [ADAPTER_FAMILY]],
      [`${C7_ADAPTER}/scripts/board.ts`, BOARD_NAME, [ADAPTER_FAMILY, BOARD_USERS]],
      [
        `${C7_ADAPTER}/src/escape-board.ts`,
        "../../../../core/board/src/index.ts",
        [ADAPTER_FAMILY, BOARD_USERS, DEEP],
      ],
      [ADAPTER_SRC, "./lib.ts", []],
      [ADAPTER_SRC, "reactive", []],
      // The C8 adapter is the c8 family's: not the c7 family's core or adapter, in each shape,
      // and the C7 adapter not the C8 adapter's.
      [C8_ADAPTER_SRC, C7_CORE, [ADAPTER_FAMILY]],
      [C8_ADAPTER_SRC, ADAPTER, [ADAPTER_FAMILY]],
      [`${C8_ADAPTER}/src/c7-routes.ts`, `${C7_CORE}/routes`, [ADAPTER_FAMILY]],
      [
        `${C8_ADAPTER}/src/escape-c7.ts`,
        "../../../c7/c7-adapter/src/index.ts",
        [ADAPTER_FAMILY, DEEP],
      ],
      [ADAPTER_SRC, C8_ADAPTER_NAME, [ADAPTER_FAMILY]],
      // Allowed: engine-core, the runtime view's ports, the transport and its OAuth client, which
      // the C8 adapter's wire gets its tokens from (its closed world holds both to the wire).
      [`${C8_ADAPTER}/src/a.ts`, ENGINE_CORE_NAME, []],
      [`${C8_ADAPTER}/src/ports.ts`, `${VIEW}/ports`, [], "type"],
      [`${C8_ADAPTER}/src/wire/http.ts`, HTTP_NAME, []],
      [`${C8_ADAPTER}/src/wire/oauth.ts`, `${HTTP_NAME}/oauth`, []],
    ],
  },
  {
    rule: ADAPTER_TESTS,
    title:
      "a family's adapter's tests import what its src does, the board format and the screens " +
      "with their builders",
    cases: [
      // Its tests stay in its family too: client-consumers admits every client in a test, this
      // rule refuses another family's, and every other package adapters-own-their-family does.
      [`${BILLING_ADAPTER}/test/support/c7-client.ts`, "@miragon/pulse-c7-client", [ADAPTER_TESTS]],
      [
        `${C7_ADAPTER}/src/billing-client.test.ts`,
        "@miragon/pulse-billing-client",
        [ADAPTER_TESTS],
      ],
      [`${C7_ADAPTER}/test/support/view.ts`, "@miragon/pulse-widget-shell", [ADAPTER_TESTS]],
      [`${BILLING_ADAPTER}/test/c7.test.ts`, C7_CORE, [ADAPTER_TESTS]],
      [`${C7_ADAPTER}/src/ui.test-support.ts`, "@miragon/pulse-ui", [ADAPTER_TESTS]],
      [
        `${C7_ADAPTER}/test/escape-board.ts`,
        "../../../../core/board/src/index.ts",
        [ADAPTER_TESTS, DEEP],
      ],
      // Allowed: what its src imports, and the board format and its builder, which build a
      // board over its runtime (board-consumers and board-builder-consumers admit tests), from
      // its test tree, a test file and test-support.
      [`${C7_ADAPTER}/test/board.test.ts`, BOARD_NAME, []],
      [`${C7_ADAPTER}/test/support/board.ts`, `${BOARD_NAME}/builder`, []],
      [`${C7_ADAPTER}/src/board.test.ts`, BOARD_NAME, []],
      [`${C7_ADAPTER}/src/board.test-support.ts`, `${BOARD_NAME}/builder`, []],
      [`${BILLING_ADAPTER}/src/test-support/board.ts`, BOARD_NAME, []],
      // And the screens with their builder, which build the shared screens over its runtime.
      [`${C7_ADAPTER}/test/screens.test.ts`, SCREENS_NAME, [], "type"],
      [`${C8_ADAPTER}/test/screens.test.ts`, `${SCREENS_NAME}/builder`, []],
      [`${C7_ADAPTER}/test/support/screens.ts`, `${SCREENS_NAME}/testing`, []],
      [`${C7_ADAPTER}/test/support/engine.ts`, ENGINE_CORE_NAME, []],
      [`${C7_ADAPTER}/test/support/c7.ts`, C7_CORE, []],
      [`${C7_ADAPTER}/test/wire.test.ts`, HTTP_NAME, []],
    ],
  },
  {
    rule: VIEW_USERS,
    title:
      "the runtime view is composed by the editor hosts and implemented by the family adapters",
    cases: [
      [SERVER_SRC, VIEW, [VIEW_USERS]],
      [CLI_SRC, `${VIEW}/ports`, [HEADLESS, VIEW_USERS]],
      [ENGINE_CONNECTOR_SRC, VIEW, [VIEW_USERS]],
      [SHELL_SRC, VIEW, [VIEW_USERS]],
      [
        `${SERVER}/src/escape-view.ts`,
        "../../../packages/core/runtime-view/src/index.ts",
        [VIEW_USERS, DEEP],
      ],
      [
        `${EXT}/src/host/escape-view.ts`,
        "../../../../packages/core/runtime-view/src/index.ts",
        [DEEP],
      ],
      // Allowed: the editor hosts, the adapters and the runtime view's own modules.
      [`${EXT}/src/host/b.ts`, `${VIEW}/core`, []],
      [ORCA_SRC, `${VIEW}/host-kit`, []],
      [`${BILLING_ADAPTER}/src/ports.ts`, `${VIEW}/ports`, [], "type"],
      [VIEW_SRC, "./lib.ts", []],
    ],
  },
  {
    rule: ADAPTER_USERS,
    title: "a family's adapter is bundled by the editor hosts alone",
    cases: [
      [SERVER_SRC, ADAPTER, [ADAPTER_USERS]],
      [`${CLI}/src/workflow/adapter.ts`, ADAPTER, [HEADLESS, ADAPTER_USERS]],
      [ENGINE_CONNECTOR_SRC, ADAPTER, [ADAPTER_USERS]],
      [VIEW_SRC, ADAPTER, [VIEW_ENGINE, ADAPTER_USERS]],
      [`${SERVER}/src/adapter-sub.ts`, `${ADAPTER}/sub`, [ADAPTER_USERS]],
      [
        `${SERVER}/src/escape-adapter.ts`,
        "../../../packages/connectors/c7/c7-adapter/src/index.ts",
        [ADAPTER_USERS, DEEP],
      ],
      [
        `${ORCA}/src/worker/escape-adapter.ts`,
        "../../../../packages/connectors/c7/c7-adapter/src/index.ts",
        [DEEP],
      ],
      // The C8 adapter's consumers are the same: keyed on the role.
      [SERVER_SRC, C8_ADAPTER_NAME, [ADAPTER_USERS]],
      [`${CLI}/src/workflow/c8-adapter.ts`, C8_ADAPTER_NAME, [HEADLESS, ADAPTER_USERS]],
      [ENGINE_CONNECTOR_SRC, C8_ADAPTER_NAME, [ADAPTER_USERS]],
      [VIEW_SRC, C8_ADAPTER_NAME, [VIEW_ENGINE, ADAPTER_USERS]],
      // Allowed: the editor hosts' composition roots.
      [`${EXT}/src/host/composition-root.ts`, ADAPTER, []],
      [`${ORCA}/src/worker/composition-root.ts`, ADAPTER, []],
      [`${EXT}/src/host/composition-root.ts`, C8_ADAPTER_NAME, []],
      [`${ORCA}/src/worker/composition-root.ts`, C8_ADAPTER_NAME, []],
    ],
  },
  {
    rule: VIEW_ENGINE,
    title:
      "the runtime view builds on the engine contract: engine-core by its entries, no other " +
      "family's package",
    cases: [
      [VIEW_SRC, "@miragon/pulse-engine-connector", [VIEW_ENGINE]],
      [VIEW_SRC, "@miragon/pulse-c7-client", [VIEW_ENGINE, CLIENT_USERS]],
      [`${RUNTIME_VIEW}/src/core/billing.ts`, BILLING_CORE_NAME, [VIEW_ENGINE]],
      [`${RUNTIME_VIEW}/src/host-kit/c7-sub.ts`, `${C7_CORE}/routes`, [VIEW_ENGINE]],
      [
        `${RUNTIME_VIEW}/src/core/escape-c7.ts`,
        "../../../../connectors/c7/c7-core/src/target.ts",
        [VIEW_ENGINE, DEEP],
      ],
      [
        `${RUNTIME_VIEW}/src/model/escape-build.ts`,
        "../../../../connectors/engine/engine-core/dist/index.js",
        [VIEW_ENGINE, DEEP],
      ],
      // Allowed: engine-core's main entry in a layer that speaks it, its ./testing entry in the
      // tests, and the foundation siblings.
      [`${RUNTIME_VIEW}/src/host-kit/engine.ts`, ENGINE_CORE_NAME, [], "type"],
      [`${RUNTIME_VIEW}/test/core/kit.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${RUNTIME_VIEW}/src/core/tones.ts`, "@miragon/pulse-ui/tones", [], "type"],
    ],
  },
  {
    rule: HOSTS,
    title:
      "the editor hosts import engine-core alone of the family cores, and reach a dialect " +
      "through its adapter",
    cases: [
      [`${ORCA}/src/worker/billing.ts`, BILLING_CORE_NAME, [HOSTS]],
      [`${EXT}/src/host/c7-sub.ts`, `${C7_CORE}/routes`, [HOSTS]],
      [
        `${EXT}/src/host/escape-core.ts`,
        "../../../../packages/connectors/c7/c7-core/src/target.ts",
        [HOSTS, DEEP],
      ],
      // Not engine-core by path either: its package entry only.
      [
        `${ORCA}/src/worker/escape-contract.ts`,
        "../../../../packages/connectors/engine/engine-core/src/target.ts",
        [HOSTS, DEEP],
      ],
      // Allowed: engine-core's entry, and the adapter in the composition root.
      [`${ORCA}/src/worker/contract.ts`, ENGINE_CORE_NAME, [], "type"],
      [`${EXT}/src/host/contract-sub.ts`, `${ENGINE_CORE_NAME}/model`, []],
    ],
  },
  {
    rule: CLI_CORE_LAYERS,
    title:
      "in the CLI only the workflow and engine-port layers, the two rule modules of operation, the HTTP error mapping (and tests) import the core",
    cases: [
      [CLI_SRC, C7_CORE, [CLI_CORE_LAYERS]],
      // operation/ applies the core's date reading and auto typing in exactly two modules.
      [`${CLI}/src/operation/dates.ts`, C7_CORE, []],
      [`${CLI}/src/operation/variables.ts`, C7_CORE, []],
      // http/ reads the wrong-root rule in its error mapping alone, never in the client.
      [`${CLI}/src/http/errors.ts`, C7_CORE, []],
      [`${CLI}/src/http/client-core.ts`, C7_CORE, [CLI_CORE_LAYERS]],
      [`${CLI}/src/http/errors-hints.ts`, C7_CORE, [CLI_CORE_LAYERS]],
      [`${CLI}/src/operation/values.ts`, C7_CORE, [CLI_CORE_LAYERS]],
      [`${CLI}/src/operation/dates.test-support.ts`, C7_CORE, [CLI_CORE_LAYERS]],
      [`${CLI}/src/operation/dates-other.ts`, C7_CORE, [CLI_CORE_LAYERS]],
      [`${CLI}/src/operation/sub/dates.ts`, C7_CORE, [CLI_CORE_LAYERS]],
      [`${CLI}/src/cli/target-core.ts`, C7_CORE, [CLI_CORE_LAYERS]],
      [`${CLI}/scripts/core.ts`, C7_CORE, [CLI_CORE_LAYERS]],
      [CLI_SRC, `${C7_CORE}/testing`, [CLI_CORE_LAYERS, NO_TESTING]],
      // Another family's core is cli-is-headless's alone.
      [`${CLI}/src/cli/other-core.ts`, BILLING_CORE_NAME, [HEADLESS]],
      [`${CLI}/src/f.test.ts`, C7_CORE, []],
      // c7-core in a c8 layer: this rule's, as in any layer it does not name.
      [`${CLI}/src/api/camunda8-rest/c7.ts`, C7_CORE, [CLI_CORE_LAYERS]],
    ],
  },
  ...CLI_C8_SUITES,
  {
    rule: CLI_RUNTIME,
    title: "the CLI never imports c7-core's ./runtime entry, which only a family's adapter runs",
    cases: [
      // In every layer, the ones that may import the core included, and in its tests.
      [`${CLI}/src/workflow/runtime.ts`, `${C7_CORE}/runtime`, [CLI_RUNTIME]],
      [CLI_SRC, `${C7_CORE}/runtime`, [CLI_CORE_LAYERS, CLI_RUNTIME]],
      [`${CLI}/src/workflow/runtime.test.ts`, `${C7_CORE}/runtime`, [CLI_RUNTIME]],
      [`${CLI}/test/support/runtime.ts`, `${C7_CORE}/runtime`, [CLI_RUNTIME]],
      [`${CLI}/scripts/runtime.ts`, `${C7_CORE}/runtime`, [CLI_CORE_LAYERS, CLI_RUNTIME]],
      // Its build resolved through the CLI's own link (shape 2), by a type too, and a relative
      // escape.
      [`${CLI}/src/workflow/runtime-build.ts`, `${C7_CORE}/dist/runtime/index.js`, [CLI_RUNTIME]],
      [
        `${CLI}/src/engine-port/runtime.ts`,
        `${C7_CORE}/dist/runtime/index.js`,
        [CLI_RUNTIME],
        "type",
      ],
      [
        `${CLI}/src/workflow/escape-runtime.ts`,
        "../../../../packages/connectors/c7/c7-core/src/runtime/json-view.ts",
        [CLI_RUNTIME, DEEP, HEADLESS],
      ],
      // Anchored: a look-alike subpath and the other entries stay the CLI's to bundle.
      [`${CLI}/src/workflow/runtimes.ts`, `${C7_CORE}/runtimes`, []],
      [`${CLI}/src/workflow/routes.ts`, `${C7_CORE}/routes`, []],
      // Allowed: the C7 adapter runs it.
      [`${C7_ADAPTER}/src/engine-rest/runtime.ts`, `${C7_CORE}/runtime`, []],
    ],
  },
  {
    rule: NO_TESTING,
    title: "shipped code imports no ./testing entry, a package's own src/testing included",
    cases: [
      [`${CLI}/src/workflow/fixture.ts`, `${C7_CORE}/testing`, [NO_TESTING]],
      [
        `${ENGINE_CONNECTOR}/src/lib/core-adapter/composites.ts`,
        `${C7_CORE}/testing`,
        [NO_TESTING],
      ],
      [ENGINE_CONNECTOR_SRC, `${C7_CORE}/testing`, [NO_TESTING]],
      // pulse-ui/testing reads files and parses TypeScript: no shipped module imports it.
      [`${SHELL}/src/ui/brand.ts`, "@miragon/pulse-ui/testing", [NO_TESTING]],
      [`${SERVER}/src/ui/brand.ts`, "@miragon/pulse-ui/testing", [NO_TESTING]],
      [`${BILLING_CONNECTOR}/src/widgets/brand.ts`, "@miragon/pulse-ui/testing", [NO_TESTING]],
      [`${EXT}/src/brand.ts`, "@miragon/pulse-ui/testing", [NO_TESTING]],
      // A package's own testing tree, by relative path.
      [C7_SRC, "./testing/fixture.ts", [NO_TESTING]],
      [`${C7}/src/inspect.ts`, "./testing/fixture.ts", [NO_TESTING], "type"],
      [`${UI}/src/kit/scan.ts`, "../testing/glyphs.ts", [NO_TESTING]],
      // test-support may import ./testing, so shipped code may not import test-support.
      [`${CLI}/src/workflow/support.ts`, "./test-support/fixture.ts", [NO_TESTING]],
      // From a lib folder it is an edge up into src/tools as well.
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/x.ts`,
        "../../tools/test-support/fake-engine.ts",
        [NO_TESTING, POINT_DOWN],
      ],
      [`${SHELL}/src/boot.ts`, "./composition.test-support.ts", [NO_TESTING]],
      [`${CLI}/src/workflow/test-support/fixture.ts`, `${C7_CORE}/testing`, []],
      // A test file of its own tree is cli-not-to-test's.
      [`${C7}/src/to-test.ts`, "./a.test.ts", [CLI_NOT_TEST]],
      // Anchored: a look-alike subpath is no ./testing entry.
      [`${SHELL}/src/ui/kit.ts`, "@miragon/pulse-ui/testing-kit", []],
      // Allowed: tests, their test-support, test/ trees and a ./testing entry itself.
      [`${CLI}/test/support/fixture.ts`, `${C7_CORE}/testing`, []],
      [
        `${ENGINE_CONNECTOR}/src/lib/core-adapter/composites.wire.test.ts`,
        `${C7_CORE}/testing`,
        [],
      ],
      [`${ENGINE_CONNECTOR}/src/tools/test-support/fake-engine.ts`, `${C7_CORE}/testing`, []],
      [`${SHELL}/src/testing/glossary.ts`, "@miragon/pulse-ui/testing", []],
      [`${SHELL}/src/composition.test-support.ts`, "@miragon/pulse-ui/testing", []],
      [`${SERVER}/src/brand.test.ts`, "@miragon/pulse-ui/testing", []],
      [`${UI}/src/testing/index.ts`, "./glyphs.ts", []],
      [`${C7}/src/testing/routes.ts`, "./fixture.ts", []],
      [`${C7}/src/testing/port.ts`, "../lib.ts", []],
      [`${C7}/src/b.test.ts`, "./testing/fixture.ts", []],
    ],
  },
  {
    rule: APP_APP,
    title: "an app never imports an app",
    cases: [
      [CLI_SRC, "@miragon/pulse-mcp-server", [APP_APP, HEADLESS]],
      [EXT_SRC, "@miragon/pulse-mcp-server/src/setup", [APP_APP]],
      [`${CLI}/src/escape-app.ts`, "../../mcp-server/src/target.ts", [APP_APP, DEEP]],
      // Its own npm name is no way around the rule either: import own modules relatively.
      [`${SERVER}/src/self.ts`, "@miragon/pulse-mcp-server", [APP_APP]],
      [`${EXT}/src/self.ts`, "pulse-cockpit", [APP_APP]],
      [`${CLI}/src/self.ts`, "@miragon/pulse-cli/commands", [APP_APP, HEADLESS]],
      // The MCP server's composition stays legal.
      [SERVER_SRC, "@miragon/pulse-widget-shell", []],
      [SERVER_SRC, "@miragon/pulse-widget-shell/server", []],
      [SERVER_SRC, "@miragon/pulse-engine-connector", []],
      [SERVER_SRC, "@miragon/pulse-billing-connector", []],
      [SERVER_SRC, "react", []],
      [SERVER_SRC, "zod", []],
      [SERVER_SRC, "@modelcontextprotocol/server", []],
      [SERVER_SRC, "./lib.ts", []],
    ],
  },
  {
    rule: NO_APP,
    title: "no package imports an app",
    cases: [
      // The app rules own every edge into an app: core, pulse-ui and the clients name none.
      [SHELL_SRC, "@miragon/pulse-mcp-server", [NO_APP]],
      [`${SHELL}/src/escape-app.ts`, "../../../../apps/mcp-server/src/target.ts", [NO_APP, DEEP]],
      [`${UI}/src/escape-app.ts`, "../../../../apps/mcp-server/src/target.ts", [NO_APP, DEEP]],
      [
        `${C7_CLIENT}/src/escape-app.ts`,
        "../../../../../apps/mcp-server/src/target.ts",
        [NO_APP, DEEP],
      ],
      [SHELL_SRC, "pulse-cockpit", [NO_APP]],
      [UI_SRC, "pulse-cockpit", [NO_APP]],
      [C7_CLIENT_SRC, "pulse-cockpit", [NO_APP]],
      [C7_CLIENT_SRC, "@miragon/pulse-mcp-server", [CLIENT_LEAF, NO_APP]],
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-mcp-server", [NO_APP]],
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-cli", [NO_APP]],
      [ENGINE_CONNECTOR_SRC, "pulse-cockpit", [NO_APP]],
      // A package named like the server is no app.
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-mcp-server-kit", []],
      // A package's tests (its test/ folder, cruised since engine-core's left the extension's
      // closed world) reach no app and no other package's sources either; their own package's
      // sources, its ./testing tree and their runner are theirs.
      [
        `${ENGINE_CORE}/test/escape-app.test.ts`,
        "../../../../../apps/mcp-server/src/target.ts",
        [NO_APP, DEEP],
      ],
      [`${ENGINE_CORE}/test/support/escape.ts`, "../../../../c7/c7-core/src/target.ts", [DEEP]],
      [`${ENGINE_CORE}/test/kit.test.ts`, "../src/index.ts", []],
      [`${ENGINE_CORE}/test/support/harness.ts`, "../../src/testing/index.ts", []],
      [`${ENGINE_CORE}/test/support/harness.ts`, "vitest", []],
      [`${HTTP}/test/escape-app.ts`, "../../../../apps/mcp-server/src/target.ts", [NO_APP, DEEP]],
      [`${PROFILE}/test/escape.test.ts`, "../../ui/src/target.ts", [DEEP]],
      // A connector package's scripts/ (c7-core's spec and route generator) likewise: no app,
      // no other package's sources, its own package's sources are its own.
      [`${C7}/scripts/escape-app.ts`, "../../../../../apps/cli/scripts/target.ts", [NO_APP, DEEP]],
      [`${C7}/scripts/escape.ts`, "../../c7-client/src/target.ts", [CLIENT_USERS, DEEP]],
      [`${C7}/scripts/generate.ts`, "../src/target.ts", []],
    ],
  },
  {
    rule: CORE,
    title: "packages/core reaches up into no connector, client or app",
    cases: [
      [SHELL_SRC, "@miragon/pulse-engine-connector", [CORE]],
      [SHELL_SRC, "@miragon/pulse-billing-client", [CORE, CLIENT_USERS]],
      // React and the kit are the view half's (the server half is widget-shell-server-headless's).
      [`${SHELL}/src/ui/view.ts`, "react", []],
      [SHELL_SRC, "zod", []],
      [SHELL_SRC, "@modelcontextprotocol/server", []],
      [SHELL_SRC, "hono", []],
      [`${SHELL}/src/ui/view.ts`, "@miragon/pulse-ui", []],
      [SHELL_SRC, "@miragon/pulse-mcp-server-kit", []],
      // The board builder answers to its own rule, the board package's tests to
      // board-tests-build-on-the-engine-contract; the rest of the board package to this one.
      [`${BOARD}/src/builder/engine.ts`, ENGINE_CORE_NAME, []],
      [`${BOARD}/test/builder/kit.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [`${BOARD}/src/testing/connector.ts`, "@miragon/pulse-engine-connector", [CORE, BOARD_LEAF]],
      // The screens' builder and tests answer to their own rules, the rest of the package to this.
      [`${SCREENS}/src/builder/engine.ts`, ENGINE_CORE_NAME, []],
      [`${SCREENS}/test/builder/kit.ts`, `${ENGINE_CORE_NAME}/testing`, []],
      [
        `${SCREENS}/src/testing/connector.ts`,
        "@miragon/pulse-engine-connector",
        [CORE, SCREENS_LEAF],
      ],
    ],
  },
  {
    rule: UI_LEAF,
    title: "pulse-ui imports no workspace package and nothing of the MCP stack",
    cases: [
      [UI_SRC, "@miragon/pulse-widget-shell", [UI_LEAF]],
      [UI_SRC, "@miragon/pulse-widget-shell/widgets", [UI_LEAF]],
      [UI_SRC, "@miragon/pulse-engine-connector", [CORE, UI_LEAF]],
      [UI_SRC, "@miragon/pulse-billing-client", [CORE, UI_LEAF, CLIENT_USERS]],
      // A scoped app name is a workspace package name as well: the leaf rule bites with the app rule.
      [UI_SRC, "@miragon/pulse-mcp-server", [NO_APP, UI_LEAF]],
      ...[
        "@modelcontextprotocol/server",
        "@modelcontextprotocol/ext-apps/server",
        "hono",
        "jose",
        "@tanstack/react-query",
        "zod",
        "prom-client",
      ].map((spec) => [UI_SRC, spec, [UI_LEAF]]),
      // The MCP Apps runtime is the host adapter's rule as well.
      [UI_SRC, "@modelcontextprotocol/ext-apps", [UI_LEAF, EXT_APPS]],
      [`${UI}/src/escape.ts`, "../../widget-shell/src/target.ts", [UI_LEAF, DEEP]],
      // Allowed: React, Lucide, its own modules; every Pulse package may import it.
      [UI_SRC, "react", []],
      [UI_SRC, "react-dom/client", []],
      [UI_SRC, "lucide-react", []],
      [UI_SRC, "./lib.ts", []],
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-ui", []],
      [SERVER_SRC, "@miragon/pulse-ui", []],
    ],
  },
  {
    rule: UI_BPMN,
    title: "pulse-ui's BPMN entry alone imports bpmn-js, and the rest of the kit never imports it",
    cases: [
      [UI_SRC, "bpmn-js", [UI_BPMN]],
      [`${UI}/src/kit/to-viewer.ts`, "bpmn-js/lib/NavigatedViewer", [UI_BPMN]],
      [`${UI}/src/kit/to-diagram.ts`, "diagram-js", [UI_BPMN]],
      [`${UI}/src/kit/to-entry.ts`, "../bpmn/diagram.ts", [UI_BPMN]],
      [`${UI}/src/kit/to-entry-type.ts`, "../bpmn/diagram.ts", [UI_BPMN], "type"],
      // Allowed: the entry itself, a workspace package of a Pulse UI importing the entry.
      [`${UI}/src/bpmn/viewer.ts`, "bpmn-js/lib/NavigatedViewer", []],
      [`${UI}/src/bpmn/index.ts`, "./diagram.ts", []],
      [`${UI}/src/bpmn/diagram.test.tsx`, "bpmn-js", []],
    ],
  },
  {
    rule: UI_BPMN_ROOT,
    title: "pulse-ui's BPMN entry reaches the rest of the kit through its root entry alone",
    cases: [
      [`${UI}/src/bpmn/to-lib.ts`, "../lib.ts", [UI_BPMN_ROOT]],
      [`${UI}/src/bpmn/to-lib-type.ts`, "../lib.ts", [UI_BPMN_ROOT], "type"],
      [`${UI}/src/bpmn/to-tones.ts`, "../tones/situations.ts", [UI_BPMN_ROOT]],
      [`${UI}/src/bpmn/to-testing.ts`, "../testing/glyphs.ts", [NO_TESTING, UI_BPMN_ROOT]],
      ...["radix-ui", "tailwind-merge", "node:fs"].map((spec) => [
        `${UI}/src/bpmn/to-npm.ts`,
        spec,
        [UI_BPMN_ROOT],
      ]),
      // A workspace package: the leaf rule bites as well.
      [`${UI}/src/bpmn/to-shell.ts`, "@miragon/pulse-widget-shell", [UI_LEAF, UI_BPMN_ROOT]],
      // Allowed: its own folder, the root entry, React, Lucide, bpmn-js; its tests.
      [`${UI}/src/bpmn/diagram.tsx`, "../index.ts", []],
      [`${UI}/src/bpmn/diagram.tsx`, "./marks.ts", []],
      ...["react", "react-dom", "lucide-react", "bpmn-js/lib/NavigatedViewer"].map((spec) => [
        `${UI}/src/bpmn/diagram.tsx`,
        spec,
        [],
      ]),
      [`${UI}/src/bpmn/diagram.test.tsx`, "../testing/glyphs.ts", []],
    ],
  },
  {
    rule: UI_FOUNDATION,
    title: "pulse-ui's framework-free entries import only their own folder",
    cases: [
      // React and the kit's own libraries are the kit's, never its foundation's; nor a built-in.
      ...["react", "lucide-react", "radix-ui", "tailwind-merge", "node:fs"].map((spec) => [
        `${UI}/src/tones/to-npm.ts`,
        spec,
        [UI_FOUNDATION],
      ]),
      // Another file of the kit, at runtime or for a type, its ./testing tree too.
      [`${UI}/src/tones/to-kit.ts`, "../lib.ts", [UI_FOUNDATION]],
      [`${UI}/src/tones/to-kit-type.ts`, "../lib.ts", [UI_FOUNDATION], "type"],
      [`${UI}/src/tones/to-testing.ts`, "../testing/glyphs.ts", [NO_TESTING, UI_FOUNDATION]],
      // Each entry only its own folder: the formatters never reach into the tones, nor back.
      [`${UI}/src/format/to-tones.ts`, "../tones/situations.ts", [UI_FOUNDATION]],
      [`${UI}/src/tones/to-format.ts`, "../format/numbers.ts", [UI_FOUNDATION]],
      [`${UI}/src/format/to-kit.ts`, "../lib.ts", [UI_FOUNDATION]],
      ...["react", "node:fs"].map((spec) => [`${UI}/src/format/to-npm.ts`, spec, [UI_FOUNDATION]]),
      // A workspace package: the leaf rule bites as well.
      [`${UI}/src/tones/to-shell.ts`, "@miragon/pulse-widget-shell", [UI_FOUNDATION, UI_LEAF]],
      [
        `${UI}/src/tones/escape.ts`,
        "../../../widget-shell/src/target.ts",
        [DEEP, UI_FOUNDATION, UI_LEAF],
      ],
      // Allowed: its own folder, its tests; the kit imports it, and so does the extension.
      [`${UI}/src/tones/index.ts`, "./situations.ts", []],
      [`${UI}/src/tones/situations.test.ts`, "vitest", []],
      [`${UI}/src/lib/tone-utils.ts`, "../tones/situations.ts", []],
      [UI_SRC, "./tones/situations.ts", []],
      [`${RUNTIME_VIEW}/src/webview/tone.ts`, "@miragon/pulse-ui/tones", []],
      [`${RUNTIME_VIEW}/src/core/tone.ts`, "@miragon/pulse-ui/tones", [], "type"],
      [`${UI}/src/format/duration.ts`, "./numbers.ts", []],
      [`${UI}/src/format/format.test.ts`, "vitest", []],
      [`${UI}/src/kit/log-text.tsx`, "../format/numbers.ts", []],
      [UI_SRC, "./format/numbers.ts", []],
      [`${RUNTIME_VIEW}/src/webview/format/time-labels.ts`, "@miragon/pulse-ui/format", []],
      [`${RUNTIME_VIEW}/src/core/views/labels.ts`, "@miragon/pulse-ui/format", []],
      // The glossary a browser loads as it is: none of the brand gates' Node stack, no other entry.
      ...["typescript", "node:fs", "react"].map((spec) => [
        `${UI}/src/glossary/to-npm.ts`,
        spec,
        [UI_FOUNDATION],
      ]),
      [`${UI}/src/glossary/to-testing.ts`, "../testing/glyphs.ts", [NO_TESTING, UI_FOUNDATION]],
      [`${UI}/src/glossary/to-format.ts`, "../format/numbers.ts", [UI_FOUNDATION]],
      [`${UI}/src/glossary/to-kit-type.ts`, "../lib.ts", [UI_FOUNDATION], "type"],
      // Allowed: its own folder and its tests; ./testing hands it out, and shipped code may use it.
      [`${UI}/src/glossary/index.ts`, "./rules.ts", []],
      [`${UI}/src/glossary/glossary-page.test.ts`, "prettier", []],
      [`${UI}/src/testing/glossary.ts`, "../glossary/index.ts", []],
      [`${UI}/src/testing/catalog-text.ts`, "../glossary/catalog.ts", []],
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-ui/glossary", []],
    ],
  },
  {
    rule: SHELL_VIEWS,
    title: "widget-shell's view half imports only itself, the protocol and the view stack",
    cases: [
      // The server half, by path, at runtime or for a type.
      [`${SHELL}/src/ui/to-server.ts`, "../composed-server.ts", [SHELL_VIEWS]],
      [`${SHELL}/src/ui/to-server-type.ts`, "../tool-registrar.ts", [SHELL_VIEWS], "type"],
      [`${SHELL}/src/ui/to-server-dynamic.ts`, "../composed-server.ts", [SHELL_VIEWS], "dynamic"],
      [`${SHELL}/src/ui/deep/to-server.ts`, "../../tool-registrar.ts", [SHELL_VIEWS]],
      // Its own `/server` entry, Node built-ins and the server packages.
      ...[
        "@miragon/pulse-widget-shell/server",
        "node:fs",
        "@modelcontextprotocol/server",
        "@modelcontextprotocol/node",
        // ext-apps' server half is server code, not the view stack's runtime.
        "@modelcontextprotocol/ext-apps/server",
        "hono",
        "jose",
        "prom-client",
        "zod",
        "commander",
        // Anchored: a look-alike of an allowed name is no view-stack package.
        "reactive",
      ].map((spec) => [`${SHELL}/src/ui/server-stack.ts`, spec, [SHELL_VIEWS]]),
      [`${SHELL}/src/ui/to-connector.ts`, "@miragon/pulse-engine-connector", [CORE, SHELL_VIEWS]],
      [`${SHELL}/src/ui/to-testing.ts`, "../testing/glossary.ts", [NO_TESTING, SHELL_VIEWS]],
      // Allowed: its own modules, the protocol and the view stack.
      [`${SHELL}/src/ui/view.ts`, "./lib.ts", []],
      [`${SHELL}/src/ui/view.ts`, "../protocol/tool-result.ts", []],
      [`${SHELL}/src/ui/view-type.ts`, "../protocol/view-name.ts", [], "type"],
      ...[
        "react-dom/client",
        "lucide-react",
        "@tanstack/react-query",
        "bpmn-js/lib/NavigatedViewer",
        "diagram-js",
      ].map((spec) => [`${SHELL}/src/ui/view.ts`, spec, []]),
      // The MCP Apps runtime is view stack, in the host adapter alone.
      [`${SHELL}/src/ui/view-runtime.ts`, "@modelcontextprotocol/ext-apps", []],
      // Tests and test-support run in Node: exempt.
      [`${SHELL}/src/ui/brand.test.ts`, "node:fs", []],
      [`${SHELL}/src/ui/view.test.tsx`, "../composed-server.ts", []],
      [`${SHELL}/src/ui/host.test-support.ts`, "@modelcontextprotocol/server", []],
    ],
  },
  {
    rule: SHELL_HEADLESS,
    title: "widget-shell's server half never imports the view half or React",
    cases: [
      [`${SHELL}/src/boot.ts`, "./ui/target.ts", [SHELL_HEADLESS]],
      [`${SHELL}/src/boot-type.ts`, "./ui/lib.ts", [SHELL_HEADLESS], "type"],
      [`${SHELL}/src/boot-dynamic.ts`, "./ui/target.ts", [SHELL_HEADLESS], "dynamic"],
      [`${SHELL}/src/testing-free/nested.ts`, "../ui/target.ts", [SHELL_HEADLESS]],
      ...[
        "react",
        "react-dom/server",
        "lucide-react",
        "@tanstack/react-query",
        "@miragon/pulse-ui",
        "bpmn-js",
        "diagram-js",
      ].map((spec) => [`${SHELL}/src/view-stack.ts`, spec, [SHELL_HEADLESS]]),
      // The MCP Apps runtime is view stack (and the host adapter's rule).
      ...[
        "@modelcontextprotocol/ext-apps",
        "@modelcontextprotocol/ext-apps/react",
        "@modelcontextprotocol/ext-apps/app-bridge",
      ].map((spec) => [`${SHELL}/src/view-stack.ts`, spec, [SHELL_HEADLESS, EXT_APPS]]),
      [`${SHELL}/src/view-stack.ts`, "@miragon/pulse-ui/testing", [NO_TESTING, SHELL_HEADLESS]],
      // Allowed: the protocol, the server stack, Node built-ins; the server's own modules.
      [`${SHELL}/src/server-entry.ts`, "./protocol/tool-result.ts", []],
      [`${SHELL}/src/server-entry.ts`, "./composed-server.ts", []],
      ...[
        "@modelcontextprotocol/server",
        "@modelcontextprotocol/node",
        "@modelcontextprotocol/ext-apps/server",
        "hono",
        "jose",
      ].map((spec) => [`${SHELL}/src/server-entry.ts`, spec, []]),
      [`${SHELL}/src/server-entry.ts`, "prom-client", []],
      [`${SHELL}/src/server-entry.ts`, "node:http", []],
      // Look-alikes of the view stack are none of it.
      [`${SHELL}/src/server-entry.ts`, "reactive", []],
      // Tests, test-support and the ./testing entry are exempt.
      [`${SHELL}/src/fonts.test.ts`, "@miragon/pulse-ui", []],
      [`${SHELL}/src/brand.test.ts`, "./ui/target.ts", []],
      [`${SHELL}/src/composition.test-support.ts`, "react", []],
      [`${SHELL}/src/testing/glossary.ts`, "react", []],
    ],
  },
  {
    rule: SHELL_PROTOCOL,
    title: "widget-shell's protocol imports nothing but itself",
    cases: [
      // Either half, by path, at runtime or for a type.
      [`${SHELL}/src/protocol/to-server.ts`, "../composed-server.ts", [SHELL_PROTOCOL]],
      [`${SHELL}/src/protocol/to-views.ts`, "../ui/target.ts", [SHELL_PROTOCOL]],
      [`${SHELL}/src/protocol/to-views-type.ts`, "../ui/lib.ts", [SHELL_PROTOCOL], "type"],
      // Any npm package (the view stack and the server stack alike) and any Node built-in.
      ...["react", "@miragon/pulse-ui", "@modelcontextprotocol/server", "zod", "node:crypto"].map(
        (spec) => [`${SHELL}/src/protocol/to-npm.ts`, spec, [SHELL_PROTOCOL]],
      ),
      // Neither half's rule fires on the protocol: each rule has one subject.
      [`${SHELL}/src/protocol/to-mcp-server.ts`, "@modelcontextprotocol/server", [SHELL_PROTOCOL]],
      // Allowed: another protocol module.
      [`${SHELL}/src/protocol/tool-result-reader.ts`, "./view-name.ts", []],
      // Its tests run in Node: exempt.
      [`${SHELL}/src/protocol/tool-result.test.ts`, "node:fs", []],
    ],
  },
  {
    rule: SHELL_CLAUDE,
    title: "nothing outside widget-shell's Claude artifact entry imports it, in any shape",
    cases: [
      // The rest of widget-shell: the view half (the page reads too), at runtime or for a type,
      // the server half and the protocol.
      [`${SHELL}/src/ui/to-claude.ts`, "./claude-artifact/target.ts", [SHELL_CLAUDE]],
      [`${SHELL}/src/ui/to-claude-type.ts`, "./claude-artifact/target.ts", [SHELL_CLAUDE], "type"],
      [`${SHELL}/src/ui/page-reads/to-claude.ts`, "../claude-artifact/target.ts", [SHELL_CLAUDE]],
      [
        `${SHELL}/src/to-claude.ts`,
        "./ui/claude-artifact/target.ts",
        [SHELL_HEADLESS, SHELL_CLAUDE],
      ],
      [
        `${SHELL}/src/protocol/to-claude.ts`,
        "../ui/claude-artifact/target.ts",
        [SHELL_PROTOCOL, SHELL_CLAUDE],
      ],
      // A connector's widgets, the web app and the MCP server's view bundle, by its entry (shape 3).
      [
        `${ENGINE_CONNECTOR}/src/widgets/claude.tsx`,
        "@miragon/pulse-widget-shell/claude-artifact",
        [WIDGETS_BROWSER, SHELL_CLAUDE],
      ],
      [WEB_SRC, "@miragon/pulse-widget-shell/claude-artifact", [WEB_PAGE, SHELL_CLAUDE]],
      [`${SERVER}/src/ui/claude.ts`, "@miragon/pulse-widget-shell/claude-artifact", [SHELL_CLAUDE]],
      // By its tree (shape 1), and deep through the importer's node_modules into its src or its
      // build (shape 2), which no other rule sees.
      [
        `${WEB}/src/escape-claude.ts`,
        "../../../packages/core/widget-shell/src/ui/claude-artifact/target.ts",
        [DEEP, WEB_PAGE, SHELL_CLAUDE],
      ],
      [
        `${SERVER}/src/ui/deep-claude.ts`,
        "@miragon/pulse-widget-shell/src/ui/claude-artifact/target.ts",
        [SHELL_CLAUDE],
      ],
      [
        `${SERVER}/src/ui/deep-claude-build.ts`,
        "@miragon/pulse-widget-shell/dist/ui/claude-artifact/index.js",
        [SHELL_CLAUDE],
      ],
      // Allowed: the entry's own modules, and what it builds on.
      [`${SHELL}/src/ui/claude-artifact/caller.ts`, "./target.ts", []],
      [`${SHELL}/src/ui/claude-artifact/caller.ts`, "../lib.ts", []],
      [`${SHELL}/src/ui/claude-artifact/caller.ts`, "../../protocol/tool-result.ts", [], "type"],
      // Tests and test-support run the entry: exempt.
      [`${SHELL}/src/ui/kit-words.test.ts`, "./claude-artifact/target.ts", []],
      [`${SHELL}/src/ui/page.test-support.tsx`, "./claude-artifact/target.ts", []],
      [`${WEB}/src/page.test.tsx`, "@miragon/pulse-widget-shell/claude-artifact", []],
      // Anchored: a look-alike of its folder or its entry is none of it.
      [`${SHELL}/src/ui/look-alike.ts`, "./claude-artifacts.ts", []],
      [`${WEB}/src/look-alike.ts`, "@miragon/pulse-widget-shell/claude-artifacts", [WEB_PAGE]],
    ],
  },
  {
    rule: EXT_APPS,
    title: "only widget-shell's host adapter imports the MCP Apps runtime, in any form",
    cases: [
      // A connector's widgets: the view-stack allowlist lets the runtime through, this rule not.
      ...[
        "@modelcontextprotocol/ext-apps",
        "@modelcontextprotocol/ext-apps/react",
        "@modelcontextprotocol/ext-apps/app-bridge",
      ].map((spec) => [`${ENGINE_CONNECTOR}/src/widgets/host.tsx`, spec, [EXT_APPS]]),
      // What ESLint's no-restricted-imports does not see: a dynamic import(); and a type alone.
      [
        `${BILLING_CONNECTOR}/src/widgets/dynamic-host.tsx`,
        "@modelcontextprotocol/ext-apps",
        [EXT_APPS],
        "dynamic",
      ],
      [
        `${BILLING_CONNECTOR}/src/widgets/host-type.ts`,
        "@modelcontextprotocol/ext-apps",
        [EXT_APPS],
        "type",
      ],
      // The rest of widget-shell's view half, its tests and the server app's host bundle.
      [`${SHELL}/src/ui/view-host.tsx`, "@modelcontextprotocol/ext-apps", [EXT_APPS]],
      [`${SHELL}/src/ui/view-root.test.tsx`, "@modelcontextprotocol/ext-apps", [EXT_APPS]],
      [`${SERVER}/src/ui/main.tsx`, "@modelcontextprotocol/ext-apps/react", [EXT_APPS]],
      // Allowed: the adapter, in any form.
      [`${SHELL}/src/ui/view-runtime.ts`, "@modelcontextprotocol/ext-apps/app-with-deps", []],
      [`${SHELL}/src/ui/ext-apps-host.tsx`, "@modelcontextprotocol/ext-apps", [], "type"],
      [`${SHELL}/src/ui/view-root.tsx`, "@modelcontextprotocol/ext-apps", [], "dynamic"],
      // Allowed: ext-apps' server half where server code runs, and a look-alike package.
      [
        `${ENGINE_CONNECTOR}/src/widget-tools/cockpit.ts`,
        "@modelcontextprotocol/ext-apps/server",
        [],
      ],
      [`${SHELL}/src/view-resource.ts`, "@modelcontextprotocol/ext-apps/server", []],
      [SERVER_SRC, "@modelcontextprotocol/ext-apps-extra", []],
    ],
  },
  {
    rule: WIDGETS_BROWSER,
    title:
      "a connector's widgets and its src/lib/shared import only browser code at runtime (an allowlist)",
    cases: [
      ...[
        "../tools/target.ts",
        "../data/target.ts",
        "../widget-tools/target.ts",
        "../widget-tools.ts",
        "../plugin.ts",
        "../module.ts",
        "../feed-contracts.ts",
        // Server modules no directory names: the package root, the instructions, the providers.
        "../index.ts",
        "../instructions.ts",
        "../engine-provider.ts",
        "../providers/target.ts",
        "@miragon/pulse-c7-client",
        "@miragon/pulse-c7-client/sdk",
        "@miragon/pulse-widget-shell/server",
        // Server packages and Node built-ins.
        "@modelcontextprotocol/server",
        "@modelcontextprotocol/ext-apps/server",
        "hono",
        "zod",
        "node:fs",
        // Anchored: a look-alike of an allowed name is no view-stack package.
        "reactive",
      ].map((spec) => [`${ENGINE_CONNECTOR}/src/widgets/server-code.tsx`, spec, [WIDGETS_BROWSER]]),
      [`${ENGINE_CONNECTOR}/src/widgets/nested/deep.ts`, "../../data/target.ts", [WIDGETS_BROWSER]],
      [
        `${ENGINE_CONNECTOR}/src/widgets/dynamic.ts`,
        "../tools/target.ts",
        [WIDGETS_BROWSER],
        "dynamic",
      ],
      [
        `${ENGINE_CONNECTOR}/src/widgets/escape-client.ts`,
        "../../../../c7/c7-client/src/target.ts",
        [DEEP, WIDGETS_BROWSER],
      ],
      [
        `${ENGINE_CONNECTOR}/src/widgets/escape-shell.ts`,
        "../../../../../core/widget-shell/src/composed-server.ts",
        [DEEP, WIDGETS_BROWSER],
      ],
      [`${BILLING_CONNECTOR}/src/widgets/server-code.tsx`, "../tools/target.ts", [WIDGETS_BROWSER]],
      [
        `${BILLING_CONNECTOR}/src/widgets/server-code.tsx`,
        "@miragon/pulse-billing-client",
        [WIDGETS_BROWSER],
      ],
      [`${BILLING_CONNECTOR}/src/widgets/server-code.tsx`, "../instructions.ts", [WIDGETS_BROWSER]],
      [`${BILLING_CONNECTOR}/src/widgets/server-code.tsx`, "../summary.ts", [WIDGETS_BROWSER]],
      // No file is exempt by name any more: the shared folder is every connector's, by role.
      [`${BILLING_CONNECTOR}/src/widgets/view.tsx`, "../lib/shared/environments.ts", []],
      // Another family's client is no browser code either (and connectors-own-their-family's).
      [
        `${BILLING_CONNECTOR}/src/widgets/engine-sdk.ts`,
        "@miragon/pulse-c7-client",
        [OWN_FAMILY, WIDGETS_BROWSER],
      ],
      // Allowed: type-only edges to the server side (view-model and feed types).
      ...[
        "../tools/target.ts",
        "../data/target.ts",
        "../feed-contracts.ts",
        "@miragon/pulse-c7-client",
      ].map((spec) => [`${ENGINE_CONNECTOR}/src/widgets/types.ts`, spec, [], "type"]),
      [`${BILLING_CONNECTOR}/src/widgets/types.ts`, "@miragon/pulse-billing-client", [], "type"],
      // Allowed at runtime: the widgets' own modules, the shared words, names and view models, the
      // shared lib folder, widget-shell's view half and the view stack.
      ...[
        "./lib/engine-action.ts",
        "../view-models.ts",
        "../view-models.health.ts",
        "../tool-names.ts",
        "../messages/use-t.ts",
        "../lib/shared/environments.ts",
        "@miragon/pulse-widget-shell/widgets",
        "@miragon/pulse-ui",
        "react",
        "react-dom/client",
        "lucide-react",
        "@tanstack/react-query",
      ].map((spec) => [`${ENGINE_CONNECTOR}/src/widgets/view.tsx`, spec, []]),
      [`${BILLING_CONNECTOR}/src/widgets/view.tsx`, "../bpmn-names.ts", []],
      // Tests and their test-support boot the plugin and fake the engine: exempt.
      [`${ENGINE_CONNECTOR}/src/widgets/views.test.tsx`, "../plugin.ts", []],
      [
        `${ENGINE_CONNECTOR}/src/widgets/lib/hand-off.test-support.ts`,
        "../../tools/test-support/fake-engine.ts",
        [],
      ],
      // src/lib/shared is held to the same allowlist: what it imports reaches every view bundle.
      ...[
        "../engine/with-engine.ts",
        "../../data/target.ts",
        "@miragon/pulse-c7-client",
        "@miragon/pulse-widget-shell/server",
        "zod",
        "node:fs",
      ].map((spec) => [`${ENGINE_CONNECTOR}/src/lib/shared/leak.ts`, spec, [WIDGETS_BROWSER]]),
      // The connector's root is server code above the lib folders: both rules.
      [
        `${ENGINE_CONNECTOR}/src/lib/shared/leak.ts`,
        "../../plugin.ts",
        [POINT_DOWN, WIDGETS_BROWSER],
      ],
      [`${ENGINE_CONNECTOR}/src/lib/shared/types.ts`, "../engine/with-engine.ts", [], "type"],
      ...[
        "./task-completion.ts",
        "../../tool-names.ts",
        "../../messages/use-t.ts",
        "@miragon/pulse-widget-shell/widgets",
        "react",
      ].map((spec) => [`${ENGINE_CONNECTOR}/src/lib/shared/fine.ts`, spec, []]),
      [`${ENGINE_CONNECTOR}/src/lib/shared/environments.test.ts`, "vitest", []],
      // The server side imports its own server code freely.
      [`${ENGINE_CONNECTOR}/src/widget-tools/cockpit.ts`, "../data/target.ts", []],
      [`${ENGINE_CONNECTOR}/src/tools/engines.ts`, "../lib/shared/environments.ts", []],
    ],
  },
  {
    rule: WIDGETS_SHARED_LIB,
    title: "of a connector's lib folders its widgets import only src/lib/shared, types included",
    cases: [
      ...[
        "../lib/engine/with-engine.ts",
        "../lib/mcp/toolsets.ts",
        "../lib/core-adapter/composites.ts",
      ].map((spec) => [
        `${ENGINE_CONNECTOR}/src/widgets/server-types.ts`,
        spec,
        [WIDGETS_SHARED_LIB],
        "type",
      ]),
      // At runtime it is server code as well.
      [
        `${ENGINE_CONNECTOR}/src/widgets/server-lib.ts`,
        "../lib/engine/with-engine.ts",
        [WIDGETS_BROWSER, WIDGETS_SHARED_LIB],
      ],
      [
        `${ENGINE_CONNECTOR}/src/widgets/nested/deep-lib.ts`,
        "../../lib/mcp/toolsets.ts",
        [WIDGETS_BROWSER, WIDGETS_SHARED_LIB],
        "dynamic",
      ],
      // Anchored on the folder: a look-alike of shared/ is no shared folder.
      [
        `${ENGINE_CONNECTOR}/src/widgets/look-alike.ts`,
        "../lib/shared-server/target.ts",
        [WIDGETS_BROWSER, WIDGETS_SHARED_LIB],
      ],
      // Keyed on the role: any connector's widgets.
      [
        `${BILLING_CONNECTOR}/src/widgets/server-lib.ts`,
        "../lib/engine/target.ts",
        [WIDGETS_BROWSER, WIDGETS_SHARED_LIB],
      ],
      // Allowed: the shared folder, at runtime and as a type.
      [
        `${ENGINE_CONNECTOR}/src/widgets/shared-types.ts`,
        "../lib/shared/task-completion.ts",
        [],
        "type",
      ],
      [`${ENGINE_CONNECTOR}/src/widgets/shared-lib.ts`, "../lib/shared/environments.ts", []],
      // Tests and their test-support read the toolsets to render each surface: exempt.
      [`${ENGINE_CONNECTOR}/src/widgets/remediation.test.ts`, "../lib/mcp/toolsets.ts", [], "type"],
      [
        `${ENGINE_CONNECTOR}/src/widgets/lib/hand-off.test-support.ts`,
        "../../lib/mcp/toolsets.ts",
        [],
        "type",
      ],
    ],
  },
  {
    rule: POINT_DOWN,
    title:
      "a connector's data builders and lib folders never import its tools, widget tools or widgets",
    cases: [
      ...[
        "../tools/target.ts",
        "../widget-tools/target.ts",
        "../widget-tools.ts",
        "../widgets/lib/engine-action.ts",
      ].map((spec) => [`${ENGINE_CONNECTOR}/src/data/up.ts`, spec, [POINT_DOWN]]),
      ...["../../tools/target.ts", "../../widget-tools/target.ts", "../../widget-tools.ts"].map(
        (spec) => [`${ENGINE_CONNECTOR}/src/lib/bpmn/up.ts`, spec, [POINT_DOWN]],
      ),
      // A type is an edge up too, and so is a lazy import.
      [`${ENGINE_CONNECTOR}/src/data/up-types.ts`, "../tools/target.ts", [POINT_DOWN], "type"],
      [`${ENGINE_CONNECTOR}/src/data/up-lazy.ts`, "../tools/target.ts", [POINT_DOWN], "dynamic"],
      [
        `${ENGINE_CONNECTOR}/src/lib/shared/up.ts`,
        "../../widgets/lib/engine-action.ts",
        [POINT_DOWN],
      ],
      // Its root registers every tool: by relative path ...
      [`${ENGINE_CONNECTOR}/src/data/root-up.ts`, "../plugin.ts", [POINT_DOWN]],
      [`${ENGINE_CONNECTOR}/src/data/root-up.ts`, "../module.ts", [POINT_DOWN]],
      [`${ENGINE_CONNECTOR}/src/lib/engine/root-up.ts`, "../../index.ts", [POINT_DOWN]],
      [`${BILLING_CONNECTOR}/src/lib/engine/root-up.ts`, "../../plugin.ts", [POINT_DOWN]],
      // ... and by the connector's own npm name, which reaches its root and its widgets.
      [`${ENGINE_CONNECTOR}/src/data/self.ts`, "@miragon/pulse-engine-connector", [POINT_DOWN]],
      [
        `${ENGINE_CONNECTOR}/src/lib/mcp/self.ts`,
        "@miragon/pulse-engine-connector/widgets",
        [POINT_DOWN],
      ],
      // Keyed on the role: any connector's data and lib.
      [`${BILLING_CONNECTOR}/src/data/up.ts`, "../tools/target.ts", [POINT_DOWN]],
      [`${BILLING_CONNECTOR}/src/lib/engine/up.ts`, "../../widget-tools.ts", [POINT_DOWN]],
      // Allowed: down and sideways, and every layer above may import these.
      [`${ENGINE_CONNECTOR}/src/data/down.ts`, "../lib/engine/with-engine.ts", []],
      [`${ENGINE_CONNECTOR}/src/data/down.ts`, "../view-models.ts", []],
      [`${ENGINE_CONNECTOR}/src/lib/bpmn/down.ts`, "../engine/with-engine.ts", []],
      [`${ENGINE_CONNECTOR}/src/lib/bpmn/down.ts`, "../../tool-names.ts", []],
      // Root files that register nothing stay below: only index, plugin and module are the root.
      [`${ENGINE_CONNECTOR}/src/data/down.ts`, "../plugin-names.ts", []],
      [`${ENGINE_CONNECTOR}/src/lib/engine/down.ts`, "../../engine-provider.ts", []],
      [`${ENGINE_CONNECTOR}/src/tools/up.ts`, "../data/target.ts", []],
      [`${ENGINE_CONNECTOR}/src/tools/up.ts`, "../lib/engine/with-engine.ts", []],
      [`${ENGINE_CONNECTOR}/src/widget-tools/up.ts`, "../lib/mcp/toolsets.ts", []],
      // Tests and their test-support boot the plugin and its tools: exempt.
      [`${ENGINE_CONNECTOR}/src/data/cockpit-start.test.ts`, "../widget-tools/target.ts", []],
      [`${ENGINE_CONNECTOR}/src/lib/mcp/toolsets.test.ts`, "../../tools/target.ts", []],
      [`${ENGINE_CONNECTOR}/src/lib/engine/fake.test-support.ts`, "../../tools/target.ts", []],
    ],
  },
  {
    rule: PEERS,
    title: "connectors never import each other, also through their own node_modules",
    cases: [
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-billing-connector", [PEERS]],
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-billing-connector/widgets", [PEERS]],
      // The old pattern's reach stays: a client folder named like a connector is still caught.
      [
        `${ENGINE_CONNECTOR}/src/escape.ts`,
        "../../../c7/c7-client/src/x-connector/y.ts",
        [PEERS, DEEP],
      ],
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-c7-client", []],
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-widget-shell", []],
      [ENGINE_CONNECTOR_SRC, "react", []],
      [ENGINE_CONNECTOR_SRC, "zod", []],
      [ENGINE_CONNECTOR_SRC, "node:fs", []],
    ],
  },
  {
    rule: OWN_FAMILY,
    title: "a connector depends on its own family's client and core only",
    cases: [
      [BILLING_CONNECTOR_SRC, "@miragon/pulse-c7-client/sdk", [OWN_FAMILY]],
      [BILLING_CONNECTOR_SRC, "@miragon/pulse-c7-client", [OWN_FAMILY]],
      [BILLING_CONNECTOR_SRC, `${C7_CORE}/testing`, [OWN_FAMILY, NO_TESTING]],
      [
        `${BILLING_CONNECTOR}/src/escape-core.ts`,
        "../../../c7/c7-core/src/target.ts",
        [OWN_FAMILY, DEEP],
      ],
      [BILLING_CONNECTOR_SRC, "@miragon/pulse-billing-client", []],
    ],
  },
  {
    rule: SPANS,
    title: "the engine module imports the clients and cores of its family and the dialects only",
    cases: [
      [ENGINE_CONNECTOR_SRC, "@miragon/pulse-billing-client", [SPANS]],
      [
        `${ENGINE_CONNECTOR}/src/lib/engine/billing.ts`,
        "@miragon/pulse-billing-client/sdk",
        [SPANS],
      ],
      [
        `${ENGINE_CONNECTOR}/src/escape-billing.ts`,
        "../../../billing/billing-core/src/lib.ts",
        [SPANS, DEEP],
      ],
      // A dialect joins ENGINE_DIALECTS with its first import: until then it is another family.
      [`${ENGINE_CONNECTOR}/src/lib/engine/c9.ts`, "@miragon/pulse-c9-core", [SPANS]],
      // Anchored: a family whose name starts like a dialect's is no dialect.
      [`${ENGINE_CONNECTOR}/src/lib/engine/c70.ts`, "@miragon/pulse-c70-core", [SPANS]],
      // Allowed: the dialect family c7 (its core and its client, a subpath too) and tests. The
      // engine family has no client; its core, engine-core, is exempt here but kept out by
      // engine-core-consumers (the ENGINE_CORE_USERS suite); that the rule exempts the family is
      // held by the ENGINE_DIALECTS suite below.
      [`${ENGINE_CONNECTOR}/src/lib/core-adapter/port.ts`, C7_CORE, []],
      [`${ENGINE_CONNECTOR}/src/lib/core-adapter/types.ts`, C7_CORE, [], "type"],
      [`${ENGINE_CONNECTOR}/src/lib/engine/c7.ts`, "@miragon/pulse-c7-client", []],
      [`${ENGINE_CONNECTOR}/src/lib/engine/sdk.ts`, "@miragon/pulse-c7-client/sdk", []],
      // The dialect family c8, which joined with the server's Camunda 8 wire: its core, in the
      // engine layer (the C8_LAYER suite holds where).
      [`${ENGINE_CONNECTOR}/src/lib/engine/c8.ts`, C8_CORE, []],
      [`${ENGINE_CONNECTOR}/src/tools/core.test.ts`, `${C7_CORE}/testing`, []],
    ],
  },
  {
    rule: CLIENT_LEAF,
    title: "clients are leaves, also for workspace packages in their own node_modules",
    cases: [
      [C7_CLIENT_SRC, "@miragon/pulse-widget-shell", [CLIENT_LEAF]],
      [C7_CLIENT_SRC, "@miragon/pulse-billing-client", [CLIENT_LEAF]],
      [C7_CLIENT_SRC, "@miragon/pulse-engine-connector/widgets", [CLIENT_LEAF]],
      [
        `${C7_CLIENT}/src/escape.ts`,
        "../../../../core/widget-shell/src/target.ts",
        [CLIENT_LEAF, DEEP],
      ],
      [C7_CLIENT_SRC, "zod", []],
      [C7_CLIENT_SRC, "./lib.ts", []],
    ],
  },
  {
    rule: CLIENT_USERS,
    title:
      "a family's client is imported by its family's connector and by tests, by no adapter, no " +
      "app and no other package",
    cases: [
      // The MCP server composes connectors, not their wire: in every shape (resolved through its
      // node_modules, a bare subpath, a relative escape), as a type too.
      [SERVER_SRC, "@miragon/pulse-c7-client", [CLIENT_USERS]],
      [`${SERVER}/src/client-sdk.ts`, "@miragon/pulse-c7-client/sdk", [CLIENT_USERS]],
      [
        `${SERVER}/src/escape-client.ts`,
        "../../../packages/connectors/c7/c7-client/src/target.ts",
        [CLIENT_USERS, DEEP],
      ],
      // The generated SDK behind ./sdk is a target like the rest of the client (doNotFollow,
      // never exclude: an excluded tree drops every edge into it).
      [
        `${SERVER}/src/escape-sdk.ts`,
        "../../../packages/connectors/c7/c7-client/src/generated/sdk.gen.ts",
        [CLIENT_USERS, DEEP],
      ],
      [`${SERVER}/src/client-types.ts`, "@miragon/pulse-c7-client", [CLIENT_USERS], "type"],
      // Keyed on the role: another family's client, and a new dialect's that no package.json
      // declares yet (bare and unresolved).
      [`${SERVER}/src/billing-client.ts`, "@miragon/pulse-billing-client", [CLIENT_USERS]],
      [`${SERVER}/src/c8-client.ts`, "@miragon/pulse-c8-client", [CLIENT_USERS]],
      // A shipped ./testing entry is no test.
      [`${SERVER}/src/testing/client.ts`, "@miragon/pulse-c7-client", [CLIENT_USERS]],
      // A family core's scripts/ (c7-core's spec and route generator): family-core-is-a-leaf
      // holds only its src/, so this rule alone keeps a client out of it.
      [`${C7}/scripts/client.ts`, "@miragon/pulse-c7-client", [CLIENT_USERS]],
      // The editor hosts reach a dialect through its adapter (their closed worlds agree).
      [EXT_SRC, "@miragon/pulse-c7-client", [CLIENT_USERS]],
      [`${ORCA}/src/worker/client.ts`, "@miragon/pulse-c7-client/sdk", [CLIENT_USERS]],
      [
        `${ORCA}/src/worker/escape-client.ts`,
        "../../../../packages/connectors/c7/c7-client/src/target.ts",
        [CLIENT_USERS, DEEP],
      ],
      // Anchored: a look-alike name is no client.
      [`${SERVER}/src/client-x.ts`, "@miragon/pulse-c7-clientx", []],
      // A family's adapter sends through its family's core and the transport, never through a
      // client, its own family's included (owner decision 2026-11-11): keyed on the role (the
      // billing adapter, as a new dialect's adapter would import its client) and on the C7
      // adapter, in every shape (resolved through its node_modules, ./sdk bare, a relative
      // escape into the client and into its generated SDK), as a type too, from its shipped
      // ./testing entry and its scripts/ as well. This rule alone refuses the edge to its own
      // family's client: the adapter rules leave that one to it.
      [BILLING_ADAPTER_SRC, "@miragon/pulse-billing-client", [CLIENT_USERS]],
      [`${BILLING_ADAPTER}/src/client.ts`, "@miragon/pulse-billing-client/sdk", [CLIENT_USERS]],
      [
        `${BILLING_ADAPTER}/src/escape-client.ts`,
        "../../billing-client/src/index.ts",
        [CLIENT_USERS, DEEP],
      ],
      [
        `${BILLING_ADAPTER}/src/client-types.ts`,
        "@miragon/pulse-billing-client",
        [CLIENT_USERS],
        "type",
      ],
      [ADAPTER_SRC, "@miragon/pulse-c7-client", [CLIENT_USERS]],
      [`${C7_ADAPTER}/src/client-sub.ts`, "@miragon/pulse-c7-client/sdk", [CLIENT_USERS]],
      [`${C7_ADAPTER}/src/escape-client.ts`, "../../c7-client/src/target.ts", [CLIENT_USERS, DEEP]],
      [
        `${C7_ADAPTER}/src/escape-sdk.ts`,
        "../../c7-client/src/generated/sdk.gen.ts",
        [CLIENT_USERS, DEEP],
      ],
      [`${BILLING_ADAPTER}/src/testing/client.ts`, "@miragon/pulse-billing-client", [CLIENT_USERS]],
      [`${BILLING_ADAPTER}/scripts/gen.ts`, "@miragon/pulse-billing-client", [CLIENT_USERS]],
      // Another family's client is no adapter's either, in every shape: it trips
      // adapters-own-their-family as well, which keeps an adapter to its own family.
      [BILLING_ADAPTER_SRC, "@miragon/pulse-c7-client", [ADAPTER_FAMILY, CLIENT_USERS]],
      [
        `${C7_ADAPTER}/src/billing-client-sub.ts`,
        "@miragon/pulse-billing-client/sdk",
        [ADAPTER_FAMILY, CLIENT_USERS],
      ],
      [
        `${BILLING_ADAPTER}/src/escape-c7-client.ts`,
        "../../../c7/c7-client/src/target.ts",
        [ADAPTER_FAMILY, CLIENT_USERS, DEEP],
      ],
      [
        `${C7_ADAPTER}/src/escape-billing-client.ts`,
        "../../../billing/billing-client/src/index.ts",
        [ADAPTER_FAMILY, CLIENT_USERS, DEEP],
      ],
      // The C8 adapter takes no client either: its own family's is client-consumers' alone,
      // another family's trips adapters-own-their-family as well.
      [C8_ADAPTER_SRC, "@miragon/pulse-c8-client", [CLIENT_USERS]],
      [C8_ADAPTER_SRC, "@miragon/pulse-c7-client", [ADAPTER_FAMILY, CLIENT_USERS]],
      // Allowed: the engine module (the dialects' clients), a connector of its own family, and
      // tests anywhere (the CLI's stay cli-is-headless's), an adapter's with its own family's
      // client too (its tests with another family's client stay adapter-tests-own-their-family's).
      [`${ENGINE_CONNECTOR}/src/providers/create-client.ts`, "@miragon/pulse-c7-client", []],
      [`${BILLING_CONNECTOR}/src/lib/engine/client.ts`, "@miragon/pulse-billing-client/sdk", []],
      [`${BILLING_ADAPTER}/test/support/client.ts`, "@miragon/pulse-billing-client", []],
      [`${C7_ADAPTER}/src/client.test.ts`, "@miragon/pulse-c7-client/sdk", []],
      [`${SERVER}/src/client.test.ts`, "@miragon/pulse-c7-client", []],
      [`${EXT}/src/host/client.test-support.ts`, "@miragon/pulse-c7-client/sdk", []],
      [`${C7}/test/support/client.ts`, "@miragon/pulse-c7-client", []],
      [`${CLI}/test/support/client.ts`, "@miragon/pulse-c7-client", [HEADLESS]],
    ],
  },
  {
    rule: DEEP,
    title: "no relative escape into a sibling package",
    cases: [
      [
        `${ENGINE_CONNECTOR}/src/escape-shell.ts`,
        "../../../../core/widget-shell/src/target.ts",
        [DEEP],
      ],
      [
        `${SERVER}/src/escape-package.ts`,
        "../../../packages/core/widget-shell/src/target.ts",
        [DEEP],
      ],
      // pulse-ui by path: the server half never imports the view stack at all.
      [`${SHELL}/src/escape-ui.ts`, "../../ui/src/target.ts", [DEEP, SHELL_HEADLESS]],
      [`${SHELL}/src/ui/escape-ui.ts`, "../../../ui/src/target.ts", [DEEP, SHELL_VIEWS]],
      // The engine connector may import c7-core, but only by its name, never by a path.
      [`${ENGINE_CONNECTOR}/src/escape-core.ts`, "../../../c7/c7-core/src/target.ts", [DEEP]],
    ],
  },
  {
    rule: CIRCULAR,
    title: "no runtime import cycle; type-only cycles are tolerated",
    cases: [
      [`${SERVER}/src/cycle-a.ts`, "./cycle-b.ts", [CIRCULAR]],
      [`${SERVER}/src/cycle-b.ts`, "./cycle-a.ts", [CIRCULAR]],
      [`${SERVER}/src/type-cycle-a.ts`, "./type-cycle-b.ts", [], "type"],
      [`${SERVER}/src/type-cycle-b.ts`, "./type-cycle-a.ts", [], "type"],
    ],
  },
  {
    rule: CLI_CYCLE,
    title: "the CLI and the packages it bundles have no import cycle, a type-only one included",
    cases: [
      [`${CLI}/src/cycle-a.ts`, "./cycle-b.ts", [CIRCULAR, CLI_CYCLE]],
      [`${CLI}/src/cycle-b.ts`, "./cycle-a.ts", [CIRCULAR, CLI_CYCLE]],
      [`${CLI}/src/type-cycle-a.ts`, "./type-cycle-b.ts", [CLI_CYCLE], "type"],
      [`${CLI}/src/type-cycle-b.ts`, "./type-cycle-a.ts", [CLI_CYCLE], "type"],
      // The workflow domain the CLI bundles is held to the same rule.
      [`${C7}/src/cycle-a.ts`, "./cycle-b.ts", [CIRCULAR, CLI_CYCLE]],
      [`${C7}/src/cycle-b.ts`, "./cycle-a.ts", [CIRCULAR, CLI_CYCLE]],
      [`${C7}/src/type-cycle-a.ts`, "./type-cycle-b.ts", [CLI_CYCLE], "type"],
      [`${C7}/src/type-cycle-b.ts`, "./type-cycle-a.ts", [CLI_CYCLE], "type"],
      // So is the profile format, which the CLI bundles as well.
      [`${PROFILE}/src/type-cycle-a.ts`, "./type-cycle-b.ts", [CLI_CYCLE], "type"],
      [`${PROFILE}/src/type-cycle-b.ts`, "./type-cycle-a.ts", [CLI_CYCLE], "type"],
      // And the transport.
      [`${HTTP}/src/type-cycle-a.ts`, "./type-cycle-b.ts", [CLI_CYCLE], "type"],
      [`${HTTP}/src/type-cycle-b.ts`, "./type-cycle-a.ts", [CLI_CYCLE], "type"],
      // And the migration plan format.
      [`${MIGRATION_PLAN}/src/type-cycle-a.ts`, "./type-cycle-b.ts", [CLI_CYCLE], "type"],
      [`${MIGRATION_PLAN}/src/type-cycle-b.ts`, "./type-cycle-a.ts", [CLI_CYCLE], "type"],
      // A core the CLI does not bundle is out of the CLI's rules: no-circular tolerates the type.
      [`${BILLING_CORE}/src/type-cycle-a.ts`, "./type-cycle-b.ts", [], "type"],
      [`${BILLING_CORE}/src/type-cycle-b.ts`, "./type-cycle-a.ts", [], "type"],
    ],
  },
  {
    rule: CLI_DEPRECATED,
    title: "the CLI imports no deprecated Node built-in",
    cases: [
      [`${CLI}/src/bin/punycode.ts`, "node:punycode", [CLI_DEPRECATED]],
      [`${CLI}/src/bin/node-fs.ts`, "node:fs", []],
    ],
  },
  {
    rule: CLI_NOT_TEST,
    title: "nothing in the CLI or the packages it bundles imports a test file of its own",
    cases: [
      [`${CLI}/src/b.test.ts`, "./a.test.ts", [CLI_NOT_TEST]],
      [`${CLI}/src/c.test.ts`, "./target.ts", []],
      [`${C7}/src/testing/to-test.ts`, "../a.test.ts", [CLI_NOT_TEST]],
      [`${C7}/src/c.test.ts`, "./a.test.ts", [CLI_NOT_TEST]],
      [`${PROFILE}/src/c.test.ts`, "./a.test.ts", [CLI_NOT_TEST]],
      [`${HTTP}/src/c.test.ts`, "./a.test.ts", [CLI_NOT_TEST]],
      [`${MIGRATION_PLAN}/src/c.test.ts`, "./a.test.ts", [CLI_NOT_TEST]],
      // A core the CLI does not bundle is out of the CLI's rules.
      [`${BILLING_CORE}/src/to-test.ts`, "./a.test.ts", []],
      // Each package's own tests only: the CLI's rule never reaches into the core's tree.
      [
        `${CLI}/src/to-engine-test.ts`,
        "../../../packages/connectors/c7/c7-core/src/a.test.ts",
        [HEADLESS, DEEP],
      ],
    ],
  },
  {
    rule: CLI_SRC_SCRIPTS,
    title: "the CLI's shipped code imports neither its scripts nor its test code",
    cases: [
      [`${CLI}/src/to-scripts.ts`, "../scripts/target.ts", [CLI_SRC_SCRIPTS]],
      [`${CLI}/src/to-test.ts`, "../test/support/fake.ts", [CLI_SRC_SCRIPTS, CLI_SUPPORT]],
      [`${CLI}/src/d.test.ts`, "../scripts/target.ts", []],
    ],
  },
  {
    rule: CLI_SUPPORT,
    title: "only test code imports the CLI's test/support",
    cases: [
      [`${CLI}/scripts/to-support.ts`, "../test/support/fake.ts", [CLI_SUPPORT]],
      [`${CLI}/src/e.test.ts`, "../test/support/fake.ts", []],
      [`${CLI}/test/integration/x.it.test.ts`, "../support/fake.ts", []],
    ],
  },
  {
    rule: CLI_LAYER_BIN,
    title: "only the entry point imports the command layer",
    cases: [
      [`${CLI}/src/docs/to-cli.ts`, "../cli/target.ts", [CLI_DOCS, CLI_LAYER_BIN]],
      [`${CLI}/test/support/to-cli.ts`, "../../src/cli/target.ts", [CLI_LAYER_BIN]],
      [`${CLI}/src/bin/entry.ts`, "../cli/target.ts", []],
    ],
  },
  {
    rule: CLI_COMMANDER,
    title: "only the command layer imports commander",
    cases: [
      [`${CLI}/src/workflow/commander.ts`, "commander", [CLI_COMMANDER]],
      [`${CLI}/scripts/commander.ts`, "commander", [CLI_COMMANDER]],
      [`${CLI}/src/cli/commands/x.ts`, "commander", []],
    ],
  },
  {
    rule: CLI_PURE,
    title: "the CLI's pure layers import no Node built-in",
    cases: [
      ...["api/rest", "auth", "catalog", "docs", "engines/a", "output", "workflow"].map((layer) => [
        `${CLI}/src/${layer}/fs.ts`,
        "node:fs",
        [CLI_PURE],
      ]),
      [`${CLI}/src/engine-port/fs.ts`, "node:fs", [CLI_PORT_TYPES, CLI_PURE]],
      [`${CLI}/src/util.ts`, "node:os", [CLI_PURE]],
      [`${CLI}/src/workflow/fs.test.ts`, "node:fs", []],
      [`${CLI}/src/config/fs.ts`, "node:fs", []],
    ],
  },
  {
    rule: CLI_OPERATION_PATH,
    title: "the CLI's operation layer imports node:path and no other built-in",
    cases: [
      [`${CLI}/src/operation/fs.ts`, "node:fs", [CLI_OPERATION_PATH]],
      [`${CLI}/src/operation/path.ts`, "node:path", []],
    ],
  },
  {
    rule: CLI_DOCS,
    title: "the CLI's docs layer imports only catalog, errors and util",
    cases: [
      [`${CLI}/src/docs/to-output.ts`, "../output/target.ts", [CLI_DOCS]],
      [`${CLI}/src/docs/to-catalog.ts`, "../catalog/target.ts", []],
      [`${CLI}/src/docs/to-errors.ts`, "../errors.ts", []],
    ],
  },
  {
    rule: CLI_AUTH,
    title: "the CLI's auth layer imports only auth, config, the http client and the base modules",
    cases: [
      [`${CLI}/src/auth/to-output.ts`, "../output/target.ts", [CLI_AUTH]],
      [`${CLI}/src/auth/to-http.ts`, "../http/target.ts", [CLI_AUTH]],
      [`${CLI}/src/auth/to-config.ts`, "../config/target.ts", []],
      [`${CLI}/src/auth/to-client.ts`, "../http/client.ts", []],
      [`${CLI}/src/auth/to-types.ts`, "../http/types.ts", []],
      [`${CLI}/src/auth/to-mapping.ts`, "../http/mapping.ts", [CLI_AUTH]],
      [`${CLI}/src/auth/to-runtime.ts`, "../runtime.ts", []],
    ],
  },
  {
    rule: CLI_CONFIG_AUTH,
    title: "the CLI's config layer never imports auth",
    cases: [
      [`${CLI}/src/config/to-auth.ts`, "../auth/target.ts", [CLI_CONFIG_AUTH]],
      [`${CLI}/src/config/auth.test.ts`, "../auth/target.ts", []],
    ],
  },
  {
    rule: CLI_LOGIN,
    title: "only the auth command starts an interactive login",
    cases: [
      [`${CLI}/src/cli/commands/ping.ts`, "../../auth/oauth/login.ts", [CLI_LOGIN]],
      [`${CLI}/src/cli/commands/auth.ts`, "../../auth/oauth/login.ts", []],
      [`${CLI}/src/cli/login.test.ts`, "../auth/oauth/login.ts", []],
    ],
  },
  {
    rule: CLI_WORKFLOW_DEPS,
    title: "the workflow commands build on neither cli, config, auth nor bin",
    cases: [
      [`${CLI}/src/workflow/to-config.ts`, "../config/target.ts", [CLI_WORKFLOW_DEPS]],
      [`${CLI}/src/workflow/to-cli.ts`, "../cli/target.ts", [CLI_LAYER_BIN, CLI_WORKFLOW_DEPS]],
      [`${CLI}/src/workflow/to-output.ts`, "../output/target.ts", []],
    ],
  },
  {
    rule: CLI_WORKFLOW_USERS,
    title: "only the command layer and the APIs use the workflow commands",
    cases: [
      [`${CLI}/src/output/to-workflow.ts`, "../workflow/target.ts", [CLI_WORKFLOW_USERS]],
      [`${CLI}/src/cli/to-workflow.ts`, "../workflow/target.ts", []],
    ],
  },
  {
    rule: CLI_API_ENGINE,
    title: "an API uses only the workflow engine module",
    cases: [
      [`${CLI}/src/api/rest/to-workflow.ts`, "../../workflow/target.ts", [CLI_API_ENGINE]],
      [`${CLI}/src/api/rest/to-engine.ts`, "../../workflow/engine.ts", []],
    ],
  },
  {
    rule: CLI_WORKFLOW_PORT,
    title: "the workflow commands know the engine port, never an adapter or an API",
    cases: [
      [`${CLI}/src/workflow/to-engines.ts`, "../engines/b/target.ts", [CLI_WORKFLOW_PORT]],
      [
        `${CLI}/src/workflow/to-api.ts`,
        "../api/rest/target.ts",
        [CLI_API_ADAPTERS, CLI_WORKFLOW_PORT],
      ],
      [`${CLI}/src/workflow/to-port.ts`, "../engine-port/target.ts", [], "type"],
    ],
  },
  {
    rule: CLI_PORT_TYPES,
    title: "the engine port imports types only",
    cases: [
      [`${CLI}/src/engine-port/value.ts`, "../catalog/types.ts", [CLI_PORT_TYPES]],
      [`${CLI}/src/engine-port/types.ts`, "../catalog/target.ts", [], "type"],
    ],
  },
  {
    rule: CLI_API_ADAPTERS,
    title: "only the engine adapters use an API",
    cases: [
      [`${CLI}/src/cli/to-api.ts`, "../api/rest/target.ts", [CLI_API_ADAPTERS]],
      [`${CLI}/src/engines/a/adapter.ts`, "../../api/rest/target.ts", []],
    ],
  },
  {
    rule: CLI_API_API,
    title: "an API never imports another API",
    cases: [
      [`${CLI}/src/api/rest/to-other.ts`, "../other/target.ts", [CLI_API_API]],
      [`${CLI}/src/api/rest/to-own.ts`, "./target.ts", []],
    ],
  },
  {
    rule: CLI_ENGINES,
    title: "an engine adapter never imports another one",
    cases: [[`${CLI}/src/engines/a/to-b.ts`, "../b/target.ts", [CLI_ENGINES]]],
  },
  {
    rule: CLI_HTTP,
    title: "the CLI's HTTP layer depends on neither config, cli nor operation",
    cases: [
      [`${CLI}/src/http/to-operation.ts`, "../operation/target.ts", [CLI_HTTP]],
      [`${CLI}/src/http/to-errors.ts`, "../errors.ts", []],
    ],
  },
  {
    rule: CLI_GENERATED,
    title: "only catalog.ts and the engine adapters read the generated catalog",
    cases: [
      [`${CLI}/src/output/to-catalog.ts`, "../generated/catalog.a.json", [CLI_GENERATED]],
      [
        `${CLI}/scripts/to-catalog.ts`,
        "../src/generated/catalog.a.json",
        [CLI_GENERATED, CLI_SCRIPTS],
      ],
      [`${CLI}/src/engines/a/adapter.ts`, "../../generated/catalog.a.json", []],
    ],
  },
  {
    rule: CLI_OUTPUT,
    title: "the CLI's output layer imports only the operation result",
    cases: [
      [`${CLI}/src/output/to-operation.ts`, "../operation/target.ts", [CLI_OUTPUT]],
      [`${CLI}/src/output/to-result.ts`, "../operation/result.ts", [], "type"],
    ],
  },
  {
    rule: CLI_OUTPUT_TYPES,
    title: "the CLI's output layer imports the operation result as types only",
    cases: [[`${CLI}/src/output/result-value.ts`, "../operation/result.ts", [CLI_OUTPUT_TYPES]]],
  },
  {
    rule: CLI_SCRIPTS,
    title: "the catalog generator imports only the catalog types, schema and rules",
    cases: [
      [`${CLI}/scripts/to-output.ts`, "../src/output/target.ts", [CLI_SCRIPTS]],
      [`${CLI}/scripts/to-types.ts`, "../src/catalog/types.ts", []],
      [`${CLI}/scripts/x.test.ts`, "../src/output/target.ts", []],
    ],
  },
  ...APP_TEST_SUITES,
]

/** Every app the real repo has: {dir, name} from apps/<dir>/package.json. */
function realApps() {
  const appsDir = path.join(repoRoot, "apps")
  return fs
    .readdirSync(appsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .filter((entry) => fs.existsSync(path.join(appsDir, entry.name, "package.json")))
    .map((entry) => ({
      dir: entry.name,
      name: JSON.parse(fs.readFileSync(path.join(appsDir, entry.name, "package.json"), "utf8"))
        .name,
    }))
}

// The sync suite: each REAL app name, imported by a package and by another fixture app, in
// the declared shape (where the fixture has a package by that name) and as a bare subpath.
const APPS = realApps()
const SYNC_CASES = APPS.filter(({ name }) => name).flatMap(({ dir, name }) => {
  const otherApp = [SERVER, EXT, CLI].find((app) => app !== `apps/${dir}`)
  return [name, `${name}/sync-probe`].flatMap((spec) => [
    { from: `${ENGINE_CONNECTOR}/src/sync-${dir}.ts`, spec, rule: NO_APP, app: name },
    { from: `${otherApp}/src/sync-${dir}.ts`, spec, rule: APP_APP, app: name },
  ])
})

/** The root scripts that cruise with .dependency-cruiser.cjs, each chained into `pnpm lint`. */
const ARCHITECTURE_SCRIPTS = [
  "lint:architecture",
  "lint:architecture:cli",
  "lint:architecture:app-tests",
]

/** The path arguments of the pinned commands of ARCHITECTURE_SCRIPTS. */
function lintArchitecturePaths() {
  const rootPackage = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"))
  return ARCHITECTURE_SCRIPTS.flatMap((script) => {
    const words = rootPackage.scripts[script].trim().split(/\s+/)
    const configAt = words.indexOf("--config")
    assert.equal(words[0], "depcruise", `${script} no longer runs depcruise`)
    assert.equal(
      words[configAt + 1],
      ".dependency-cruiser.cjs",
      `${script} no longer reads .dependency-cruiser.cjs; point this self-test at its config`,
    )
    return words.slice(1, configAt)
  })
}

/**
 * Expands the command's `*` segments against the fixture. dependency-cruiser's own glob walk
 * follows symlinks, and the fixture links every package into every other one (cycles), so
 * the cruise gets the matching directories, which it walks without entering node_modules.
 */
function expandPaths(root, patterns) {
  return patterns.flatMap((pattern) => {
    const segments = pattern.split("/")
    for (const segment of segments) {
      assert.ok(segment === "*" || !/[*?[\]{}!]/.test(segment), `unsupported glob ${pattern}`)
    }
    const matches = segments.reduce(
      (bases, segment) =>
        bases.flatMap((base) => {
          if (segment !== "*")
            return fs.existsSync(path.join(root, base, segment)) ? [path.join(base, segment)] : []
          return fs
            .readdirSync(path.join(root, base), { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && entry.name !== "node_modules")
            .map((entry) => path.join(base, entry.name))
        }),
      [""],
    )
    assert.ok(matches.length > 0, `${pattern} matches nothing in the fixture`)
    return matches
  })
}

const statement = (spec, form, index) => {
  if (form === "type") return `import type * as Probe${index} from "${spec}"`
  if (form === "dynamic") return `void import("${spec}")`
  return `import "${spec}"`
}

function buildFixture(root) {
  const write = (rel, text) => {
    const file = path.join(root, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, text)
  }
  const names = Object.values(WORKSPACE).map((extras) => extras.name)
  for (const [dir, extras] of Object.entries(WORKSPACE)) {
    const dependencies = Object.fromEntries(
      [...names, ...THIRD_PARTY].filter((n) => n !== extras.name).map((n) => [n, "*"]),
    )
    write(`${dir}/package.json`, JSON.stringify({ main: "src/index.ts", ...extras, dependencies }))
    // pnpm's shape of a declared workspace dependency: a relative directory symlink.
    for (const [otherDir, other] of Object.entries(WORKSPACE)) {
      if (otherDir === dir || UNLINKED.get(dir) === other.name) continue
      const link = path.join(root, dir, "node_modules", other.name)
      fs.mkdirSync(path.dirname(link), { recursive: true })
      fs.symlinkSync(path.relative(path.dirname(link), path.join(root, otherDir)), link, "dir")
    }
    for (const name of THIRD_PARTY) {
      write(`${dir}/node_modules/${name}/package.json`, JSON.stringify({ name, main: "index.js" }))
      write(`${dir}/node_modules/${name}/index.js`, "module.exports = {}\n")
    }
  }

  // One import per (importer, module): depcruise merges two imports of one module into one
  // edge, so a second case on the same pair (another form, `fs` next to `node:fs`) would
  // assert nothing of its own. Give it its own importer file instead.
  const probes = new Map()
  const planted = new Set()
  const plant = (from, spec, form) => {
    const key = `${from} -> ${spec.replace(/^node:/, "")}`
    assert.ok(!planted.has(key), `duplicate case ${key}: plant it in a file of its own`)
    planted.add(key)
    const lines = probes.get(from) ?? []
    probes.set(from, [...lines, statement(spec, form, lines.length)])
  }
  for (const { cases } of SUITES) for (const [from, spec, , form] of cases) plant(from, spec, form)
  for (const { from, spec } of SYNC_CASES) plant(from, spec)
  plant(`${CLI}/src/catalog/catalog.ts`, "../generated/commands.json")
  plant(C7_CLIENT_SRC, "./generated/sdk.gen.ts")
  // A generated SDK file with an import clients-are-leaves forbids: never followed.
  plant(C7_CLIENT_SRC, "./generated/client.gen.ts")
  plant(GENERATED_CLIENT, "@miragon/pulse-widget-shell")
  plant(ENGINE_CONNECTOR_SRC, "./generated/catalog.ts")

  for (const leaf of [...LEAVES, ...APP_TEST_LEAVES]) {
    assert.ok(!probes.has(leaf), `${leaf} is a leaf target and must not import anything`)
    write(leaf, "export {}\n")
  }
  for (const leaf of JSON_LEAVES) write(leaf, "{}\n")
  for (const [from, lines] of probes) write(from, `${lines.join("\n")}\nexport {}\n`)
  for (const dir of Object.keys(WORKSPACE)) {
    if (!fs.existsSync(path.join(root, dir, "src/index.ts")))
      write(`${dir}/src/index.ts`, "export {}\n")
  }
}

let root
let output
/** `${source} -> ${module as written}` => { rules, resolved } */
let edges

before(async () => {
  // realpath: on macOS os.tmpdir() sits behind the /var -> /private/var symlink.
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "depcruise-gates-")))
  buildFixture(root)
  const options = await extractDepcruiseOptions(CONFIG)
  options.baseDir = root
  options.tsConfig = { fileName: path.join(repoRoot, options.tsConfig.fileName) }
  const result = await cruise(
    expandPaths(root, lintArchitecturePaths()),
    options,
    {},
    {
      tsConfig: extractTSConfig(options.tsConfig.fileName),
    },
  )
  output = result.output
  edges = new Map(
    output.modules.flatMap((module) =>
      module.dependencies.map((dependency) => [
        `${module.source} -> ${dependency.module}`,
        {
          rules: (dependency.rules ?? []).map((rule) => rule.name).sort(),
          resolved: dependency.resolved,
        },
      ]),
    ),
  )
})

after(() => {
  if (root) fs.rmSync(root, { recursive: true, force: true })
})

/** The cruised edge of one planted import (depcruise records `node:fs` as `fs`). */
function edgeOf(from, spec) {
  const edge =
    edges.get(`${from} -> ${spec}`) ?? edges.get(`${from} -> ${spec.replace(/^node:/, "")}`)
  assert.ok(edge, `no edge ${from} -> ${spec} in the cruise result`)
  return edge
}

for (const { rule, title, cases } of SUITES) {
  describe(`${rule}: ${title}`, () => {
    for (const [from, spec, expected, form] of cases) {
      const label = `${from} -> ${spec}${form ? ` (${form})` : ""}`
      it(`${label} trips [${expected.join(", ")}]`, () => {
        const edge = edgeOf(from, spec)
        assert.deepEqual(edge.rules, [...expected].sort(), `${label} (resolved: ${edge.resolved})`)
      })
    }
  })
}

describe("the fixture plants a family core's edges to engine-core in their shapes", () => {
  const link = `${C7}/node_modules/${ENGINE_CORE_NAME}`
  it("resolves c7-core's to the build, its main entry and the deep files (shape 2)", () => {
    assert.equal(edgeOf(`${C7}/src/cause.ts`, ENGINE_CORE_NAME).resolved, `${link}/dist/index.js`)
    assert.equal(
      edgeOf(`${C7}/src/testing/deep-kit.ts`, `${ENGINE_CORE_NAME}/dist/testing/index.js`).resolved,
      `${link}/dist/testing/index.js`,
    )
    assert.equal(
      edgeOf(`${C7}/src/deep-model.ts`, `${ENGINE_CORE_NAME}/dist/model/root-causes.js`).resolved,
      `${link}/dist/model/root-causes.js`,
    )
  })

  it("resolves the engine connector's to the build too: its own family's core (shape 2)", () => {
    assert.equal(
      edgeOf(ENGINE_CONNECTOR_SRC, ENGINE_CORE_NAME).resolved,
      `${ENGINE_CONNECTOR}/node_modules/${ENGINE_CORE_NAME}/dist/index.js`,
    )
  })

  it("leaves the billing core's bare and unresolved (shape 3)", () => {
    assert.equal(edgeOf(BILLING_CORE_SRC, ENGINE_CORE_NAME).resolved, ENGINE_CORE_NAME)
  })
})

describe("options.doNotFollow keeps only the hey-api SDK's own imports out of the graph", () => {
  it("cruises a generated tree anywhere else (a CLI command catalog, a connector catalog)", () => {
    const sources = new Set(output.modules.map((module) => module.source))
    assert.ok(sources.has(`${CLI}/src/generated/commands.json`), "apps/cli/src/generated dropped")
    assert.ok(
      sources.has(`${ENGINE_CONNECTOR}/src/generated/catalog.ts`),
      "connector generated dropped",
    )
    assert.deepEqual(
      edgeOf(`${CLI}/src/catalog/catalog.ts`, "../generated/commands.json").rules,
      [],
    )
  })

  it("follows no import of c7-client/src/generated (its client.gen.ts imports widget-shell)", () => {
    const followed = output.modules
      .filter((module) => module.source.startsWith(GENERATED_SDK))
      .flatMap((module) =>
        module.dependencies.map((dependency) => `${module.source} -> ${dependency.module}`),
      )
    assert.deepEqual(followed, [])
  })

  it("keeps c7-client/src/generated in the graph as a target: every edge into it stays", () => {
    const reached = output.modules
      .map((module) => module.source)
      .filter((source) => source.startsWith(GENERATED_SDK))
      .sort()
    assert.deepEqual(reached, [GENERATED_CLIENT, `${GENERATED_SDK}sdk.gen.ts`])
    assert.deepEqual(edgeOf(C7_CLIENT_SRC, "./generated/sdk.gen.ts").rules, [])
    assert.deepEqual(edgeOf(C7_CLIENT_SRC, "./generated/client.gen.ts").rules, [])
  })
})

describe("APP_PACKAGES names every real app of the repo", () => {
  it("finds the apps", () => {
    assert.ok(APPS.length > 0, "no apps/*/package.json found")
    for (const { dir, name } of APPS) assert.ok(name, `apps/${dir}/package.json has no name`)
  })

  for (const { from, spec, rule, app } of SYNC_CASES) {
    it(`${from} -> ${spec} trips ${rule}`, () => {
      assert.ok(
        edgeOf(from, spec).rules.includes(rule),
        `${from} -> ${spec} is not caught by ${rule}: add "${app}" to APP_PACKAGES in .dependency-cruiser.cjs`,
      )
    })
  }
})

/**
 * The families engine-connector-spans-the-dialects exempts, per half of its `pathNot`: the
 * relative-escape patterns, one family each, and the npm patterns (node_modules and the bare
 * name), one alternation each.
 */
function spannedFamilyHalves({ pathNot }) {
  const relative = []
  const npm = []
  for (const pattern of pathNot) {
    const tree = /^\^packages\/connectors\/([^/]+)\/\1-\(\?:client\|core\)\/$/.exec(pattern)
    if (tree) relative.push(tree[1])
    const name = /@miragon\/pulse-\(\?:([^)]+)\)-\(\?:client\|core\)/.exec(pattern)
    if (name) npm.push(name[1].split("|"))
  }
  return { relative, npm }
}

/**
 * The families engine-connector-spans-the-dialects lets the engine module import, read from the
 * relative-escape exemptions it builds (the own family engine and ENGINE_DIALECTS).
 */
function spannedFamilies(config) {
  const { to } = config.forbidden.find((rule) => rule.name === SPANS)
  return spannedFamilyHalves(to).relative
}

/**
 * Where the npm half of the exemptions names other families than the relative half. The planted
 * cases reach the engine family's core by its npm name only where engine-core-consumers fires as
 * well, and none reaches its client (old-names bans the name), so this check holds that half of
 * the exemption.
 */
function spannedHalfFindings(to) {
  const { relative, npm } = spannedFamilyHalves(to)
  const want = [...relative].sort().join(", ")
  if (npm.length !== 2) {
    return [`${SPANS} has ${npm.length} npm exemptions, not 2 (node_modules and the bare name)`]
  }
  return npm.flatMap((families) => {
    const got = [...families].sort().join(", ")
    return got === want ? [] : [`${SPANS} exempts the npm names of ${got}, its paths ${want}`]
  })
}

/**
 * What the tree under `connectorsDir` says against ENGINE_DIALECTS: a dialect that is no family
 * with a client or a core, and a connector a dialect brings (one module, engine, serves them all).
 */
function dialectFindings(dialects, connectorsDir) {
  return dialects.flatMap((dialect) => {
    const familyDir = path.join(connectorsDir, dialect)
    const packages = fs.existsSync(familyDir)
      ? fs
          .readdirSync(familyDir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .map((entry) => entry.name)
      : []
    if (!packages.some((name) => [`${dialect}-client`, `${dialect}-core`].includes(name))) {
      return [
        `ENGINE_DIALECTS names ${dialect}, but packages/connectors/${dialect}/ holds no ` +
          `${dialect}-client or ${dialect}-core: a dialect joins with its first import`,
      ]
    }
    return packages
      .filter((name) => name.endsWith("-connector"))
      .map(
        (name) =>
          `packages/connectors/${dialect}/${name} is a connector of the dialect ${dialect}: the ` +
          "engine module serves every dialect, so its tools go into the engine connector",
      )
  })
}

/**
 * The dialect families engine-core-consumers lets implement the contract, read from the pattern of
 * a dialect core's src that ENGINE_CORE_IMPLEMENTERS builds from DIALECT_FAMILIES.
 */
function implementingFamilies(config) {
  const { from } = config.forbidden.find((rule) => rule.name === ENGINE_CORE_USERS)
  const families = from.pathNot
    .map((pattern) =>
      /^\^packages\/connectors\/\(\?:([^)]+)\)\/\[\^\/\]\+-core\/src\//.exec(pattern),
    )
    .find(Boolean)
  return families ? families[1].split("|") : []
}

/** The dialects the engine module serves that are no dialect family (DIALECT_FAMILIES). */
function servedOutsideFindings(dialects, families) {
  return dialects
    .filter((dialect) => !families.includes(dialect))
    .map(
      (dialect) =>
        `ENGINE_DIALECTS names ${dialect}, which DIALECT_FAMILIES does not: a dialect the engine ` +
        "module serves is a dialect family first",
    )
}

describe("DIALECT_FAMILIES names the dialect families of the tree, ENGINE_DIALECTS a subset", () => {
  const config = createRequire(import.meta.url)(CONFIG)
  const families = implementingFamilies(config)
  const dialects = spannedFamilies(config).filter((family) => family !== "engine")

  it("reads the dialect families from engine-core-consumers", () => {
    assert.deepEqual([...families].sort(), ["c7", "c8"])
  })

  it("holds the real tree: each a family with a client or a core and without a connector", () => {
    assert.deepEqual(dialectFindings(families, path.join(repoRoot, "packages/connectors")), [])
  })

  it("names every dialect the engine module serves", () => {
    assert.deepEqual(servedOutsideFindings(dialects, families), [])
  })

  it("fails on a dialect the engine module serves that is no dialect family", () => {
    assert.deepEqual(servedOutsideFindings(["c7", "c9"], ["c7", "c8"]), [
      "ENGINE_DIALECTS names c9, which DIALECT_FAMILIES does not: a dialect the engine module " +
        "serves is a dialect family first",
    ])
  })
})

describe("ENGINE_DIALECTS names dialect families of the tree, none with a connector", () => {
  const config = createRequire(import.meta.url)(CONFIG)
  const dialects = spannedFamilies(config).filter((family) => family !== "engine")

  it("reads the engine family and at least one dialect from the rule", () => {
    assert.ok(spannedFamilies(config).includes("engine"), "the engine family is not exempt")
    assert.ok(dialects.length > 0, `no dialect read from ${SPANS}`)
  })

  it("exempts the same families by path and by npm name", () => {
    const { to } = config.forbidden.find((rule) => rule.name === SPANS)
    assert.deepEqual(spannedHalfFindings(to), [])
  })

  it("fails on an npm exemption that names other families than the paths", () => {
    const paths = ["engine", "c7"].map(
      (family) => `^packages/connectors/${family}/${family}-(?:client|core)/`,
    )
    const names = (families) => `@miragon/pulse-(?:${families})-(?:client|core)`
    assert.deepEqual(
      spannedHalfFindings({
        pathNot: [
          ...paths,
          `(?:^|/)node_modules/(?:${names("c7")})(?:/|$)`,
          `^(?:${names("c7|engine")})(?:/|$)`,
        ],
      }),
      [`${SPANS} exempts the npm names of c7, its paths c7, engine`],
    )
    assert.deepEqual(spannedHalfFindings({ pathNot: paths }), [
      `${SPANS} has 0 npm exemptions, not 2 (node_modules and the bare name)`,
    ])
  })

  it("holds the real tree", () => {
    assert.deepEqual(dialectFindings(dialects, path.join(repoRoot, "packages/connectors")), [])
  })

  it("fails on a dialect without packages, a missing one and a dialect's connector", () => {
    const planted = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "engine-dialects-")))
    try {
      for (const dir of ["c7/c7-core", "c8", "c9/c9-core", "c9/c9-connector"]) {
        fs.mkdirSync(path.join(planted, dir), { recursive: true })
      }
      assert.deepEqual(dialectFindings(["c7", "c8", "c9", "c10"], planted), [
        "ENGINE_DIALECTS names c8, but packages/connectors/c8/ holds no c8-client or c8-core: " +
          "a dialect joins with its first import",
        "packages/connectors/c9/c9-connector is a connector of the dialect c9: the engine " +
          "module serves every dialect, so its tools go into the engine connector",
        "ENGINE_DIALECTS names c10, but packages/connectors/c10/ holds no c10-client or " +
          "c10-core: a dialect joins with its first import",
      ])
    } finally {
      fs.rmSync(planted, { recursive: true, force: true })
    }
  })
})

describe("a failing cruise says the fix", () => {
  const config = createRequire(import.meta.url)(CONFIG)
  const { scripts } = JSON.parse(fs.readFileSync(path.join(repoRoot, "package.json"), "utf8"))

  // The closed worlds of the editor hosts and of the packages they share, each with its
  // own config and script.
  const CLOSED_WORLDS = {
    "lint:architecture:vscode": "apps/vscode/.dependency-cruiser.cjs",
    "lint:architecture:orca": "apps/orca/.dependency-cruiser.cjs",
    "lint:architecture:runtime-view": "packages/core/runtime-view/.dependency-cruiser.cjs",
    "lint:architecture:c7-adapter": "packages/connectors/c7/c7-adapter/.dependency-cruiser.cjs",
    "lint:architecture:c8-adapter": "packages/connectors/c8/c8-adapter/.dependency-cruiser.cjs",
  }

  for (const script of [...ARCHITECTURE_SCRIPTS, ...Object.keys(CLOSED_WORLDS)]) {
    it(`${script} prints the comment of the rule that fired`, () => {
      assert.match(scripts[script], /--output-type err-long$/)
    })
  }

  for (const [script, file] of Object.entries(CLOSED_WORLDS)) {
    it(`${script} cruises with ${file} and is chained into pnpm lint`, () => {
      assert.ok(scripts[script].includes(`--config ${file}`), scripts[script])
      assert.ok(scripts.lint.includes(`pnpm ${script} `), scripts.lint)
    })
  }

  // Their configs too: each script prints its comments, and a closed world's `not-in-allowed`
  // takes the wording from the forbidden rule of that name.
  for (const file of [CONFIG, ...Object.values(CLOSED_WORLDS).map((f) => path.join(repoRoot, f))]) {
    it(`every rule of ${path.relative(repoRoot, file)} carries a comment to print`, () => {
      const { forbidden = [], required = [] } = createRequire(import.meta.url)(file)
      assert.ok(forbidden.length > 0, `${file} lists no forbidden rules`)
      assert.deepEqual(
        [...forbidden, ...required].filter((rule) => !rule.comment?.trim()).map((r) => r.name),
        [],
      )
    })

    // err-long prints the comment of the first rule of a name for every rule of it (#941).
    it(`every rule of ${path.relative(repoRoot, file)} has a name of its own`, () => {
      const { forbidden = [], required = [] } = createRequire(import.meta.url)(file)
      const names = [...forbidden, ...required].map((rule) => rule.name)
      assert.deepEqual(
        names.filter((name, at) => names.indexOf(name) !== at),
        [],
        "rename the later rule: err-long would print the first one's comment for it",
      )
    })
  }

  for (const file of Object.values(CLOSED_WORLDS)) {
    it(`the closed world of ${file} has the wording err-long prints for not-in-allowed`, () => {
      const { allowed, forbidden } = createRequire(import.meta.url)(path.join(repoRoot, file))
      assert.ok(allowed.length > 0, `${file} is no longer closed-world`)
      assert.ok(forbidden.some((rule) => rule.name === "not-in-allowed" && rule.comment?.trim()))
    })
  }

  // err-long prints the comment of the first rule of a name for every rule of it: each rule
  // fires on a planted case, and the report says what that rule allows, never another's words.
  it("prints each rule with its own comment", async () => {
    const report = (await format(output, { outputType: "err-long" })).output.replace(/\s+/g, " ")
    const unprinted = config.forbidden
      .filter((rule) => !report.includes(rule.comment.replace(/\s+/g, " ")))
      .map((rule) => rule.name)
    assert.deepEqual(unprinted, [])
  })

  it("the err-long reporter prints it under a planted violation, and fails the run", async () => {
    const { output: report, exitCode } = await format(output, { outputType: "err-long" })
    const { comment } = config.forbidden.find((rule) => rule.name === CLIENT_LEAF)
    assert.ok(exitCode > 0, "err-long no longer fails the gate")
    assert.ok(
      report.replace(/\s+/g, " ").includes(comment.replace(/\s+/g, " ")),
      `no comment of ${CLIENT_LEAF} in the report`,
    )
  })
})

describe("the self-test covers the whole config", () => {
  const config = createRequire(import.meta.url)(CONFIG)
  const configured = config.forbidden.map((rule) => rule.name)
  const expected = new Set(SUITES.flatMap(({ cases }) => cases.flatMap(([, , rules]) => rules)))

  it("every configured rule has a case that expects it", () => {
    const uncovered = configured.filter((name) => !expected.has(name))
    assert.deepEqual(uncovered, [], "add planted violations for these rules to SUITES")
  })

  it("every rule a case expects is configured (a renamed rule renames its cases)", () => {
    assert.deepEqual(
      [...expected].filter((name) => !configured.includes(name)),
      [],
    )
  })

  it("every rule is an error", () => {
    const soft = config.forbidden.filter((rule) => rule.severity !== "error").map((r) => r.name)
    assert.deepEqual(soft, [], "a rule below severity error never fails pnpm lint:architecture")
  })

  it("the connector-family roles the rules key on are the naming gate's", () => {
    const roles = new Set(
      config.forbidden
        .flatMap((rule) => [rule.from.path ?? []].flat())
        .map((pattern) => /^\^packages\/connectors\/.*-([a-z]+)\/(?:src\/)?$/.exec(pattern)?.[1])
        .filter(Boolean),
    )
    assert.deepEqual([...roles].sort(), [...CONNECTOR_ROLES].sort())
  })

  it("every real connector-family package carries one of those roles", () => {
    const familiesDir = path.join(repoRoot, "packages/connectors")
    const offenders = fs
      .readdirSync(familiesDir, { withFileTypes: true })
      .filter((family) => family.isDirectory())
      .flatMap((family) =>
        fs
          .readdirSync(path.join(familiesDir, family.name), { withFileTypes: true })
          .filter((entry) => entry.isDirectory())
          .filter((entry) =>
            fs.existsSync(path.join(familiesDir, family.name, entry.name, "package.json")),
          )
          .map((entry) => `packages/connectors/${family.name}/${entry.name}`),
      )
      .filter((dir) => !CONNECTOR_ROLES.some((role) => dir.endsWith(`-${role}`)))
    assert.deepEqual(offenders, [], "a package without a role suffix falls out of every rule")
  })
})
