// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { TestViewHost } from "@miragon/pulse-widget-shell/widgets"
import type { VariableValue } from "../view-models.js"
import { VariablesTable } from "./instance-sections.js"

/**
 * #919: the cockpit lays out a Json or Object value as its text, never through a double, so a
 * number past 2^53 inside it shows with every digit, in the instance view's variables and the
 * incident view's instance tab, which both render this table.
 */

afterEach(cleanup)

const VARIABLES: Record<string, VariableValue> = {
  order: { type: "Json", value: '{"orderId":9007199254740993,"lines":[{"qty":2}]}' },
  invoice: { type: "Object", value: '{"amount":9223372036854775807}' },
}

describe("the cockpit's variables table", () => {
  it("shows a Json or Object value's number past 2^53 with every digit, laid out", async () => {
    render(
      <TestViewHost>
        <VariablesTable variables={VARIABLES} instanceId="pi-1" engine="fake" readOnly />
      </TestViewHost>,
    )

    const order = await screen.findByText(/"orderId": 9007199254740993,/)
    expect(order.textContent).toBe(
      '{\n  "orderId": 9007199254740993,\n  "lines": [\n    {\n      "qty": 2\n    }\n  ]\n}',
    )
    expect(screen.getByText(/"amount"/).textContent).toBe('{\n  "amount": 9223372036854775807\n}')
  })
})
