import { describe, expect, it } from "vitest"
import {
  clearTextCredentialRefusal,
  connectorIdRefusal,
  credentialsOf,
  variablesOf,
} from "../scripts/credentials.ts"
import { connectorRefusals, recordedReadsOf, type PageConnector } from "../scripts/connectors.ts"
import { connectPulse } from "../scripts/pulse-client.ts"
import { CONNECTORS, MCP_SERVERS, PAGE_TOOLS } from "../src/page.config.ts"

/**
 * Each connector's variables and credentials (scripts/credentials.ts, scripts/connectors.ts): the
 * page's own reads MCP_URL, MCP_TOKEN and each MCP_HEADER_<NAME>, another of CONNECTORS its own by
 * its id (MCP_URL_<ID>, MCP_TOKEN_<ID>, each MCP_HEADER_<ID>__<NAME>), under the same refusals; the
 * mask holds every connector's values; and what a recording keeps of each connector's calls, and
 * what publishing declares, follow CONNECTORS.
 */

const OWN_TOKEN = "own-token-5e1c09aa"
const CRM_TOKEN = "crm-token-90b7d3e1"
const CRM_KEY = "crm-key-c4a8f2b6"

describe("a connector's variables", () => {
  it("are MCP_URL, MCP_TOKEN and MCP_HEADER_ of the page's own, and its id's in capitals of another", () => {
    expect(variablesOf()).toEqual({ url: "MCP_URL", token: "MCP_TOKEN", header: "MCP_HEADER_" })
    expect(variablesOf("acme_crm")).toEqual({
      url: "MCP_URL_ACME_CRM",
      token: "MCP_TOKEN_ACME_CRM",
      header: "MCP_HEADER_ACME_CRM__",
    })
    expect(connectorIdRefusal("acme_crm")).toBeNull()
    for (const id of ["AcmeCrm", "acme__crm", "acme-crm", "_crm", "crm_"]) {
      expect(connectorIdRefusal(id), id).toContain(JSON.stringify(id))
    }
  })

  it("send each connector its own credentials, the page's own none of another's", () => {
    const env = {
      MCP_TOKEN: OWN_TOKEN,
      MCP_HEADER_X_TENANT: "acme",
      MCP_TOKEN_CRM: CRM_TOKEN,
      MCP_HEADER_CRM__X_API_KEY: CRM_KEY,
    }
    const own = credentialsOf(env, "page", ["page", "crm"])
    expect(own.headers).toEqual({ authorization: `Bearer ${OWN_TOKEN}`, "x-tenant": "acme" })
    expect(own.refusals).toEqual([])
    const crm = credentialsOf(env, "crm", ["page", "crm"])
    expect(crm.headers).toEqual({ authorization: `Bearer ${CRM_TOKEN}`, "x-api-key": CRM_KEY })
    expect(crm.variables).toEqual(["MCP_TOKEN_CRM", "MCP_HEADER_CRM__X_API_KEY"])
    // The mask holds every connector's values, whichever connector it serves.
    const line = `${OWN_TOKEN} ${CRM_TOKEN} ${CRM_KEY}`
    const masked = "[MCP_TOKEN] [MCP_TOKEN_CRM] [MCP_HEADER_CRM__X_API_KEY]"
    expect([own.mask(line), crm.mask(line)]).toEqual([masked, masked])
    expect(crm.heldIn({ owner: OWN_TOKEN })).toEqual([{ variable: "MCP_TOKEN", path: "owner" }])
  })

  it("refuse a header of a connector CONNECTORS lacks as the page's own, a header no name has", () => {
    const env = { MCP_HEADER_CMR__X_API_KEY: CRM_KEY, MCP_HEADER_CRM__X__KEY: CRM_KEY }
    expect(credentialsOf(env, "page", ["page", "crm"]).refusals).toEqual([
      expect.stringMatching(/^MCP_HEADER_CMR__X_API_KEY names no header/),
    ])
    expect(credentialsOf(env, "crm", ["page", "crm"]).refusals).toEqual([
      expect.stringMatching(/^MCP_HEADER_CRM__X__KEY names no header/),
    ])
  })

  it("refuse another connector's credentials over plain http beyond loopback, naming its address", async () => {
    const text = clearTextCredentialRefusal(
      new URL("http://crm.internal/mcp"),
      ["MCP_TOKEN_CRM"],
      "MCP_URL_CRM",
    )
    expect(text).toMatch(/^MCP_TOKEN_CRM is set, but MCP_URL_CRM is plain http to crm\.internal/)
    expect(text).toContain("Use an https address for MCP_URL_CRM")
    const crm: PageConnector = { id: "crm", name: "Acme CRM", tools: ["crm_deals_per_day"] }
    const env = { MCP_URL_CRM: "http://crm.internal/mcp", MCP_TOKEN_CRM: CRM_TOKEN }
    await expect(connectPulse(env, "test", crm, ["page", "crm"])).rejects.toMatchObject({
      lines: [expect.stringMatching(/^MCP_TOKEN_CRM is set, but MCP_URL_CRM is plain http/)],
    })
  })
})

describe("the page's connectors", () => {
  const own: PageConnector = { id: "page", name: "Pulse", tools: ["engine_process_stats"] }
  const crm: PageConnector = { id: "crm", name: "Acme CRM", tools: ["crm_deals", "shared"] }

  it("keep each connector's calls as the reads of its own tools say, another's from its own table", () => {
    const read = (path: string) => ({ paths: [path] })
    // The variant's recorded reads hold the page's own, other-recorded-reads.ts another's: one
    // tool on both keeps on each what the page reads there.
    const recorded = { engine_process_stats: read("now"), shared: read("own") }
    const others = { crm_deals: read("deals"), shared: read("x"), other: read("y") }
    expect(recordedReadsOf({ recorded, others }, [own, crm])).toEqual({
      reads: { engine_process_stats: read("now") },
      connectors: { "Acme CRM": { reads: { crm_deals: read("deals"), shared: read("x") } } },
    })
  })

  it("refuse an id no variable takes and one name twice", () => {
    expect(connectorRefusals([own, crm])).toEqual([])
    expect(connectorRefusals([own, { ...crm, id: "Acme" }, { ...crm, id: "crm" }])).toEqual([
      expect.stringContaining('names "Acme"'),
      expect.stringContaining("names the connector Acme CRM twice"),
    ])
  })

  it("are declared by publishing, one server each with exactly its tools, the page's own first", () => {
    expect(MCP_SERVERS[0]).toEqual({ server: CONNECTORS.page.name, tools: PAGE_TOOLS })
    expect(MCP_SERVERS).toEqual(
      Object.values(CONNECTORS).map(({ name, tools }) => ({ server: name, tools })),
    )
    expect(Object.keys(CONNECTORS).every((id) => connectorIdRefusal(id) === null)).toBe(true)
  })
})
