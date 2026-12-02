// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import {
  OWN_SERVER_LISTING,
  ownServerListing,
  ownVariantFindings,
  ownVariantsOf,
} from "./artifact-connector.mjs"
import {
  FIXTURES,
  pageConfigOf,
  pageToolFindings,
  recordedFindings,
  recordingsOf,
  repoSide,
  TOOLS_FILE,
} from "./artifact-tools.mjs"
import { REPO_ROOT } from "./source-scan.mjs"
import { fullSurface } from "./tool-surface.mjs"

/**
 * The tools of a Claude artifact's variant of a server of your own (the template's `connector`
 * variant, scripts/artifact-connector.mjs says what is held and why): no tool named as a Pulse
 * tool is, each recorded load calling exactly the variant's tools, each call taking its tool as
 * the template's stand-in of the server lists it (read-only, its schemas) by widget-shell's
 * `toolCallFindings`; and neither Pulse's floor nor its goldens hold them. Needs widget-shell
 * built (scripts/artifact-arguments.mjs).
 */

const at = `${TOOLS_FILE}: VARIANT_TOOLS.connector`
/** What a finding of a call against the stand-in's listing says to do. */
const REMEDY =
  "correct the listing to what your server lists, or record the load again against the stand-in"
const PULSE = new Set(["engine_status", "engine_list_incidents"])
const readOnly = (name) => ({ name, annotations: { readOnlyHint: true } })
/** One recorded load of the connector page calling `tools`. */
const load = (name, ...tools) => ({
  file: `${FIXTURES}/${name}.json`,
  variant: "connector",
  server: "own",
  calls: tools.map((tool) => ({ tool, arguments: {} })),
})
/** The findings of the connector variant's `tools` against `listed` and `recordings`. */
const findingsOf = (tools, listed, recordings) =>
  ownVariantFindings({ name: "connector", tools, pulseNames: PULSE, listed, recordings })

/** The template's page config, its own server's stand-in and its recordings. */
const repo = () => ({
  config: pageConfigOf(readFileSync(path.join(REPO_ROOT, TOOLS_FILE), "utf8")),
  listed: ownServerListing(),
  recordings: recordingsOf(REPO_ROOT),
})

/** The repo's side for pageToolFindings, with the template's own variants and stand-in. */
function repoFindings({ config, listed, recordings }) {
  const { variant = "", variants = {}, servers = {} } = config
  const pulseSide = { surface: fullSurface(), appOnly: new Set(), floors: {} }
  const readOnlyFloor = new Set(repoSide().tools.keys())
  return pageToolFindings({
    ...pulseSide,
    readOnly: readOnlyFloor,
    variant,
    variants,
    servers,
    listed,
    recordings,
  })
}

