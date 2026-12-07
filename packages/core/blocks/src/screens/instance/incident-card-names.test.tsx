// @vitest-environment happy-dom
import { cleanup, render, within } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { IncidentCard, useIncidentCardNames, type IncidentCardFields } from "./incident-card.js"
import { editorInstanceSlots } from "./instance-slots.test-support.js"

// #838 (from #696): two failed jobs of one multi-instance activity in one instance are two root
// incidents at one element, and their cards (the web app's instance screen, the editors' Incidents
// tab) were named alike, "Failed job at Charge card", and so the actions in them. The cards of one
// list add their incident's short id where two would read alike now; every other keeps its name.

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

const card = (id: string, elementId: string): IncidentCardFields => ({
  rootIncident: { id },
  liesIn: null,
  elementId,
  type: "failedJob",
  message: "Card declined",
  createdAt: "2026-06-11T08:00:12.000Z",
  job: { id: `job-${id}` },
  rootCauseLine: null,
  causeSource: null,
})

/** Two failed jobs of one multi-instance activity in one instance, beside one at another element. */
const CARDS = [
  card("5f0ce78e-0d6a-11ef-9c1a-0242ac120002", "chargeCard"),
  card("6a7b2c1d-0d6a-11ef-9c1a-0242ac120002", "chargeCard"),
  card("7c8d9e0f-0d6a-11ef-9c1a-0242ac120002", "shipOrder"),
]

const ELEMENTS: Readonly<Record<string, string>> = {
  chargeCard: "Charge card",
  shipOrder: "Ship order",
}
const nameOf = (elementId: string) => ELEMENTS[elementId] ?? elementId

/** The cards of one list as a surface lays them out, each named by the list. */
function Cards({ cards }: { readonly cards: readonly IncidentCardFields[] }) {
  const cardName = useIncidentCardNames(cards, nameOf)
  const { slots } = editorInstanceSlots()
  return cards.map((each) => (
    <IncidentCard
      key={each.rootIncident.id}
      engine="prod"
      card={each}
      elementName={nameOf(each.elementId)}
      name={cardName(each)}
      slots={slots}
    />
  ))
}

function namesOf(cards: readonly IncidentCardFields[], locale = "en"): (string | null)[] {
  const { container } = render(
    <LocaleProvider locale={locale}>
      <Cards cards={cards} />
    </LocaleProvider>,
  )
  return within(container)
    .getAllByRole("article")
    .map((article) => article.getAttribute("aria-label"))
}

describe("the incident cards of one list read apart (#838)", () => {
  it("names the two cards at one element by their incident's short id; the third keeps its name", () => {
    expect(namesOf(CARDS)).toEqual([
      "Failed job at Charge card, incident 5f0ce78e…",
      "Failed job at Charge card, incident 6a7b2c1d…",
      "Failed job at Ship order",
    ])
  })

  it("in German too", () => {
    expect(namesOf(CARDS, "de")).toEqual([
      "Fehlgeschlagener Job an Charge card, Incident 5f0ce78e…",
      "Fehlgeschlagener Job an Charge card, Incident 6a7b2c1d…",
      "Fehlgeschlagener Job an Ship order",
    ])
  })

  it("leaves cards of different types at one element as they were", () => {
    const task = { ...CARDS[1]!, type: "failedExternalTask" }
    expect(namesOf([CARDS[0]!, task])).toEqual([
      "Failed job at Charge card",
      "Failed external task at Charge card",
    ])
  })
})
