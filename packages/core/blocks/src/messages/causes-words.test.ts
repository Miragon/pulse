import { catalogTextFindings, COUNT_TERMS } from "@miragon/pulse-ui/testing"
import { describe, expect, it } from "vitest"
import { causesDe } from "./causes-de.js"
import { causesEn, type CausesWordKey } from "./causes-en.js"
import { causesTranslate } from "./causes-words.js"

const words = (locale: string, key: CausesWordKey, params: Record<string, unknown> = {}) =>
  causesTranslate(locale, key, params)

describe("the words of the open incidents by cause", () => {
  it("follow the voice rules in both languages and have a German entry for every English key", () => {
    expect(catalogTextFindings(causesEn, { language: "en" })).toEqual([])
    expect(catalogTextFindings(causesDe, { language: "de" })).toEqual([])
    expect(Object.keys(causesDe).sort()).toEqual(Object.keys(causesEn).sort())
  })

  it("name the incidents and the version scope with the count terms every Pulse UI uses", () => {
    expect([causesEn["column.incidents"], causesDe["column.incidents"]]).toEqual([
      COUNT_TERMS.incidents.en,
      COUNT_TERMS.incidents.de,
    ])
    const sums = { incidents: "13,384", processes: "34", read: "4", engines: "5", lastHour: "61" }
    expect(words("en", "list.summary", sums)).toBe(
      `13,384 open incidents in 34 processes on 4 of 5 engines, ${COUNT_TERMS.allVersions.en}; 61 in the last hour.`,
    )
    expect(words("de", "list.summary", sums)).toBe(
      `13,384 offene Incidents in 34 Prozessen auf 4 von 5 Engines, ${COUNT_TERMS.allVersions.de}; 61 in der letzten Stunde.`,
    )
    expect(words("en", "incidents.atElement")).toMatch(
      new RegExp(`, ${COUNT_TERMS.allVersions.en}$`),
    )
    expect(words("de", "incidents.atElement")).toMatch(
      new RegExp(`, ${COUNT_TERMS.allVersions.de}$`),
    )
  })

  it("put the noun in the number its count has, and leave out the engines where one is in view", () => {
    const one = { incidents: "1", processes: "1", read: "1", lastHour: "0" }
    expect(words("en", "list.summary", one)).toBe(
      "1 open incident in 1 process, all versions; 0 in the last hour.",
    )
    expect(words("de", "list.summary", one)).toBe(
      "1 offener Incident in 1 Prozess, alle Versionen; 0 in der letzten Stunde.",
    )
    expect(words("de", "list.summary", { ...one, engines: "1" })).toBe(
      "1 offener Incident in 1 Prozess auf 1 Engine, alle Versionen; 0 in der letzten Stunde.",
    )
    expect([
      words("en", "foot.more", { count: "1" }),
      words("de", "foot.more", { count: "3" }),
    ]).toEqual(["1 more cause.", "3 weitere Ursachen."])
    expect([
      words("en", "list.none", { engines: "1" }),
      words("de", "list.noneRead", { engines: "1" }),
    ]).toEqual([
      "No open incidents on the 1 engine.",
      "Keine offenen Incidents auf der 1 gelesenen Engine.",
    ])
    expect([
      words("de", "head.incidents", { count: "1" }),
      words("en", "incidents.onEngines", { read: "1", engines: "1" }),
      words("de", "incidents.onEngines", { read: "2", engines: "5" }),
    ]).toEqual(["offener Incident", "Counted on 1 of 1 engine.", "Gezählt auf 2 von 5 Engines."])
  })

  it("say what the design's words say, letter for letter", () => {
    const pair = (locale: string, sentence: CausesWordKey, link: CausesWordKey, count: string) =>
      `${words(locale, sentence, { count })} ${words(locale, link)}`
    expect([
      pair("en", "foot.newestOfProcess", "foot.showProcess", "728"),
      pair("en", "foot.newest", "foot.showOlder", "1,000"),
      pair("en", "foot.more", "foot.showProcess", "12"),
      words("en", "list.none", { engines: "5" }),
      words("en", "list.noMatch"),
    ]).toEqual([
      "Only the newest 728 of this process are grouped here. Show this process alone",
      "Only the newest 1,000 are grouped here. Show older incidents",
      "12 more causes. Show this process alone",
      "No open incidents on the 5 engines.",
      "No open incidents match these filters.",
    ])
    expect([
      pair("de", "foot.newestOfProcess", "foot.showProcess", "728"),
      pair("de", "foot.newest", "foot.showOlder", "1.000"),
      pair("de", "foot.more", "foot.showProcess", "12"),
      words("de", "list.none", { engines: "5" }),
      words("de", "list.noMatch"),
    ]).toEqual([
      "Nur die neuesten 728 dieses Prozesses sind hier gruppiert. Zeig nur diesen Prozess",
      "Nur die neuesten 1.000 sind hier gruppiert. Zeig ältere Incidents",
      "12 weitere Ursachen. Zeig nur diesen Prozess",
      "Keine offenen Incidents auf den 5 Engines.",
      "Keine offenen Incidents passen zu diesen Filtern.",
    ])
  })

  it("word an engine's incident type as an instance's card does, any other in the engine's own words", () => {
    expect(
      ["failedJob", "JOB_NO_RETRIES", "customType"].map((type) =>
        words("de", "cause.type", { type }),
      ),
    ).toEqual(["Fehlgeschlagener Job", "Job ohne Versuche", "Custom type"])
    expect(words("en", "cause.type", { type: "UNHANDLED_ERROR_EVENT" })).toBe(
      "Unhandled error event",
    )
  })
})
