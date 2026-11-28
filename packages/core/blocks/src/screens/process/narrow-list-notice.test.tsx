// @vitest-environment happy-dom
import { cleanup, render, within } from "@testing-library/react"
import { LocaleProvider, formatCount, setFormatLocale } from "@miragon/pulse-ui"
import type {
  InstanceListFilterData,
  InstanceScopeCode,
  ScopeCountsData,
} from "@miragon/pulse-screens"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { InstanceFilterBar } from "./instance-filter-bar.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

/** A version with more instances with an incident than Camunda 7's listing reads (5,000). */
function countsOf(atLeast?: readonly InstanceScopeCode[]): ScopeCountsData {
  return {
    running: 20_000,
    withIncident: 12_000,
    ended: 1200,
    all: 21_200,
    ...(atLeast === undefined ? {} : { atLeast }),
  }
}

interface Bar {
  readonly filter: InstanceListFilterData
  readonly counts?: ScopeCountsData
  readonly part?: boolean
  readonly locale?: string
}

function barOf({ filter, counts = countsOf(), part, locale = "en" }: Bar) {
  return render(
    <LocaleProvider locale={locale}>
      <InstanceFilterBar
        filter={filter}
        counts={counts}
        {...(part === undefined ? {} : { part })}
        busy={false}
        elementName={(elementId) => elementId}
        onFilter={() => undefined}
      />
    </LocaleProvider>,
  )
}

const WITH_INCIDENT: InstanceListFilterData = { scope: "withIncident" }

function stripOf(container: HTMLElement): Element | null {
  return container.querySelector("[data-slot=status-strip]")
}

describe("the strip that asks to narrow a list the engine listed a part of", () => {
  it("shows under the bar where the list is a part, beside the scope's exact count", () => {
    const { container } = barOf({ filter: WITH_INCIDENT, part: true })

    const strip = stripOf(container)
    expect(strip?.textContent).toContain("The list may not show every instance that matches")
    expect(strip?.textContent).toContain("Narrow it by business key to see them all.")
    expect(strip?.getAttribute("data-tone")).toBe("info")
    const scope = within(container).getByRole("radio", { name: /With incident/ })
    expect(scope.querySelector("[title]")?.getAttribute("title")).toBe(formatCount(12_000))
  })

  it("speaks German with a German locale", () => {
    const { container } = barOf({ filter: WITH_INCIDENT, part: true, locale: "de" })

    const strip = stripOf(container)?.textContent
    expect(strip).toContain("Die Liste zeigt vielleicht nicht jede passende Instanz")
    expect(strip).toContain("Grenz sie nach Geschäftsschlüssel ein, dann siehst du alle.")
  })

  it("never asks for the business key the filter holds already", () => {
    const { container } = barOf({
      filter: { ...WITH_INCIDENT, businessKey: "ORD-1" },
      part: true,
    })

    const strip = stripOf(container)?.textContent
    expect(strip).toContain("The list may not show every instance that matches")
    expect(strip).not.toContain("business key")
  })

  it("stays away from a whole list, whatever its counts, as Camunda 8's ≥ 10,000", () => {
    const cases: readonly Bar[] = [
      { filter: WITH_INCIDENT },
      { filter: WITH_INCIDENT, part: false },
      { filter: WITH_INCIDENT, counts: countsOf(["withIncident"]), part: false },
      { filter: { scope: "all" }, counts: countsOf(["running", "all"]) },
    ]
    for (const bar of cases) {
      const { container } = barOf(bar)
      expect(stripOf(container)).toBeNull()
      cleanup()
    }
  })
})
