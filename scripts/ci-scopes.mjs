#!/usr/bin/env node
// @ts-check
/**
 * The CI scopes a pull request needs, as outputs of ci.yml's `changes` job. Fails closed: a push,
 * a shared input or an unknown path turns on every scope.
 */
import { execFileSync } from "node:child_process"
import { appendFileSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { expandWorkspaceGlobs, workspaceGlobs } from "./check-package-scripts.mjs"
import { INTERFACE_PACKAGES } from "./source-scan.mjs"

/** The outputs of the `changes` job. */
export const SCOPES = [
  "typescript",
  "mcp",
  "mcp-engines",
  "camunda8",
  "cli-camunda8",
  "template",
  "starter-engine",
  "cli",
  "vscode",
  "vscode-package",
  "vscode-camunda7",
  "vscode-camunda8",
  "orca",
  "cibseven-example",
  "brand",
  "plugins",
]

/** The apps that ship a Claude Code plugin (apps/<app>/skills/<plugin>/.claude-plugin/plugin.json). */
export const PLUGIN_APPS = ["cli", "mcp-server", "vscode"]

const PROSE = /\.(?:md|png|jpe?g|gif|webp)$/

/** Prose under these dirs is read by tests, so it counts as code. */
const PACKAGE_CODE = /(?:^|\/)(?:src|test|test-host|dev|scripts)\//

/** Paths outside the packages; first match wins, no match runs everything. */
export const PATH_RULES = [
  { pattern: /^(?:\.github\/workflows\/ci\.yml$|\.github\/actions\/|scripts\/)/, scopes: SCOPES },
  // The Camunda 8 legs ci.yml calls (its job engines-camunda8), the conformance legs, the CLI's
  // and Pulse for VS Code's e2e, and lint:github checks the file (the CLI's legs.it.test.ts too).
  {
    pattern: /^\.github\/workflows\/engines-camunda8\.yml$/,
    scopes: ["camunda8", "cli-camunda8", "vscode-camunda8", "typescript"],
  },
  // Checked by lint:github, and tests read workflows: the CLI's release licence test
  // publish-cli.yml (apps/cli/scripts/release-licenses.test.ts), its formula test
  // publish-homebrew.yml (apps/cli/scripts/homebrew-formula.test.ts), the server image's licence
  // test docker-build.yml (apps/mcp-server/test/third-party-licenses.test.ts), Pulse for VS Code's
  // publish-vscode-extension.yml (apps/vscode/test/architecture/third-party-licenses.test.ts),
  // Pulse for Orca's publish-orca-plugin.yml (apps/orca/test/third-party-licenses.test.ts): this
  // scope runs them.
  { pattern: /^\.github\//, scopes: ["typescript"] },
  // Read by the CLI's tests and bundled into the CLI as its guide topics.
  { pattern: /^docs\/cli\//, scopes: ["typescript", "brand", "cli"] },
  // Read by the token drift scan (pulse-ui).
  { pattern: /^docs\/.*\.css$/, scopes: ["brand", "typescript"] },
  // Linted by lint:configs.
  { pattern: /^docs\/\.vitepress\/(?:config|theme\/index)\.ts$/, scopes: ["brand", "typescript"] },
  // Read by scripts/local-env.test.mjs: the second worktree's command.
  { pattern: /^docs\/mcp\/developer\.md$/, scopes: ["brand", "typescript"] },
  // Generated from @miragon/pulse-ui/glossary, whose page test (pulse-ui) holds it to the data.
  { pattern: /^docs\/glossary\.md$/, scopes: ["brand", "typescript"] },
  // A generic extra-file of release-please: lint:github holds the version it marks (the release
  // tag a copy of the template is cloned from) to the release's; the MCP server's build-free test
  // (apps/mcp-server/test/artifact-build-free.test.ts) holds its sample to the release it names.
  { pattern: /^docs\/mcp\/claude-artifacts\.md$/, scopes: ["brand", "typescript"] },
  // Read by the engine module's camunda8-scope.test.ts: its table names what the marks serve.
  { pattern: /^docs\/mcp\/camunda8\.md$/, scopes: ["brand", "typescript"] },
  { pattern: /^docs\//, scopes: ["brand"] },
  // Read by scripts/server-env-names.test.mjs.
  { pattern: /^\.env\.example$/, scopes: ["typescript"] },
  { pattern: /^README\.md$/, scopes: ["brand"] },
  { pattern: /^[^/]+\.md$/, scopes: [] },
  // Read by pulse-ui's token tests (cd-tokens.test.ts, token-drift.test.ts); CI checks the sums too.
  { pattern: /^\.miragon\/brand-assets\.(?:yaml|sha256)$/, scopes: ["brand", "typescript"] },
  // The journeys: Pulse for VS Code's harness-isolation.test.ts reads that they start VS Code
  // through the screenshot driver.
  { pattern: /^\.miragon\/shots\//, scopes: ["brand", "typescript"] },
  { pattern: /^\.miragon\//, scopes: ["brand"] },
  { pattern: /^\.claude\//, scopes: [] },
  // The marketplace: the plugins job validates it and every plugin it lists, and the MCP server's
  // plugin test (the TypeScript job) reads that it lists the server's plugin.
  { pattern: /^\.claude-plugin\//, scopes: ["plugins", "typescript"] },
  // The shared editor settings: only the always-on format check reads them.
  { pattern: /^\.vscode\//, scopes: [] },
  { pattern: /^playground\/cibseven-example\//, scopes: ["cibseven-example"] },
  // The playground's Compose file: scripts/local-env.test.mjs reads it, and its engine image is
  // an Engines leg (scripts/engine-images.test.mjs), so a change runs the legs' read laws.
  { pattern: /^playground\/docker\/docker-compose\.yml$/, scopes: ["mcp-engines", "typescript"] },
  // Read by scripts/local-env.test.mjs (the engines of the playground's board).
  { pattern: /^playground\/(?:docker|boards)\//, scopes: ["typescript"] },
  { pattern: /^playground\//, scopes: [] },
  // The starter's try-out engine: its own job starts it; the template's format check reads it;
  // its image is an Engines leg (scripts/engine-images.test.mjs), so a change runs the legs too.
  {
    pattern: /^templates\/composed-server\/compose\.yaml$/,
    scopes: ["mcp-engines", "starter-engine", "template", "typescript"],
  },
  // The fixture module's document: test:host renders it too (own-view-module.ts).
  {
    pattern: /^templates\/fixtures\/prebuilt-module\/src\/board\.html$/,
    scopes: ["mcp", "template", "typescript"],
  },
  // The Claude artifact's agent file and README: the MCP server's plugin test reads the tools the
  // agent file names, and lint:github holds the release tag the README marks (a generic
  // extra-file of release-please); docs-refs reads both in its always-on job.
  { pattern: /^templates\/claude-artifact\/(?:AGENTS|README)\.md$/, scopes: ["typescript"] },
  // The Claude artifact's page as the template ships it: the MCP server's plugin test (the
  // TypeScript job) reads that it links no font host; the template's own job builds and tests it.
  { pattern: /^templates\/claude-artifact\/src\/page\.html$/, scopes: ["template", "typescript"] },
  { pattern: /^templates\/.*\.(?:md|png|jpe?g|gif|webp)$/, scopes: [] },
  // The token drift scan (pulse-ui) reads them; the template's own job tests them.
  { pattern: /^templates\//, scopes: ["template", "typescript"] },
]

/** Package files that checks outside the package read too; every rule a file matches adds. */
export const ALSO_READ_BY = [
  { pattern: /^apps\/cli\/README\.md$/, scopes: ["brand"] },
  // pulse-ui's README: its browser chat suite (src/browser-chat.test.ts) renders the example of
  // "Use in a page without a build" over the bundle, so the example it shows is one that runs, and
  // the MCP server's build-free test holds it to the release it says it runs from.
  { pattern: /^packages\/core\/ui\/README\.md$/, scopes: ["typescript"] },
  // widget-shell's README: its browser page suite renders the example of "Use in a page without a
  // build" over its browser bundle in Chromium, so the example it shows is one that runs, and the
  // MCP server's build-free test holds it to the release it says it runs from.
  { pattern: /^packages\/core\/widget-shell\/README\.md$/, scopes: ["typescript"] },
  // The charter of Pulse for VS Code's Camunda 8 sandbox: its architecture test
  // (apps/vscode/test/architecture/sandbox-c8-charter.test.ts) holds the business keys, counts and
  // port it names to the scenario catalogue and the clusters.
  { pattern: /^apps\/vscode\/sandbox-c8\/README\.md$/, scopes: ["typescript"] },
  // The Claude Code plugins the apps ship (apps/<app>/skills/<plugin>, each listed in
  // .claude-plugin/marketplace.json): the plugins job validates each and holds its version to its
  // app's manifest (PLUGIN_APPS). The MCP server's own tests read its plugin, prose included (the
  // plugin test): the TypeScript job runs them, while the package rules leave its prose to none.
  // The CLI's prose is code by the package rules.
  { pattern: /^apps\/mcp-server\/skills\//, scopes: ["plugins", "typescript"] },
  {
    pattern: new RegExp(`^apps/(?:${PLUGIN_APPS.join("|")})/(?:skills/|package\\.json$)`),
    scopes: ["plugins"],
  },
  // The docs package's manifest: the CLI bundles pages of it, so its licence test reads its
  // name and licence; it pins the docs kit (@miragon/docs-starter), whose tokens the token
  // drift test (pulse-ui) reads.
  { pattern: /^docs\/package\.json$/, scopes: ["cli", "typescript"] },
  // The one Camunda 7 REST spec, its patches and its route table, read as files: c7-client's
  // generate (the SDK, which the MCP server and the template build on) and the CLI's catalog
  // test read the patched spec c7-core's generate writes from them, and the licence tests of the
  // CLI and of c7-client the spec's info, texts, LICENSE and NOTICE. The MCP server's engine
  // suite sends through that SDK by that table (the rule below).
  {
    pattern: /^packages\/connectors\/c7\/c7-core\/(?:spec\/|src\/generated\/routes\.json$)/,
    scopes: ["cli", "mcp", "mcp-engines", "template", "typescript"],
  },
  // What the MCP server's Camunda 7 engine suites run (the connector's test:engines in the Engines
  // legs, which load its Camunda 8 suite and skip it; the Camunda 8 legs run that suite, the rule
  // below): c7-core's src (its runtime, the port and routes it reads by, its seed, its recorded
  // board) and the world's diagrams, the SDK, engine-core's conformance kit, the transport, the
  // profile format, the board package (its format and builder), and the connector's engine port and
  // connection, its runtime per dialect with the providers and the flavor table it picks one by,
  // the board feed's build (its board files, src/data/board-*.ts and the one XML read it draws a
  // diagram by), the instance list's build whose "With incident" chip the suite holds to a board's
  // counter (src/data/cockpit-data.ts and the reads it builds on), the status surfaces the status
  // world's suite holds to C7_STATUS_ENGINE (engine_status in src/tools/engines.ts; the health feed
  // and the verdict feed, their builders, floors, the incident scan, the verdict over it, the
  // statistics read and the day's history counts, and src/data/feeds.ts, route-feeds.ts and
  // screen-feeds.ts, which hold and register them), the screens it holds to C7_STATUS_SCREENS (the
  // process and the instance screen's feeds and the screens package's builders), the model's lists
  // as screens on the kit's world (engine_get_screen in src/tools/screens.ts, its input, its forms,
  // the instance list's, the search's, the incident list's and the job list's builders, the process
  // a list of a key reads and the model's list form, #767 and #841 M6), a process's counts per
  // activity the suite holds to the cockpit's (engine_activity_counts in
  // src/tools/process-numbers.ts with its input, its build and
  // the element counts and the counted versions it reads, #767 B2) and a process's numbers beside
  // them (engine_process_stats, its build, its floor and its buckets, which a cluster shares since
  // #767 B4, and the reads of the running instances, the jobs without retries and the end events
  // its build calls), an activity's page of incidents the suite pages on the world, read through
  // the contract's search by element since #767 C6, with the process it reads, the retry of an
  // incident and the change of a variable whose laws it runs through the module's plugin (their
  // tools, inputs and module, #842 S5 and S9; their runs in src/lib/core-adapter), its manifest and
  // its vitest configs. Any other change of these packages leaves the suite off.
  {
    pattern: new RegExp(
      "^packages/(?:" +
        [
          "connectors/c7/c7-core/(?:src|world)/",
          "connectors/c7/c7-client/src/",
          "connectors/engine/engine-core/src/",
          "core/http/src/",
          "core/profile/src/",
          "core/board/src/",
          "core/screens/src/",
          "connectors/engine/engine-connector/(?:src/lib/(?:core-adapter|engine)/|src/providers/|src/engine-provider\\.ts$|package\\.json$|vitest\\.(?:engines\\.)?config\\.ts$)",
          "connectors/engine/engine-connector/src/(?:board-files\\.ts|data/(?:board-[\\w.-]+|cockpit-data|definition-info|engine-reads)\\.ts|lib/bpmn/definition-xml\\.ts)$",
          "connectors/engine/engine-connector/src/(?:tools/engines|tools/screens|schemas/screens|data/(?:health-data|health-floor|cluster-scan|scan-verdict|statistics-floor|started-completed|history-recorded|answer-parts|feeds|route-feeds|json-forms|screen-feeds|screens/(?:verdict-data|engine-screen-data|screen-floor|process-screen-data|instance-screen-data|instance-list-data|instance-list-form|listed-process|find-data|incident-list-data|job-list-data|task-list-data)))\\.ts$",
          "connectors/engine/engine-connector/src/(?:tools/process-numbers|schemas/process-numbers|lib/bpmn/bpmn-parse|data/(?:activity-counts-data|element-counts|counted-process|process-stats-data|process-stats-floor|stats-buckets|process-incidents-data))\\.ts$",
          "connectors/engine/engine-connector/src/data/(?:activity-incidents-data|cockpit-process)\\.ts$",
          "connectors/engine/engine-connector/src/(?:module|tools/retry-incident|schemas/incidents|tools/change-variable|tools/cancel-instance|schemas/process-instances)\\.ts$",
        ].join("|") +
        ")",
    ),
    scopes: ["mcp-engines"],
  },
  // What the Camunda 8 legs run (the job legs of engines-camunda8.yml), read from the suites'
  // imports: the C8 adapter's conformance suite with the support it imports or reads (the cluster's start and
  // settings, the realm, the seed, the recorded board, the security checks, the walk of an
  // instance's element instances in key order, the names of a page's versions by a search of their
  // processes, the jobs search's and the user task search's filters and order, a variable past the
  // cluster's preview), its src, manifest and vitest configs;
  // c8-core's src and world (the runtime, the seed and the recordings, the diagrams the suites
  // deploy);
  // engine-core's src (the contract and its conformance kit); the transport
  // with its OAuth client; the board and the screens packages (the numbers both suites compare);
  // and the MCP server's Camunda 8 suite: the profile format and the module's configuration it
  // reads a camunda8 profile by (module.ts, plugin.ts, engine-profile*.ts, engine-config-error.ts,
  // the provider), the runtime and the call-time net (src/lib/engine), the board feed's build over
  // ENGINE_BOARDS_DIR, the screen feeds and their builders, the model's screen tool with its input
  // and forms and the checks of its lists (#767), the process its lists of a process read, the
  // strict forms those checks parse and the tenant laws over the tenant world with multi-tenancy
  // (#767 B7), a cluster's status (engine_status and the verdict feed over its incident scan and
  // its processes, #767, judged in c8-core's src since #841 J1, the server's floors and cuts in
  // src/data), its counts per activity with their input, their
  // build through the contract (src/data/contract) and what it shares with Camunda 7's (the
  // answer's form and badges, the counted versions' rules, the diagram's names, the failure text's
  // bound; #767 B2), a process's numbers through the contract with the floor, the buckets, the
  // answer's form and the end events' parse they share with Camunda 7's and c7-core's date reading
  // and bounded map they call (#767 B4), the refusal's text and the routes' marks, the cockpit's
  // offer by those marks and its routes' feeds, which refuse a cluster until a route serves one
  // (#767 C1), the overview's and the incidents' read of a cluster (their builders in
  // src/data/contract, the routes and the start that open them, the facts and the causes' processes
  // they share with Camunda 7's, #767 C2), the process's read of a cluster (its mapper in
  // src/data/contract over the process screen, the counts per element and the scan, #767 C4), an
  // instance's and its history's read of a cluster (their mappers in src/data/contract over the
  // web app's instance screen, #767 C5), a cause's and an activity's incidents (their mappers in
  // src/data/contract, the cause view's arguments and its search by ids it shares with Camunda
  // 7's, #767 C7), where a start of a cluster's incident opens (src/data/start-reroute, C7), the
  // jobs' read of a cluster (their mapper in src/data/contract over the screens' job list and the
  // process its key names, #841 J4, its check c8-jobs.test-support.ts, which holds the model's job
  // list to it, #841 M6, by job-lists.test-support.ts, and at an element and of an instance, #941,
  // by job-scopes.test-support.ts), the model's task list (its check in
  // screen-lists.test-support.ts, the reads its numbers test replays in task-lists.test-support.ts,
  // which the recording's cockpit reads import, #841 U6), an instance's inspection
  // (src/data/cluster-inspect and its view, the tool and its input, the selection's rule and
  // reasons in c7-core's src/select and src/errors, their words and the variable cut it shares with
  // Camunda 7's, #841 M1, its check c8-inspect.test-support.ts), a cluster's jobs without retries
  // in the overview, the status, the process and its numbers (src/data/contract/job-counts and the
  // routes' facts that flag a lower bound, #841 J5) and per element (src/data/contract/
  // element-failed-jobs and src/lib/engine/jobs-without-element, #841 J6), each element's open
  // user tasks (src/data/contract/element-open-tasks and the sum it shares with Camunda 7's in
  // src/data/activity-open-tasks, #841 U3, its checks c8-open-tasks.test-support.ts, which starts
  // c8-core's world/job-worker-task.bpmn, and c8-open-tasks-reads.test-support.ts), a process's and
  // the cluster's open user tasks (src/data/contract/process-open-tasks and task-counts, #841 U4,
  // over c8-core's guard through src/lib/engine/cluster-tasks, #941, checked by
  // c8-open-tasks.test-support.ts too), an instance's
  // variables (src/data/cluster-variables and the value it shares with the inspection, #841 M3,
  // its check c8-variables.test-support.ts, which starts c8-core's world/waits.bpmn), an
  // incident's ticket draft (the tool and its input, its read of a cluster in src/data/contract
  // and the draft it shares with Camunda 7's, #841 M4, its check
  // c8-incident-issue.test-support.ts), the model's incident list narrowed by its filters (#841
  // M5, its check incident-filters.test-support.ts), the retry of a cluster's incident and the
  // change of an instance's variable and its cancel (the tools and their inputs, their runs in
  // src/lib/core-adapter/incident-retry, variable-change and instance-cancel, the cluster's writes
  // in src/lib/engine, the admin-only list the scope reads, #842 S5, S9 and S8, their check
  // c8-retries.test-support.ts, scripts/ci-scopes.cluster-writes.test.mjs),
  // widget-shell's recording server, the suite's own support, manifest and vitest configs.
  // The module's other tools register in that suite too and read no Camunda 8 engine; the
  // tools/list goldens hold them on one (the TypeScript job), so a change to them leaves the legs
  // off.
  {
    pattern: new RegExp(
      "^packages/(?:" +
        [
          "connectors/c8/c8-core/(?:src|world)/",
          "connectors/c7/c7-core/src/(?:dates|util|select|errors)\\.ts$",
          "connectors/c8/c8-adapter/(?:src/|test/[\\w-]+\\.engine\\.test\\.ts$|package\\.json$|vitest\\.(?:engines\\.)?config\\.ts$)",
          "connectors/c8/c8-adapter/test/support/(?:(?:engine-container|incident-retries|instance-cancellations|job-search|job-worker-tasks|person-checks|person-sign-in\\.test-support|recorded-board|scope-walk|security-checks|seed-world|task-search|variable-changes|variable-preview|version-names)\\.ts|(?:cluster-settings|keycloak-realm)\\.json)$",
          "connectors/engine/engine-core/src/",
          "core/http/src/",
          "core/profile/src/",
          "core/board/src/",
          "core/screens/src/",
          "core/widget-shell/src/testing/",
          "connectors/engine/engine-connector/(?:src/lib/engine/|package\\.json$|vitest\\.(?:engines\\.)?config\\.ts$)",
          "connectors/engine/engine-connector/src/lib/core-adapter/(?:c8-[\\w.-]+|incident-retry|variable-change|instance-cancel|retry-tool\\.test-support|engine-image\\.test-support|compared-boards\\.test-support|screen-lists\\.test-support|job-lists\\.test-support|job-scopes\\.test-support|incident-filters\\.test-support|task-lists\\.test-support)\\.ts$",
          "connectors/engine/engine-connector/src/(?:module|plugin|engine-profiles|engine-profile-auth|engine-profile-words|engine-config-error|engine-boards|board-files|tool-names|feed-contracts|view-models\\.dialects|providers/index|providers/camunda8|lib/shared/camunda8-scope|lib/shared/admin-only-tools|lib/bpmn/definition-xml|lib/core-adapter/composites|tools/screens|schemas/screens|tools/engines|schemas/engines|tools/incident-issue|tools/retry-incident|tools/change-variable|tools/cancel-instance|schemas/incidents|tools/process-instances|schemas/process-instances|lib/core-adapter/workflow-errors|lib/mcp/variable-truncation|tools/test-support/(?:feed-payload|screen-forms)|widget-tools/data-feeds|widget-tools/cockpit|widget-tools/cockpit-offer)\\.ts$",
          "connectors/engine/engine-connector/src/data/(?:board-[\\w.-]+|feeds|route-feeds|routes|route-fact-flags|cockpit-start|health-processes|json-forms|screen-feeds|start-reroute|cluster-(?:incident-scan|status|status-processes|scan|detail-data|inspect|inspect-view|variables|variable-value)|id-search|screens/(?:[\\w-]+-data|instance-list-form|listed-process|screen-floor))\\.ts$",
          "connectors/engine/engine-connector/src/(?:tools/process-numbers|schemas/process-numbers|lib/mcp/failure-text|lib/mcp/incident-issue-draft|lib/bpmn/bpmn-parse|lib/shared/outside-facts|data/(?:contract/[\\w-]+|activity-counts-data|activity-diagram|activity-open-tasks|counted-process|cockpit-process|definition-info|engine-reads|process-stats-data|process-stats-floor|stats-buckets|answer-parts))\\.ts$",
        ].join("|") +
        ")",
    ),
    scopes: ["camunda8"],
  },
  // The CLI on a cluster (apps/cli/test/integration/camunda8.it.test.ts, #841 L5), the job cli of
  // the same legs, in a scope of its own (#941), so a change of the CLI alone leaves the adapter's,
  // the server's and the tenant suites off. In: what the suite imports or reads (its support, its
  // manifest and engine config, the cluster's settings and realm of the C8 adapter, c8-core's src
  // and world, engine-core, the transport and the profile format). It runs the CLI's bundle, and a
  // cluster's run passes the code each command shares (the entry and the refusal's hook, the
  // session and its sign-ins, the transport, the output), so every source tsdown builds the bundle
  // from is in: src but its tests and snapshots, and tsdown.config.ts, as Pulse for VS Code's e2e
  // on a cluster takes its extension whole. Of the packages the bundle imports, c7-core (but what
  // the rule above names of it, as when this suite ran in the camunda8 scope) and the migration
  // plan stay out, as the Camunda 7 family stays out of that e2e (scripts/ci-scopes.camunda8.test.mjs
  // walks the bundle from its entry); of them a cluster's run uses only c7-core's verdict
  // thresholds and their sentence, which the CLI's recorded numbers test holds
  // (status-world-c8.numbers.test.ts, cli). The CLI's unit tests and its Camunda 7 suites run the
  // Engines legs (cli).
  {
    pattern: new RegExp(
      "^(?:apps/cli/(?:" +
        [
          "test/integration/camunda8(?:\\.it\\.test\\.ts$|/)",
          "test/integration/support/(?:selection|cli|process|expect|temp|docker-host|jwt|trace|keycloak|login|secrets|token-cache)\\.ts$",
          "(?:package\\.json|tsdown\\.config\\.ts|vitest\\.integration\\.config\\.ts)$",
          "src/(?![\\w./-]*\\.test\\.ts(?:\\.snap)?$)",
        ].join("|") +
        ")|packages/(?:" +
        [
          "connectors/c8/c8-core/(?:src|world)/",
          "connectors/c7/c7-core/src/(?:dates|util|select|errors)\\.ts$",
          "connectors/c8/c8-adapter/test/support/(?:cluster-settings|keycloak-realm)\\.json$",
          "connectors/engine/engine-core/src/",
          "core/http/src/",
          "core/profile/src/",
        ].join("|") +
        "))",
    ),
    scopes: ["cli-camunda8"],
  },
]

export function packageScopes(dir) {
  const scopes = ["typescript"]
  const interfacePackage = INTERFACE_PACKAGES.some((name) => dir === `packages/${name}`)
  if (dir.startsWith("packages/") && !interfacePackage) scopes.push("mcp", "template")
  // The web app shows the MCP views on pages of the server: the MCP jobs run its suites.
  if (dir === "apps/mcp-server" || dir === "apps/web") scopes.push("mcp")
  if (dir === "apps/cli") scopes.push("cli")
  if (dir === "apps/vscode") scopes.push("vscode", "vscode-package")
  if (dir === "apps/orca") scopes.push("orca")
  return scopes
}

/** Only the .vsix reads the extension's listing. */
const packageProseScopes = (dir) => (dir === "apps/vscode" ? ["vscode-package"] : [])

/**
 * Pulse for VS Code's e2e suites run for what they read: each bundles the extension (the packages
 * apps/vscode depends on, transitively) and drives VS Code with the app's scripts, the one on
 * Camunda 7 (ci.yml's job vscode-e2e) on engine:up's engine with c7-core's world, the one on
 * Camunda 8 (engines-camunda8.yml) on the cluster the C8 adapter's c8.mjs starts with its stack and
 * c8-core's world. So a code change of the extension or of a package it bundles turns each on, the
 * other dialect's family aside: the extension loads it, which the VS Code smoke checks, and the
 * suite reads no engine through it (scripts/ci-scopes.vscode-camunda7.test.mjs and
 * ci-scopes.vscode-camunda8.test.mjs walk what each job reads).
 */
const E2E_SCOPES = [
  { scope: "vscode-camunda7", otherFamily: /^packages\/connectors\/c8\// },
  { scope: "vscode-camunda8", otherFamily: /^packages\/connectors\/c7\// },
]

/** The e2e scopes a change of `changedPackages` turns on. */
function e2eScopes(changedPackages, packages) {
  return E2E_SCOPES.filter(({ otherFamily }) => {
    const read = [...changedPackages].filter((dir) => !otherFamily.test(dir))
    return withDependents(read, packages).has("apps/vscode")
  }).map(({ scope }) => scope)
}

/** The CLI's tests read its README and skills. */
const proseIsCode = (dir) => dir === "apps/cli"

const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
]

/** `changed` plus all transitive dependents. */
export function withDependents(changed, packages) {
  const dirOf = new Map(packages.map(({ dir, manifest }) => [manifest.name, dir]))
  const dependents = new Map()
  for (const { dir, manifest } of packages) {
    for (const field of DEPENDENCY_FIELDS) {
      for (const name of Object.keys(manifest[field] ?? {})) {
        const dependency = dirOf.get(name)
        if (dependency === undefined) continue
        if (!dependents.has(dependency)) dependents.set(dependency, new Set())
        dependents.get(dependency).add(dir)
      }
    }
  }
  const affected = new Set(changed)
  const queue = [...changed]
  while (queue.length > 0) {
    for (const dependent of dependents.get(queue.pop()) ?? []) {
      if (affected.has(dependent)) continue
      affected.add(dependent)
      queue.push(dependent)
    }
  }
  return affected
}

const firstMatch = (rules, file) => rules.find(({ pattern }) => pattern.test(file))

const packageOf = (file, packages) => packages.find(({ dir }) => file.startsWith(`${dir}/`))

export function scopesFor(files, packages) {
  const scopes = new Set()
  const changedPackages = new Set()
  for (const file of files) {
    for (const { scopes: read } of ALSO_READ_BY.filter(({ pattern }) => pattern.test(file))) {
      for (const scope of read) scopes.add(scope)
    }
    const rule = firstMatch(PATH_RULES, file)
    const owner = rule === undefined ? packageOf(file, packages) : undefined
    if (rule !== undefined) {
      for (const scope of rule.scopes) scopes.add(scope)
    } else if (owner === undefined) {
      return new Set(SCOPES)
    } else if (
      PROSE.test(file) &&
      !PACKAGE_CODE.test(file.slice(owner.dir.length + 1)) &&
      !proseIsCode(owner.dir)
    ) {
      for (const scope of packageProseScopes(owner.dir)) scopes.add(scope)
    } else {
      changedPackages.add(owner.dir)
    }
  }
  for (const dir of withDependents(changedPackages, packages)) {
    for (const scope of packageScopes(dir)) scopes.add(scope)
  }
  for (const scope of e2eScopes(changedPackages, packages)) scopes.add(scope)
  return scopes
}

/** Files the PR's merge commit changes, or undefined without one. */
export function mergeCommitFiles(git) {
  try {
    git(["rev-parse", "--verify", "--quiet", "HEAD^2"])
  } catch {
    return undefined
  }
  return git(["diff", "--name-only", "HEAD^1", "HEAD"]).split("\n").filter(Boolean)
}

function readWorkspace(root) {
  const globs = workspaceGlobs(readFileSync(path.join(root, "pnpm-workspace.yaml"), "utf8"))
  return expandWorkspaceGlobs(root, globs).map((dir) => ({
    dir,
    manifest: JSON.parse(readFileSync(path.join(root, dir, "package.json"), "utf8")),
  }))
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])
if (isMain) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
  const git = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8" })
  const files = process.env.GITHUB_EVENT_NAME === "pull_request" ? mergeCommitFiles(git) : undefined
  const scopes = files === undefined ? new Set(SCOPES) : scopesFor(files, readWorkspace(root))
  const reason =
    files === undefined
      ? "not a pull request merge commit: every scope"
      : `${files.length} changed files`
  console.log(`CI scopes (${reason}):`)
  for (const scope of SCOPES) console.log(`  ${scopes.has(scope) ? "run " : "skip"} ${scope}`)
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(
      process.env.GITHUB_OUTPUT,
      SCOPES.map((scope) => `${scope}=${scopes.has(scope)}\n`).join(""),
    )
  }
}
