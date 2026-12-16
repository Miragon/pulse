import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { listedOf } from "./artifact-arguments.mjs"
import { OUTPUT_GOLDENS } from "./artifact-kinds.mjs"
import { ownServerListing } from "./artifact-connector.mjs"
import { LACKS } from "./artifact-shapes.mjs"
import {
  answerRemedyOf,
  callRemedyOf,
  FIXTURES,
  OTHER_FIXTURES,
  pageConfigOf,
  pageToolFindings,
  recordedFindings,
  recordingsOf,
  repoSide,
  TOOLS_FILE,
  variantFloors,
} from "./artifact-tools.mjs"
import { REPO_ROOT } from "./source-scan.mjs"
import { appOnlyFeeds, fullSurface } from "./tool-surface.mjs"

/**
 * The tools a Claude artifact on Pulse declares and calls (templates/claude-artifact), each
 * variant's (scripts/artifact-tools.mjs says what is held and why): model tools of the read-only
 * floor, every one of them called by a recorded load of its variant and none beyond them, each
 * recorded answer held to its tool's output golden by shape and each call's arguments to its input
 * schema (widget-shell's built `toolCallFindings`), the loads of other processes a copy records
 * from included.
 */

const tool = (name, _meta) => ({ name, inputSchema: {}, _meta })
const SURFACE = [
  tool("engine_status"),
  tool("engine_list_incidents"),
  tool("engine_delete_process_instance"),
  tool("engine_bpmn_xml_data", { ui: { visibility: ["app"] } }),
  tool("engine_open_cockpit", { ui: { resourceUri: "ui://views/engine_open_cockpit.html" } }),
]
const CONTEXT = {
  surface: SURFACE,
  appOnly: new Set(["engine_bpmn_xml_data"]),
  readOnly: new Set(["engine_status", "engine_list_incidents", "engine_open_cockpit"]),
  variant: "camunda7",
}
/** One recorded load of `variant` (none: the dashboard, recorded before the variants). */
const load = (variant, ...tools) => ({
  file: `${FIXTURES}/${variant ?? "p"}.json`,
  ...(variant === undefined ? {} : { variant }),
  calls: tools.map((name) => ({ tool: name, arguments: {} })),
})
const recorded = (...tools) => [load(undefined, ...tools)]
/** The findings of one variant's `pageTools`, the dashboard's, against `recordings`. */
const findingsOf = (pageTools, recordings) =>
  pageToolFindings({ ...CONTEXT, variants: { camunda7: pageTools }, recordings })
const at = `${TOOLS_FILE}: VARIANT_TOOLS.camunda7`

/** VARIANT and VARIANT_TOOLS as the template declares them. */
const repoConfig = () => pageConfigOf(readFileSync(path.join(REPO_ROOT, TOOLS_FILE), "utf8"))

/**
 * The server's side as the repo's goldens give it, each variant's further floor included, and the
 * template's: whose server each variant reads, and the stand-in of a server of your own.
 */
const repoContext = () => ({
  surface: fullSurface(),
  appOnly: appOnlyFeeds(),
  readOnly: new Set(repoSide().tools.keys()),
  floors: variantFloors(),
  servers: repoConfig().servers,
  listed: ownServerListing(),
})

