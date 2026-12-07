// @ts-check
/**
 * The planted imports of the CLI's c8 layers (#841 L2): who in the CLI imports the Camunda 8
 * family's core and the engine contract, and by which entry. scripts/dependency-cruiser-gates.test.mjs
 * plants them in its fixture beside its own suites and cruises them with the real config, each
 * case [importer, specifier, exact rules, form] as there. Kept apart only because that test file
 * is past its length budget.
 */

const CLI = "apps/cli"
const C8_CORE = "@miragon/pulse-c8-core"
const ENGINE_CORE = "@miragon/pulse-engine-core"
const NO_TESTING = "shipped-code-not-to-testing"

/** The rule that keeps c8-core and engine-core in the CLI's c8 layers. */
export const CLI_C8_LAYERS = "cli-c8-cores-only-in-c8-layers"
/** The rule that holds the CLI's c8 layers to the main entries of those cores. */
export const CLI_C8_ENTRIES = "cli-c8-cores-by-their-main-entries"

/** One suite per rule, as SUITES of the gates test holds them. */
export const CLI_C8_SUITES = [
  {
    rule: CLI_C8_LAYERS,
    title:
      "in the CLI only the c8 layers (the cluster's API and adapter, and tests) import c8-core and engine-core",
    cases: [
      // A type or a value, in either c8 layer; any layer of the CLI's tests.
      [`${CLI}/src/api/camunda8-rest/transport.ts`, C8_CORE, [], "type"],
      [`${CLI}/src/engines/camunda8/adapter.ts`, C8_CORE, []],
      [`${CLI}/src/cli/commands/c8.ts`, C8_CORE, [CLI_C8_LAYERS]],
      [`${CLI}/src/engine-port/c8.ts`, C8_CORE, [CLI_C8_LAYERS], "type"],
      [`${CLI}/src/engines/camunda7/c8.ts`, C8_CORE, [CLI_C8_LAYERS]],
      // A look-alike of a c8 layer is no c8 layer.
      [`${CLI}/src/api/camunda8-restx/c8.ts`, C8_CORE, [CLI_C8_LAYERS]],
      [`${CLI}/src/api/camunda8-rest/c8.test.ts`, C8_CORE, []],
      [`${CLI}/test/support/c8.ts`, C8_CORE, []],
    ],
  },
  {
    rule: CLI_C8_ENTRIES,
    title: "the CLI's c8 layers import c8-core and engine-core by their main entries alone",
    cases: [
      [`${CLI}/src/engines/camunda8/entry-file.ts`, `${C8_CORE}/dist/index.js`, []],
      [`${CLI}/src/engines/camunda8/kit.ts`, `${C8_CORE}/testing`, [CLI_C8_ENTRIES, NO_TESTING]],
      [
        `${CLI}/src/api/camunda8-rest/deep.ts`,
        `${C8_CORE}/dist/reading/version-floor.js`,
        [CLI_C8_ENTRIES],
      ],
      [
        `${CLI}/src/api/camunda8-rest/world.ts`,
        `${ENGINE_CORE}/testing`,
        [CLI_C8_ENTRIES, NO_TESTING],
      ],
    ],
  },
]
