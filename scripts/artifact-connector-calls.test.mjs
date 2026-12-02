// @ts-check
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, it } from "node:test"
import { connectorFindings, ownCallsOf, ownServerListing } from "./artifact-connector.mjs"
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
 * A Claude artifact that reads connectors beside its own (CONNECTORS of the template's
 * src/page.config.ts, scripts/artifact-connector.mjs says what is held and why), held a connector
 * at a time: each entry with a name of its own and its tools, a Pulse connector's on the floor,
 * an own one's named as no Pulse tool is; each recorded call of one naming a declared connector
 * and one of its tools, the page's own recording calling every tool of each; the variant's rules
 * holding the page's own calls alone, and a Pulse connector's calls held to Pulse's goldens.
 */

const PULSE = new Set(["engine_status", "engine_list_incidents"])
const CRM = { name: "Acme CRM", server: "own", tools: ["crm_deals_per_day"] }
const PULSE_TEST = { name: "Pulse test", server: "pulse", tools: ["engine_status"] }
const PAGE_FILE = `${FIXTURES}/first-line.json`
/** A recorded load at `file`, each call `[tool, connector?]`. */
const load = (file, ...calls) => ({
  file,
  variant: "connector",
  server: "own",
  calls: calls.map(([tool, connector]) => ({
    tool,
    arguments: {},
    ...(connector === undefined ? {} : { connector }),
  })),
})
/** The connector findings of `connectors` and `recordings`, a Pulse connector's floor stubbed. */
const findingsOf = (connectors, recordings) =>
  connectorFindings({
    connectors,
    recordings,
    pageFile: PAGE_FILE,
    pulseNames: PULSE,
    pulseFindings: (id, tools) =>
      tools.filter((tool) => !PULSE.has(tool)).map((tool) => `floor: ${id} ${tool}`),
  })
const at = (id) => `${TOOLS_FILE}: CONNECTORS.${id}`

describe("artifact-connector: the connectors a page reads beside its own", () => {
  it("reads CONNECTORS as declared, the page's own entry naming neither name nor tools", () => {
    const source = [
      'export const CONNECTOR_NAME = "Support desk"',
      "export const CONNECTORS = {",
      "  page: { name: CONNECTOR_NAME, server: VARIANT_SERVER[VARIANT], tools: PAGE_TOOLS },",
      '  crm: { name: "Acme CRM", server: "own", tools: ["crm_deals_per_day", extra] },',
      "  odd: name,",
      "} as const satisfies Readonly<Record<string, Connector>>",
    ].join("\n")
    assert.deepEqual(pageConfigOf(source).connectors, {
      page: {},
      crm: {
        name: "Acme CRM",
        server: "own",
        tools: ["crm_deals_per_day", "<not a string literal: extra>"],
      },
      odd: {},
    })
  })

  it("passes connectors with names and tools of their own that the page's recording calls", () => {
    const connectors = { page: {}, crm: CRM, test: PULSE_TEST }
    const page = load(
      PAGE_FILE,
      ["desk"],
      ["crm_deals_per_day", "Acme CRM"],
      ["engine_status", "Pulse test"],
    )
    assert.deepEqual(findingsOf(connectors, [page, load(`${FIXTURES}/x.json`, ["desk"])]), [])
    // A page of one connector declares none beside it, and a config without CONNECTORS is read
    // as such too.
    assert.deepEqual(findingsOf({ page: {} }, [page].map(ownCallsOf)), [])
    assert.deepEqual(findingsOf(undefined, []), [])
  })

  it("fails an entry without the page's own, a name, a server or tools, a name or tool twice, a Pulse name and the floor", () => {
    const connectors = {
      crm: { ...CRM, tools: ["crm_x", "engine_report", "crm_x"] },
      again: { ...CRM, tools: ["crm_y"] },
      nameless: { server: "own", tools: ["crm_z"] },
      odd: { name: "Odd", server: "mine" },
      test: { ...PULSE_TEST, tools: ["engine_status", "engine_gone"] },
    }
    assert.deepEqual(findingsOf(connectors, []), [
      `${TOOLS_FILE}: CONNECTORS names no page, the page's own connector`,
      `${at("crm")} names crm_x twice`,
      `${at("crm")}: engine_report is named as a Pulse tool is, so a page would call Pulse where ` +
        "it means your server: name your server's tools as it lists them",
      `${at("again")} names Acme CRM, as CONNECTORS.crm does`,
      `${at("nameless")}: its name is no string literal`,
      `${at("odd")}: its server is mine, neither "pulse" nor "own"`,
      `${at("odd")}: it names no tool`,
      "floor: test engine_gone",
    ])
  })

  it("fails a call on a connector CONNECTORS lacks, a tool its entry leaves out and a tool the page's recording skips", () => {
    const connectors = { page: {}, crm: { ...CRM, tools: ["crm_deals_per_day", "crm_owners"] } }
    const page = load(PAGE_FILE, ["crm_deals_per_day", "Acme CRM"], ["crm_export", "Acme CRM"])
    const other = load(`${FIXTURES}/x.json`, ["shop_orders", "Shop"])
    assert.deepEqual(findingsOf(connectors, [page, other]), [
      `${PAGE_FILE}: the recorded load calls crm_export on Acme CRM, which CONNECTORS.crm leaves ` +
        "out, so the published page's call fails",
      `${FIXTURES}/x.json: the recorded load calls shop_orders on Shop, which CONNECTORS does ` +
        "not name, so the published page's call fails",
      `${PAGE_FILE}: the recorded load never calls crm_owners on Acme CRM of CONNECTORS.crm: a ` +
        "load calls every tool its page declares, so drop it, or record the load again",
    ])
  })
})