describe("artifact-tools: the tools a Claude artifact declares and calls", () => {
  it("reads VARIANT and VARIANT_TOOLS as declared, a type, `as const` and `satisfies` included", () => {
    const source = [
      'export const VARIANT: Variant = "camunda8"',
      "export const VARIANT_TOOLS = {",
      '  camunda7: ["engine_status", "a"],',
      '  "camunda8": ["engine_status"] as const,',
      "} as const satisfies Record<string, readonly string[]>",
    ].join("\n")
    assert.deepEqual(pageConfigOf(source), {
      variant: "camunda8",
      variants: { camunda7: ["engine_status", "a"], camunda8: ["engine_status"] },
      servers: undefined,
      connectors: undefined,
      pageKey: undefined,
      retired: [],
    })
    assert.deepEqual(pageConfigOf("const OTHER = 1"), {
      variant: undefined,
      variants: undefined,
      servers: undefined,
      connectors: undefined,
      pageKey: undefined,
      retired: [],
    })
    assert.deepEqual(
      pageConfigOf("const extra = 'x'\nexport const VARIANT_TOOLS = { camunda7: [extra] }")
        .variants,
      { camunda7: ["<not a string literal: extra>"] },
    )
  })

  it("passes model tools of the read-only floor that the recorded loads call, every one", () => {
    const pageTools = ["engine_status", "engine_list_incidents"]
    assert.deepEqual(findingsOf(pageTools, recorded(...pageTools, "engine_status")), [])
  })

  it("fails an unknown tool, an app-only feed, a view tool, a write and a name twice", () => {
    const pageTools = [
      "engine_status",
      "engine_made_up",
      "engine_bpmn_xml_data",
      "engine_open_cockpit",
      "engine_delete_process_instance",
      "engine_status",
    ]
    assert.deepEqual(findingsOf(pageTools, recorded(...pageTools)), [
      `${at}: engine_made_up is no tool of the server (the admin golden)`,
      `${at}: engine_bpmn_xml_data is an app-only feed of the server's own views; a page calls ` +
        "model tools",
      `${at}: engine_open_cockpit is a view tool, whose result a host renders; a page reads data`,
      `${at}: engine_delete_process_instance is not on the read-only floor, so a server without ` +
        "OAuth, or a toolset without it, refuses the page's call",
      `${at} names engine_status twice`,
    ])
  })

  it("fails a recorded call its variant leaves out, and a declared tool no load of it calls", () => {
    assert.deepEqual(
      findingsOf(["engine_status", "engine_list_incidents"], recorded("engine_status", "engine_x")),
      [
        `${FIXTURES}/p.json: the recorded load calls engine_x, which VARIANT_TOOLS.camunda7 ` +
          "leaves out, so the published page's call fails",
        `${at} declares engine_list_incidents, which no recorded load of the camunda7 page ` +
          "calls: drop it, or record a load that calls it",
      ],
    )
  })

  it("holds each variant to its own loads: another variant's tool fails, as an unknown variant does", () => {
    const variants = { camunda7: ["engine_status"], camunda8: ["engine_list_incidents"] }
    const loads = [load("camunda7", "engine_status"), load("camunda8", "engine_list_incidents")]
    assert.deepEqual(pageToolFindings({ ...CONTEXT, variants, recordings: loads }), [])
    assert.deepEqual(
      pageToolFindings({
        ...CONTEXT,
        variant: "camunda9",
        variants,
        recordings: [
          ...loads,
          load("camunda8", "engine_status"),
          load("camunda5", "engine_status"),
        ],
      }),
      [
        `${TOOLS_FILE}: VARIANT is camunda9, which VARIANT_TOOLS does not name`,
        `${FIXTURES}/camunda8.json: the recorded load calls engine_status, which ` +
          "VARIANT_TOOLS.camunda8 leaves out, so the published page's call fails",
        `${FIXTURES}/camunda5.json: records the camunda5 page, which VARIANT_TOOLS does not name`,
      ],
    )
  })

  it("fails a variant without a recorded load, and a recording without its calls", () => {
    assert.deepEqual(
      pageToolFindings({
        ...CONTEXT,
        variants: { camunda7: ["engine_status"], camunda8: ["engine_status"] },
        recordings: [{ file: `${FIXTURES}/p.json`, calls: undefined }],
      }),
      [
        `${FIXTURES}/p.json: no calls array of the recorded { tool, arguments, result }`,
        `${at} declares engine_status, which no recorded load of the camunda7 page calls: drop ` +
          "it, or record a load that calls it",
        `${FIXTURES}: no recorded load of the camunda8 page shows what a load calls`,
      ],
    )
  })

  it("holds in the repo: each variant declares, and its recordings call, model tools of the floor", () => {
    const { variant, variants, servers } = repoConfig()
    assert.ok(variants !== undefined, `${TOOLS_FILE} declares no VARIANT_TOOLS object literal`)
    assert.deepEqual(Object.keys(variants).sort(), ["camunda7", "camunda8", "connector"])
    assert.deepEqual(servers, { camunda7: "pulse", camunda8: "pulse", connector: "own" })
    assert.equal(variant, "camunda7", `${TOOLS_FILE}: the template ships its dashboard`)
    for (const [name, tools] of Object.entries(variants)) {
      assert.ok(tools.length > 0, `${TOOLS_FILE}: VARIANT_TOOLS.${name} is empty`)
    }
    const recordings = recordingsOf(REPO_ROOT)
    assert.deepEqual([...new Set(recordings.map((each) => each.variant))].sort(), [
      "camunda7",
      "camunda8",
      "connector",
    ])
    assert.deepEqual(pageToolFindings({ ...repoContext(), variant, variants, recordings }), [])
  })

  it("bites in the repo: a Camunda 7 tool among the camunda8 variant's fails on a cluster's floor", () => {
    const { variant, variants } = repoConfig()
    const planted = "engine_list_process_instances"
    // A copy that adds it and records its load on a Camunda 7 engine: the floor of a Camunda 7
    // server holds it, so only the floor of a server of clusters catches it.
    const recordings = recordingsOf(REPO_ROOT).map((each) =>
      each.variant === "camunda8"
        ? { ...each, calls: [...each.calls, { tool: planted, arguments: {} }] }
        : each,
    )
    const camunda8 = [...variants.camunda8, planted]
    assert.deepEqual(
      pageToolFindings({
        ...repoContext(),
        variant,
        variants: { ...variants, camunda8 },
        recordings,
      }),
      [
        `${TOOLS_FILE}: VARIANT_TOOLS.camunda8: ${planted} is not on the read-only floor of a ` +
          "server of Camunda 8 clusters (apps/mcp-server/test/__golden__/tools-c8-read-only.json), " +
          "so the page's call fails on a cluster",
      ],
    )
  })
})

