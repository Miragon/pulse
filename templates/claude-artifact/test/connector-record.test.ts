import { execFile } from "node:child_process"
import { readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { promisify } from "node:util"
import { recordingFindings } from "@miragon/pulse-widget-shell/testing"
import { recordedToolList, type ToolCallOptions } from "@miragon/pulse-widget-shell/widgets"
import { afterAll, describe, expect, it } from "vitest"
import { ownConnectorCaller, type Fixture } from "../fixtures/fixture.ts"
import { startOtherConnectors } from "./other-connectors.ts"
import { copyOfPage, removeCopies } from "./page-copy.ts"
import { recordingOf } from "./recordings.ts"
import { DESK_TOOLS, startSupportDesk } from "./support-desk.ts"

/**
 * `pnpm record` of the `connector` page against the example support desk (test/support-desk.ts),
 * in a copy of the page's sources set to that variant: the example's recording,
 * `fixtures/first-line.json`, is what it writes, a call naming the page's connector kept as the
 * page's own, with what the desk lists of its tool, while the stand-in of each other connector the
 * page reads (test/other-connectors.ts) gets none; the recording takes the desk's tool list as it
 * lists it now (`recordingFindings`); and the recorder's caller refuses a read of a connector it
 * was not given.
 */

const EXAMPLE = recordingOf("connector")
/** The example's settings, as its recording was made with them. */
const SETTINGS = { VARIANT: "connector", PAGE_KEY: "first-line", CONNECTOR_NAME: "Support desk" }

afterAll(removeCopies)

/** A copy of the page set to the example's settings. */
function exampleCopy(): string {
  const dir = copyOfPage()
  const file = path.join(dir, "src/page.config.ts")
  let text = readFileSync(file, "utf8")
  for (const [name, value] of Object.entries(SETTINGS)) {
    const declared = new RegExp(`(export const ${name}(?:: \\w+)? = )"[^"]*"`)
    expect(text, name).toMatch(declared)
    text = text.replace(declared, `$1"${value}"`)
  }
  writeFileSync(file, text)
  return dir
}

/** The example's recording, of the example desk alone, while the copy keeps it. */
const KEPT =
  EXAMPLE !== undefined &&
  EXAMPLE.page === SETTINGS.PAGE_KEY &&
  EXAMPLE.calls.every((call) => call.connector === undefined)

describe.runIf(KEPT)("the connector example's recording", () => {
  it("is what pnpm record writes against the example desk, which lists its tools read-only", async () => {
    expect(DESK_TOOLS.every((tool) => tool.annotations?.readOnlyHint === true)).toBe(true)
    const desk = await startSupportDesk()
    const others = await startOtherConnectors()
    const dir = exampleCopy()
    try {
      const run = promisify(execFile)(process.execPath, ["scripts/record.ts"], {
        cwd: dir,
        env: { ...process.env, ...others.env, MCP_URL: desk.url, MCP_TOKEN: "" },
      })
      const { stdout } = await run
      expect(stdout).toContain(`calls of ${SETTINGS.PAGE_KEY} (`)
      const written = JSON.parse(
        readFileSync(path.join(dir, "fixtures", `${SETTINGS.PAGE_KEY}.json`), "utf8"),
      ) as Fixture
      expect(written.calls).toEqual(EXAMPLE?.calls)
      expect(written.toolLists).toEqual(EXAMPLE?.toolLists)
      expect(written.toolLists).toEqual([recordedToolList(DESK_TOOLS, ["desk_tickets_per_day"])])
      expect(recordingFindings(written, { listed: [{ tools: DESK_TOOLS }] })).toEqual([])
      expect(written.calls.every((call) => call.connector === undefined)).toBe(true)
      expect(desk.calls.map((call) => call.name)).toEqual(["desk_tickets_per_day"])
      expect(others.calls()).toEqual([])
    } finally {
      await Promise.all([desk.close(), others.close()])
    }
  })
})

describe("the recorder's caller", () => {
  it("sends a call naming the page's own connector as the page's own, and refuses another", async () => {
    const sent: (ToolCallOptions | undefined)[] = []
    const caller = ownConnectorCaller(async (_tool, _args, options) => {
      sent.push(options)
      return { structuredContent: {} }
    }, "Support desk")
    await caller("desk_tickets_per_day", {}, { connector: "Support desk", refresh: true })
    await caller("desk_tickets_per_day", {})
    expect(sent).toEqual([{ refresh: true }, undefined])
    await expect(caller("crm_orders", {}, { connector: "Acme CRM" })).rejects.toThrow(
      "crm_orders reads Acme CRM, and the recorder reads Support desk alone",
    )
    expect(sent).toHaveLength(2)
  })
})
