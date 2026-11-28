// @ts-check
/**
 * The planted imports of the MCP server's and the web app's test trees (F107, #688), which
 * `pnpm lint:architecture:app-tests` cruises: scripts/dependency-cruiser-gates.test.mjs plants
 * them in its fixture beside its own suites and cruises them with the real config, each case
 * [importer, specifier, exact rules] as there. Kept apart only because that test file is past its
 * length budget.
 */

const SERVER = "apps/mcp-server"
const WEB = "apps/web"
const APP_TESTS = "app-tests-leave-their-app-by-entries"
const APP_APP = "apps-never-import-apps"
const DEEP = "no-cross-package-deep-imports"

/** The files the cases import that no case plants in: each a leaf of the fixture. */
export const APP_TEST_LEAVES = [
  "scripts/third-party-licenses.mjs",
  "scripts/check-ratchets.mjs",
  "templates/claude-artifact/src/page.ts",
  "playground/boards/seed.ts",
  "docs/.vitepress/config.ts",
  "vitest.shared.ts",
  `${SERVER}/vite.config.ts`,
  `${SERVER}/test/support.ts`,
  `${WEB}/test/support.ts`,
]

/** One suite per rule, as SUITES of the gates test holds them. */
export const APP_TEST_SUITES = [
  {
    rule: APP_TESTS,
    title: "the server's and the web app's tests leave their app by a package's entry alone",
    cases: [
      // Their own app, a package's entry and the licence lister.
      [`${SERVER}/test/own.test.ts`, "../src/target.ts", []],
      [`${SERVER}/test/own.test.ts`, "./support.ts", []],
      [`${SERVER}/test/own.test.ts`, "../vite.config.ts", []],
      [`${SERVER}/test/own.test.ts`, "@miragon/pulse-widget-shell/testing", []],
      [`${SERVER}/test/own.test.ts`, "@miragon/pulse-widget-shell", []],
      [`${SERVER}/test/own.test.ts`, "../../../scripts/third-party-licenses.mjs", []],
      [`${SERVER}/test-host/own.spec.ts`, "../test/support.ts", []],
      [`${SERVER}/test-host/own.spec.ts`, "../src/lib.ts", []],
      [`${WEB}/test/own.test.ts`, "../src/lib.ts", []],
      [`${WEB}/test/own.test.ts`, "./support.ts", []],
      [`${WEB}/test/own.test.ts`, "@miragon/pulse-engine-connector", []],
      [`${WEB}/test/own.test.ts`, "../../../scripts/third-party-licenses.mjs", []],
      // Any other file of the repository's own by path.
      [`${SERVER}/test/escape.test.ts`, "../../../scripts/check-ratchets.mjs", [APP_TESTS]],
      [
        `${SERVER}/test/escape.test.ts`,
        "../../../templates/claude-artifact/src/page.ts",
        [APP_TESTS],
      ],
      [`${SERVER}/test/escape.test.ts`, "../../../vitest.shared.ts", [APP_TESTS]],
      [`${SERVER}/test-host/escape.spec.ts`, "../../../playground/boards/seed.ts", [APP_TESTS]],
      [
        `${SERVER}/test-host/escape.spec.ts`,
        "../../web/test/support.ts",
        [APP_TESTS, APP_APP, DEEP],
      ],
      [`${WEB}/test/escape.test.ts`, "../../../docs/.vitepress/config.ts", [APP_TESTS]],
      [`${WEB}/test/escape.test.ts`, "../../mcp-server/src/target.ts", [APP_TESTS, APP_APP, DEEP]],
      [`${WEB}/test/escape.test.ts`, "../../../packages/core/ui/src/target.ts", [APP_TESTS, DEEP]],
      // Another app's tests are not this rule's.
      ["apps/cli/test/escape.test.ts", "../../../scripts/check-ratchets.mjs", []],
    ],
  },
]
