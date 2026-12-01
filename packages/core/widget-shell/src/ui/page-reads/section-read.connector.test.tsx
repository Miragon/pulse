// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { SectionState, SectionStateGroup, UI_MESSAGES } from "@miragon/pulse-ui"
import { z } from "zod"
import type { ToolCaller } from "../browser-view-host.js"
import { NEUTRAL_PAGE_HINTS } from "../page-hints.js"
import { mountReads, phaseOf, textOf, toolError, unmountReads } from "./page-reads.test-support.js"
import type { PageReader } from "./page-reader.js"
import { useSectionRead } from "./section-read.js"

/**
 * A page's sections name the connection a failure came from, the page's own (`mountApp`'s
 * `connector`, a Claude artifact's) where a read names none: an answer the read's check refuses
 * and content that throws on an answer, each without Try again, and a tool's error. A section
 * whose answers came from two connections names neither.
 */

beforeEach(() => {
  // React reports every error a boundary catches on the console: expected here.
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

afterEach(() => {
  unmountReads()
  vi.restoreAllMocks()
})

/** The answers by connection (`own` for the caller's own) and tool, a tool's error as it is. */
function callerOf(answers: Record<string, Record<string, unknown>>): ToolCaller {
  return async (tool, _args, options) => {
    const answer = answers[options?.connector ?? "own"]?.[tool]
    return typeof answer === "object" && answer !== null && "isError" in answer
      ? (answer as never)
      : { structuredContent: answer }
  }
}

const ACCOUNTS = z.object({ total: z.number() })

/** A section of `read`, its content `show` of the answer. */
function section(
  id: string,
  read: (reader: PageReader) => Promise<unknown>,
  show: (data: unknown) => string = (data) => JSON.stringify(data),
) {
  return function Section() {
    const state = useSectionRead([id], read)
    return (
      <div data-testid={id}>
        <SectionState state={state.state} onRetry={state.retry}>
          {(data) => <output>{show(data)}</output>}
        </SectionState>
      </div>
    )
  }
}

const throwing = () => {
  throw new TypeError("Cannot read properties of undefined (reading 'rows')")
}

const Checked = section("checked", (reader) =>
  reader.call("crm_accounts", {}, { schema: ACCOUNTS }),
)
const Thrown = section("thrown", (reader) => reader.call("crm_accounts"), throwing)
const Second = section(
  "second",
  (reader) => reader.call("orders", {}, { connector: "Shop" }),
  throwing,
)
const Both = section(
  "both",
  async (reader) => [
    await reader.call("crm_accounts"),
    await reader.call("orders", {}, { connector: "Shop" }),
  ],
  throwing,
)
const Failing = section("failing", (reader) => reader.call("crm_report"))

function Page() {
  return (
    <SectionStateGroup>
      <Checked />
      <Thrown />
      <Second />
      <Both />
      <Failing />
    </SectionStateGroup>
  )
}

const ANSWERS = {
  own: {
    crm_accounts: { total: "2" },
    crm_report: toolError("[500 Internal] The report could not be built"),
  },
  Shop: { orders: { rows: [] } },
}

describe("useSectionRead: a failure names its connection", () => {
  it.each([
    ["en", "sent an unexpected answer", "reported an error (HTTP 500)"],
    ["de", "hat eine unerwartete Antwort geschickt", "meldet einen Fehler (HTTP 500)"],
  ] as const)(
    "%s: the page's own, the one a read names, neither of two",
    async (l, odd, failed) => {
      const callTool = callerOf(ANSWERS)
      const container = await mountReads(Page, { callTool, connector: "Acme CRM", locale: l })
      for (const id of ["checked", "thrown", "second", "both", "failing"]) {
        expect(phaseOf(container, id), id).toBe("error")
      }
      expect(textOf(container, "checked")).toContain(`Acme CRM ${odd}`)
      expect(textOf(container, "checked")).toContain(NEUTRAL_PAGE_HINTS[l].unexpectedAnswer)
      expect(textOf(container, "thrown")).toContain(`Acme CRM ${odd}`)
      expect(textOf(container, "second")).toContain(`Shop ${odd}`)
      expect(textOf(container, "both")).not.toMatch(/Acme CRM|Shop/)
      expect(textOf(container, "failing")).toContain(`Acme CRM ${failed}`)
      // No Try again where a retry reads the same answer; a server's error offers one.
      const retry = UI_MESSAGES[l].common.retry
      for (const id of ["checked", "thrown", "second", "both"]) {
        const buttons = container.querySelectorAll(`[data-testid="${id}"] button`)
        expect(
          [...buttons].map((button) => button.textContent),
          id,
        ).not.toContain(retry)
      }
      const failing = container.querySelectorAll('[data-testid="failing"] button')
      expect([...failing].map((button) => button.textContent)).toContain(retry)
    },
  )

  it("says the data source on a page that names no connection", async () => {
    const container = await mountReads(Page, { callTool: callerOf(ANSWERS), locale: "en" })
    expect(textOf(container, "checked")).toContain("The data source sent an unexpected answer")
    expect(textOf(container, "thrown")).toContain("The data source sent an unexpected answer")
    expect(textOf(container, "second")).toContain("Shop sent an unexpected answer")
  })
})