describe("artifact-connector: a variant of a server of your own", () => {
  it("reads which variants are your own server's: VARIANT_SERVER's \"own\" alone", () => {
    assert.deepEqual(
      [...ownVariantsOf({ camunda7: "pulse", connector: "own", x: "mine" })],
      ["connector"],
    )
    assert.deepEqual([...ownVariantsOf()], [])
  })

  it("passes tools no Pulse tool is named as, listed read-only, each load calling every one", () => {
    const tools = ["desk_tickets_per_day", "desk_agents"]
    const listed = tools.map(readOnly)
    const loads = [load("a", ...tools, "desk_agents"), load("b", ...tools)]
    assert.deepEqual(findingsOf(tools, listed, loads), [])
  })

  it("fails a Pulse tool's name, the engine module's prefix, a tool twice and a tool the stand-in lists as a write or not at all", () => {
    const tools = ["engine_status", "engine_my_report", "desk_write", "desk_gone", "desk_write"]
    const listed = [
      readOnly("engine_status"),
      readOnly("engine_my_report"),
      { name: "desk_write", annotations: { readOnlyHint: false } },
    ]
    const pulseName = (tool) =>
      `${at}: ${tool} is named as a Pulse tool is, so a page would call Pulse where it means ` +
      "your server: name your server's tools as it lists them"
    // The write by widget-shell's words, once per load though the load calls it twice.
    const write =
      `${FIXTURES}/a.json: desk_write is not marked read-only (readOnlyHint: true), and a page ` +
      `calls only tools that read, as ${OWN_SERVER_LISTING} lists it: ${REMEDY}`
    assert.deepEqual(findingsOf(tools, listed, [load("a", ...tools)]), [
      pulseName("engine_status"),
      pulseName("engine_my_report"),
      `${at}: desk_gone is no tool the stand-in lists (${OWN_SERVER_LISTING})`,
      `${at} names desk_write twice`,
      write,
    ])
    assert.deepEqual(findingsOf([], [], [load("a")]), [
      `${at} is empty: the page calls no tool of your server`,
    ])
  })

  it("fails a load that calls a tool beyond the variant's or skips one, a load without calls and no load at all", () => {
    const tools = ["desk_tickets_per_day", "desk_agents"]
    const listed = tools.map(readOnly)
    const beyond = load("beyond", ...tools, "desk_export")
    const skips = load("skips", "desk_tickets_per_day")
    const broken = { ...load("broken"), calls: undefined }
    assert.deepEqual(findingsOf(tools, listed, [beyond, skips, broken]), [
      `${FIXTURES}/beyond.json: the recorded load calls desk_export, which ` +
        "VARIANT_TOOLS.connector leaves out, so the published page's call fails",
      `${FIXTURES}/skips.json: the recorded load never calls desk_agents of ` +
        "VARIANT_TOOLS.connector: a load calls every tool its page declares, so drop it, or " +
        "record the load again",
      `${FIXTURES}/broken.json: no calls array of the recorded { tool, arguments, result }`,
    ])
    assert.deepEqual(findingsOf(tools, listed, []), [
      `${FIXTURES}: no recorded load of the connector page shows what a load calls`,
    ])
  })

  it("holds each call to its tool's schemas as the stand-in lists them, by widget-shell's rule", () => {
    const tickets = {
      ...readOnly("desk_tickets_per_day"),
      inputSchema: {
        type: "object",
        properties: { queue: { type: "string" } },
        required: ["queue"],
        additionalProperties: false,
      },
      outputSchema: { type: "object", properties: { open: { type: "integer" } } },
    }
    const call = (args, structuredContent) => ({
      tool: tickets.name,
      arguments: args,
      result: { structuredContent },
    })
    const fits = { ...load("fits"), calls: [call({ queue: "q" }, { open: 3 })] }
    assert.deepEqual(findingsOf([tickets.name], [tickets], [fits]), [])
    const broken = { ...load("broken"), calls: [call({ team: "t" }, { open: "3", opened: 1 })] }
    const line = (what) =>
      `${FIXTURES}/broken.json: desk_tickets_per_day ${what}, as ${OWN_SERVER_LISTING} lists ` +
      `it: ${REMEDY}`
    assert.deepEqual(findingsOf([tickets.name], [tickets], [broken]), [
      line("lacks the required queue"),
      line("passes team, which the input schema does not take (additionalProperties: false)"),
      line("answers with open as string, where the output schema takes integer"),
      line("answers with opened, which the output schema does not name, so the server may drop it"),
    ])
  })

  it("holds an own variant to these rules in place of Pulse's floor, and a Pulse variant to the floor still", () => {
    const surface = [...PULSE].map((name) => ({ name, inputSchema: {} }))
    const side = { surface, appOnly: new Set(), readOnly: PULSE, variant: "camunda7" }
    const variants = { camunda7: ["engine_status"], connector: ["desk_tickets_per_day"] }
    const recordings = [
      { file: `${FIXTURES}/p.json`, variant: "camunda7", calls: [{ tool: "engine_status" }] },
      load("desk", "desk_tickets_per_day"),
    ]
    const listed = [readOnly("desk_tickets_per_day")]
    const servers = { camunda7: "pulse", connector: "own" }
    assert.deepEqual(pageToolFindings({ ...side, variants, recordings, servers, listed }), [])
    // Without VARIANT_SERVER every variant is Pulse's: the desk's tool is then no tool of Pulse.
    assert.deepEqual(pageToolFindings({ ...side, variants, recordings, listed }), [
      `${TOOLS_FILE}: VARIANT_TOOLS.connector: desk_tickets_per_day is no tool of the server ` +
        "(the admin golden)",
    ])
  })

  it("holds no answer of your own server to a Pulse golden", () => {
    const own = { ...load("desk", "desk_tickets_per_day"), calls: [{ tool: "desk_x" }] }
    assert.deepEqual(recordedFindings([own], { ...repoSide(), dataMaps: {} }), [])
  })
})

describe("artifact-connector: in the repo", () => {
  it("holds: the connector variant's tools are its own, listed read-only and called by its load", () => {
    const { config, listed, recordings } = repo()
    assert.deepEqual([...ownVariantsOf(config.servers)], ["connector"])
    assert.ok(
      recordings.some((each) => each.server === "own"),
      "no load of the connector page",
    )
    assert.deepEqual(repoFindings({ config, listed, recordings }), [])
  })

  it("bites: a Pulse tool's name, the stand-in's write, an argument it does not take and a load that calls one tool more", () => {
    const { config, listed, recordings } = repo()
    const variants = config.variants ?? {}
    const [tool = ""] = variants.connector ?? []
    const planted = {
      config: { ...config, variants: { ...variants, connector: [tool, "engine_status"] } },
      listed: [
        ...listed.map((each) => ({ ...each, annotations: { readOnlyHint: false } })),
        readOnly("engine_status"),
      ],
      recordings: recordings.map((each) =>
        each.server === "own"
          ? {
              ...each,
              calls: [
                ...each.calls.map((call) => ({
                  ...call,
                  arguments: { ...call.arguments, team: "t" },
                })),
                { tool: "engine_status" },
                { tool: "desk_x" },
              ],
            }
          : each,
      ),
    }
    const own = recordings.filter((each) => each.server === "own").map((each) => each.file)
    assert.deepEqual(repoFindings(planted), [
      `${at}: engine_status is named as a Pulse tool is, so a page would call Pulse where it ` +
        "means your server: name your server's tools as it lists them",
      ...own.flatMap((file) => [
        `${file}: ${tool} is not marked read-only (readOnlyHint: true), and a page calls only ` +
          `tools that read, as ${OWN_SERVER_LISTING} lists it: ${REMEDY}`,
        `${file}: ${tool} passes team, which the input schema does not take ` +
          `(additionalProperties: false), as ${OWN_SERVER_LISTING} lists it: ${REMEDY}`,
        `${file}: the recorded load calls desk_x, which VARIANT_TOOLS.connector leaves out, ` +
          "so the published page's call fails",
      ]),
    ])
  })
})
