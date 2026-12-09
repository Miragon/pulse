// @vitest-environment happy-dom
import axe from "axe-core"
import { cleanup, render } from "@testing-library/react"
import { LocaleProvider, setFormatLocale } from "@miragon/pulse-ui"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { CauseIncidents } from "./cause-incidents.js"
import {
  atElementOf,
  C8_PROD,
  head,
  inboxSlots,
  list,
  merged,
  PROD_1,
  PROD_2,
  UNKNOWN_CLUSTER,
} from "./causes.test-support.js"
import { IncidentsByCause } from "./incidents-by-cause.js"

afterEach(cleanup)

beforeEach(() => {
  setFormatLocale({ language: "en", locale: "en-u-hc-h23", timeZone: "UTC" })
})

/**
 * WCAG 2.2 AA in happy-dom: no layout, so no contrast and no target size, as the kit runs it; the
 * rules that passed, so a run that checked nothing cannot pass.
 */
async function audit(container: HTMLElement) {
  const result = await axe.run(container, {
    runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
    rules: { "color-contrast": { enabled: false }, "target-size": { enabled: false } },
  })
  return {
    violations: result.violations.map(({ id, nodes }) => ({ id, nodes: nodes.length })),
    passes: result.passes.map(({ id }) => id),
  }
}

describe("the open incidents by cause break no axe rule", () => {
  it("across engines with stopped reads, feet, an engine still reading and one whose counts are unknown", async () => {
    const { container } = render(
      <LocaleProvider locale="en">
        <IncidentsByCause
          causes={merged([PROD_1, PROD_2, C8_PROD, UNKNOWN_CLUSTER], ["prod-4"])}
          filter={{}}
          reading={["prod-3"]}
          onOlder={vi.fn()}
          slots={inboxSlots(true).slots}
        />
      </LocaleProvider>,
    )
    const { violations, passes } = await audit(container)

    expect(violations).toEqual([])
    expect(passes).toEqual(expect.arrayContaining(["td-headers-attr", "aria-allowed-attr"]))
  })

  it("empty, a search that finds no cause under the heads it keeps, with the way out of the filters", async () => {
    const search = { search: "nope" }
    const kept = list("prod-1", [head("order", { incidents: 12, read: 12 })], [], {
      filter: search,
    })
    const { container } = render(
      <LocaleProvider locale="en">
        <IncidentsByCause
          causes={merged([kept])}
          filter={search}
          onOlder={vi.fn()}
          onClear={vi.fn()}
          slots={inboxSlots().slots}
        />
      </LocaleProvider>,
    )

    expect((await audit(container)).violations).toEqual([])
  })

  it("a cause's head and its incidents, an engine's count unknown, with Load more", async () => {
    const { container } = render(
      <LocaleProvider locale="en">
        <CauseIncidents
          causes={merged([PROD_1, PROD_2])}
          atElement={atElementOf({ "prod-1": null, "prod-2": { count: 12 } })}
          rows={[
            {
              engine: "prod-2",
              incident: {
                id: "i-1",
                instanceId: "inst-1",
                definition: { id: "order:3", bpmnProcessId: "order" },
                elementId: "charge",
                type: "failedJob",
                message: "charge failed",
                createdAt: "2026-12-08T10:41:58.000Z",
              },
            },
          ]}
          more={{ busy: false, onMore: vi.fn() }}
          slots={inboxSlots(true).slots}
        />
      </LocaleProvider>,
    )

    expect((await audit(container)).violations).toEqual([])
  })
})