/**
 * Plants violations in the repo's recordings, `expect`ing each finding that `plant` causes with
 * its recording's `remedyOf`.
 */
function assertBites(remedyOf, plant) {
  const [side, recordings, expected] = [repoSide(), recordingsOf(REPO_ROOT), []]
  // A load of a server of your own answers no Pulse tool: no golden of Pulse's holds it.
  for (const recording of recordings.filter((each) => each.server !== "own")) {
    for (const call of recording.calls) {
      plant(call, side, (line) =>
        expected.push(`${recording.file}: ${call.tool}${line}; ${remedyOf(recording)}`),
      )
    }
  }
  assert.ok(expected.length > 0, "no recorded call to plant a violation in")
  assert.deepEqual(recordedFindings(recordings, side).sort(), expected.sort())
  return expected
}

describe("artifact-tools: the recorded answers and arguments against the server's goldens", () => {
  it("holds arguments to the input schema as the golden lists it: required, strict, typed, in its enum but engine's", () => {
    const tool = {
      name: "engine_t",
      inputSchema: {
        type: "object",
        properties: {
          engine: { type: "string", enum: ["default"] },
          key: { type: "string" },
          bucket: { type: "string", enum: ["day", "hour"] },
          version: { type: "integer" },
        },
        required: ["key", "bucket"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: true },
    }
    const side = {
      ...repoSide(),
      tools: new Map([[tool.name, listedOf(tool)]]),
      withoutGolden: { [tool.name]: "a planted tool" },
    }
    const recording = { file: "p.json" }
    const findingsOf = (args) =>
      recordedFindings([{ ...recording, calls: [{ tool: tool.name, arguments: args }] }], side)
        .filter((line) => line.startsWith("p.json"))
        .map((line) =>
          line.slice("p.json: engine_t ".length, -`; ${callRemedyOf(recording)}`.length),
        )
    const cases = [
      [{ key: "k", bucket: "day", engine: "playground", version: 2 }, []],
      [undefined, ["passes its arguments as undefined, where the input schema takes object"]],
      [
        { bucket: "week", timeZone: "Europe/Berlin", version: 1.5, engine: 3 },
        [
          "lacks the required key",
          'passes bucket "week", not one of ["day","hour"]',
          "passes timeZone, which the input schema does not take (additionalProperties: false)",
          "passes version as number, where the input schema takes integer",
          "passes engine as number, where the input schema takes string",
        ],
      ],
    ]
    for (const [args, expected] of cases) assert.deepEqual(findingsOf(args), expected)
  })

  it("holds answers to the golden's shape, values and data keys aside, null a wildcard", () => {
    const golden = {
      items: [{ id: "a", note: null, at: "t" }],
      endedAt: { E1: 0 },
      empty: [],
      now: { running: 1 },
      byId: { a: 1 },
    }
    const answer = {
      items: [{ id: 7, note: { message: "m" }, at: null }],
      endedAt: { E2: 3, E3: { atLeast: 1 }, E4: "x" },
      empty: [{ anything: 1 }],
      now: { runningInstances: 1 },
      byId: { b: 1 },
      extra: { deep: 1 },
    }
    const calls = [
      { tool: "t", result: { structuredContent: answer } },
      { tool: "t", result: { isError: true } },
      { tool: "engine_x" },
      { tool: "engine_w" },
    ]
    const findings = recordedFindings([{ file: "p.json", calls }], {
      goldens: new Map(Object.entries({ t: golden, engine_y: {} })),
      tools: new Map(),
      withoutGolden: { engine_w: "why", engine_y: "why" },
      dataMaps: { t: ["endedAt", "m"] },
    })
    const where = "where the output golden holds"
    assert.deepEqual(findings, [
      ...[
        `items[].id as number, ${where} string`,
        `endedAt.* as string, ${where} number`,
        `now.runningInstances, ${LACKS}`,
        `byId.b, ${LACKS}`,
        `extra, ${LACKS}`,
      ].map((line) => `p.json: t's answer holds ${line}; ${answerRemedyOf({ file: "p.json" })}`),
      `p.json: engine_x has no output golden (${OUTPUT_GOLDENS}/engine_x.json) and ` +
        "WITHOUT_OUTPUT_GOLDEN does not name it, so nothing holds its answer to the server's",
      "WITHOUT_OUTPUT_GOLDEN names engine_y, which has an output golden: drop it",
      "DATA_KEYED_MAPS lists t m, where its output golden holds no map",
      "DATA_KEYED_MAPS lists t m, where no recorded answer holds a map",
    ])
  })

  it("holds in the repo: each recorded answer has its golden's shape, each call's arguments its schema", () => {
    assert.deepEqual(recordedFindings(recordingsOf(REPO_ROOT)), [])
  })

  it("bites on the repo's recordings: a renamed field and an extra key in each answer a golden holds", () => {
    const expected = assertBites(answerRemedyOf, ({ tool, result }, { goldens }, expect) => {
      const answer = result?.structuredContent
      if (!goldens.has(tool) || answer === undefined) return
      const [first] = Object.keys(answer)
      Object.assign(answer, { [`${first}Renamed`]: answer[first], plantedExtra: 1 })
      delete answer[first]
      expect(`'s answer holds ${first}Renamed, ${LACKS}`)
      expect(`'s answer holds plantedExtra, ${LACKS}`)
    })
    // The loads of other processes are recorded in the template and moved where a copy reads
    // them, each against the server of its variant.
    const others = {
      assessCreditworthiness: "pnpm play",
      "pulse-dispatch": "a Pulse MCP server over c8:up (VARIANT camunda8)",
    }
    for (const [key, server] of Object.entries(others)) {
      const other = `${OTHER_FIXTURES}/${key}.json: `
      for (const line of expected.filter((each) => each.startsWith(other))) {
        assert.ok(
          line.includes(
            `pnpm record -- --page ${key} there against ${server} and move its ` +
              `fixtures/${key}.json to templates/fixtures/claude-artifact/`,
          ),
          line,
        )
      }
      assert.ok(
        expected.some((each) => each.startsWith(other)),
        `no finding in ${other}`,
      )
    }
  })

  it("bites on the repo's recordings: a missing required key, an unknown key, a value outside an enum", () => {
    const expected = assertBites(callRemedyOf, ({ tool, arguments: args }, { tools }, expect) => {
      const { required = [], properties = {} } = tools.get(tool)?.inputSchema ?? {}
      delete args[required[0]]
      args.plantedKey = 1
      expect(` lacks the required ${required[0]}`)
      expect(
        " passes plantedKey, which the input schema does not take (additionalProperties: false)",
      )
      for (const [key, { enum: options }] of Object.entries(properties)) {
        if (!options || key === "engine" || !Object.hasOwn(args, key)) continue
        args[key] = "plantedOutsideEnum"
        expect(` passes ${key} "plantedOutsideEnum", not one of ${JSON.stringify(options)}`)
      }
    })
    assert.match(expected.join("\n"), /not one of/, "no enum value planted")
  })
})