describe("artifact-tools: a recording's calls, a connector at a time", () => {
  const surface = [...PULSE].map((name) => ({ name, inputSchema: {} }))
  const side = { surface, appOnly: new Set(), readOnly: PULSE, variant: "connector" }
  const variants = { connector: ["desk"] }
  const servers = { connector: "own" }
  const listed = [{ name: "desk", annotations: { readOnlyHint: true } }]

  it("holds the variant's tools to the page's own calls, a connector's calls to its entry", () => {
    const connectors = { page: {}, crm: CRM, test: PULSE_TEST }
    const page = load(
      PAGE_FILE,
      ["desk"],
      ["crm_deals_per_day", "Acme CRM"],
      ["engine_status", "Pulse test"],
    )
    const context = { ...side, variants, servers, listed, recordings: [page] }
    assert.deepEqual(pageToolFindings({ ...context, connectors, pageKey: "first-line" }), [])
    // The Pulse connector's tool is held to the floor as a variant's is.
    const offFloor = { ...connectors, test: { ...PULSE_TEST, tools: ["engine_status", "x_y"] } }
    assert.deepEqual(
      pageToolFindings({ ...context, connectors: offFloor, pageKey: "first-line" }),
      [
        `${at("test")}: x_y is no tool of the server (the admin golden)`,
        `${PAGE_FILE}: the recorded load never calls x_y on Pulse test of CONNECTORS.test: a load ` +
          "calls every tool its page declares, so drop it, or record the load again",
      ],
    )
  })

  it("holds a call on a Pulse connector to Pulse's goldens, and one on your own server's to none", () => {
    const repo = { ...repoSide(), dataMaps: {} }
    const connectors = { "Pulse test": "pulse", "Acme CRM": "own" }
    const calls = [
      { tool: "engine_status", arguments: { unknown: 1 }, connector: "Pulse test" },
      { tool: "crm_deals_per_day", arguments: { unknown: 1 }, connector: "Acme CRM" },
    ]
    const recording = { file: PAGE_FILE, variant: "connector", server: "own", connectors, calls }
    const findings = recordedFindings([recording], repo)
    assert.ok(findings.length > 0, "no finding for the Pulse connector's call")
    assert.ok(findings.every((line) => line.startsWith(`${PAGE_FILE}: engine_status `)))
  })
})

describe("artifact-connector: the connectors in the repo", () => {
  const config = () => pageConfigOf(readFileSync(path.join(REPO_ROOT, TOOLS_FILE), "utf8"))
  /** pageToolFindings over the repo's side and template, `plant` changing what it reads. */
  function repoFindings(plant = (/** @type {any} */ each) => each) {
    const { variant = "", variants = {}, servers = {}, connectors, pageKey } = plant(config())
    return pageToolFindings({
      surface: fullSurface(),
      appOnly: new Set(),
      readOnly: new Set(repoSide().schemas.keys()),
      variant,
      variants,
      servers,
      listed: ownServerListing(),
      recordings: plant(recordingsOf(REPO_ROOT)),
      connectors,
      pageKey,
    })
  }

  it("holds: the template declares its own connector alone, and no recording calls another", () => {
    assert.deepEqual(config().connectors, { page: {} })
    assert.deepEqual(
      recordingsOf(REPO_ROOT).flatMap((each) => each.calls.filter((call) => call.connector)),
      [],
    )
    assert.deepEqual(repoFindings(), [])
  })

  it("bites: a connector beside the page's own with a Pulse tool's name, and a call on one it lacks", () => {
    const planted = repoFindings((read) =>
      Array.isArray(read)
        ? read.map((each, i) =>
            i === 0 ? { ...each, calls: [...each.calls, { tool: "x", connector: "Shop" }] } : each,
          )
        : { ...read, connectors: { ...read.connectors, crm: { ...CRM, tools: ["engine_x"] } } },
    )
    const [first = ""] = recordingsOf(REPO_ROOT).map((each) => each.file)
    assert.deepEqual(planted, [
      `${at("crm")}: engine_x is named as a Pulse tool is, so a page would call Pulse where it ` +
        "means your server: name your server's tools as it lists them",
      `${first}: the recorded load calls x on Shop, which CONNECTORS does not name, so the ` +
        "published page's call fails",
      `${FIXTURES}/${config().pageKey}.json: the recorded load never calls engine_x on Acme CRM ` +
        "of CONNECTORS.crm: a load calls every tool its page declares, so drop it, or record the " +
        "load again",
    ])
  })
})
