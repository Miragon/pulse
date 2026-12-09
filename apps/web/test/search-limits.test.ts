import { engineModule } from "@miragon/pulse-engine-connector"
import { Finder } from "@miragon/pulse-screens/builder"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { describe, expect, it } from "vitest"
import { INCIDENTS_SEARCH_MOST, incidentsFilterOf } from "../src/router/incidents-address.js"
import { SEARCH_TEXT_MOST } from "../src/router/search-address.js"
import { CAUSES_FEED } from "../src/screens/incidents/incident-reads.js"
import { FIND_FEED, MOST_BY_BUSINESS_KEY } from "../src/screens/search/search-reads.js"

/**
 * The page's limits of its search are the server's: the longest text the search's feed takes
 * (`engine_screen_find_data`'s `text`, as the engine module registers it, in the JSON Schema the
 * page's server reads), which the field and the search's address hold before anything is asked,
 * and how many instances with a business key an engine lists at most (the screens' `Finder`),
 * which the page names under the rows of an engine that holds more. The incident screen's are the
 * cause list feed's (`engine_screen_causes_data`): the longest search it takes (`q`), and the times
 * it takes (`incidentTimestampBefore`). In the forms the page writes (a date, or a date and time
 * with seconds and `Z` or a `±HH:MM` offset) the screen's address keeps exactly the times the feed
 * takes, which the samples hold both ways; a form the page never writes (no seconds, a `+0200`
 * offset, a blank) it drops although the feed takes it, which costs nothing, since the page reads
 * the times it wrote.
 */

/** A feed's input schema, as the engine module registers it. */
interface FeedSchema {
  toJSONSchema(): { properties: Record<string, { maxLength?: unknown; minLength?: unknown }> }
  safeParse(args: unknown): { readonly success: boolean }
}

/** `tool`'s input schema, as the engine module registers it for one engine. */
function schemaOf(tool: string): FeedSchema {
  const recording = recordingModuleServer()
  engineModule
    .createPlugin({ engines: [{ id: "prod", baseUrl: "http://prod.example/engine-rest" }] })
    .register(recording.server)
  return recording.tool(tool).config.inputSchema as FeedSchema
}

/** The search feed's `text` in its input's JSON Schema. */
function textOfFeed(): { readonly maxLength?: unknown; readonly minLength?: unknown } {
  return schemaOf(FIND_FEED).toJSONSchema().properties.text ?? {}
}

describe("the search's limits", () => {
  it("takes a text as long as the search's feed takes, and no longer", () => {
    expect(textOfFeed()).toMatchObject({ minLength: 1, maxLength: SEARCH_TEXT_MOST })
  })

  it("names as many instances with a business key as an engine lists", () => {
    expect(MOST_BY_BUSINESS_KEY).toBe(Finder.MOST)
  })
})

describe("the incident screen's limits", () => {
  it("takes a search as long as the cause list's feed takes, and no longer", () => {
    expect(schemaOf(CAUSES_FEED).toJSONSchema().properties.q).toMatchObject({
      minLength: 1,
      maxLength: INCIDENTS_SEARCH_MOST,
    })
  })

  /** Whether the feed takes `before` and whether the screen's address keeps it. */
  function timeTaken(before: string): { readonly feed: boolean; readonly page: boolean } {
    const asked = { engine: "prod", incidentTimestampBefore: before }
    return {
      feed: schemaOf(CAUSES_FEED).safeParse(asked).success,
      page: incidentsFilterOf(`?before=${encodeURIComponent(before)}`).before !== undefined,
    }
  }

  it.each([
    ["2026-12-08", true],
    ["2028-02-29", true],
    ["2026-12-08T10:00:00Z", true],
    ["2026-12-08T10:00:00.000Z", true],
    ["2026-12-08T10:00:00.123456+02:00", true],
    ["2026-12-08T23:59:59.123456789-23:59", true],
    ["2026-02-30", false],
    ["2026-04-31", false],
    ["2026-02-29", false],
    ["2026-12-08T24:00:00Z", false],
    ["2026-12-08T10:60:00Z", false],
    ["2026-12-08T10:00:60Z", false],
    ["2026-12-08T10:00:00+24:00", false],
    ["2026-12-08T10:00:00.1234567890Z", false],
    ["2026-12-08T10:00:00", false],
    ["2026-13-45", false],
    ["yesterday", false],
  ])("keeps a time %s in its address exactly where the feed takes it: %s", (before, taken) => {
    expect(timeTaken(before)).toEqual({ feed: taken, page: taken })
  })

  it.each(["2026-12-08T10:00Z", "2026-12-08T10:00:00+0200", "2026-12-08 10:00:00Z", " 2026-12-08"])(
    "drops a time %o in a form the page never writes, which the feed takes",
    (before) => {
      expect(timeTaken(before)).toEqual({ feed: true, page: false })
    },
  )
})
