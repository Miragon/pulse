import { describe, expect, test } from "vitest"
import {
  MessageGuards,
  type IncidentRow,
  type InstanceView,
  type LiveUpdates,
  type VariableRow,
  type WaitRow,
} from "../../src/core/protocol/index.js"
import { VariableValues } from "../../src/core/views/variable-values.js"
import { WriteOutcomes } from "../../src/core/views/write-outcomes.js"
import { WriteRequests } from "../../src/core/views/write-requests.js"

const INCIDENT: IncidentRow = {
  id: "incident-1",
  shortId: "incident-1",
  elementId: "Activity_ChargePayment",
  typeLabel: "Failed job",
  engineType: "failedJob",
  message: "Card expired",
  createdAt: "2026-10-21T08:00:00Z",
  detailsLabel: "Stacktrace",
  retryable: true,
}

function viewWith(overrides: Partial<InstanceView>): InstanceView {
  return {
    kind: "instance",
    engine: { name: "shop-dev", environment: "local", host: "localhost:18090" },
    asOf: "2026-10-21T08:00:00Z",
    instance: {
      id: "instance-1",
      shortId: "instance-1",
      state: "Running",
      processName: "Order fulfillment",
      bpmnProcessId: "order-fulfillment",
      version: 3,
      definitionId: "order-fulfillment:3",
    },
    diagramXml: "",
    markers: [],
    calls: [],
    incidents: [],
    waitStates: [],
    path: [],
    variables: [],
    truncated: false,
    cut: [],
    ...overrides,
  }
}

const FAILED_JOB_AT_ITS_ELEMENT: WaitRow = {
  elementId: "Activity_ChargePayment",
  elementName: "Charge payment",
  kindLabel: "Async continuation",
  since: "2026-10-21T07:59:00Z",
}

const RETRIED = WriteOutcomes.retried(
  INCIDENT,
  viewWith({ waitStates: [FAILED_JOB_AT_ITS_ELEMENT] }),
)

describe("the outcome of a retry", () => {
  test("reports a new incident at the same element as failed again, its actions stay on the card", () => {
    const again = { ...INCIDENT, id: "incident-2", rootCause: "CardExpiredException: 03/2025" }
    expect(WriteOutcomes.afterRetry(RETRIED, viewWith({ incidents: [again] }))).toEqual({
      tone: "danger",
      title: "Failed again at Activity_ChargePayment.",
      detail: "CardExpiredException: 03/2025",
      actions: [],
    })
  })

  test("reports a failure without details without an action", () => {
    const again: IncidentRow = {
      id: "incident-3",
      shortId: "incident-3",
      elementId: INCIDENT.elementId,
      typeLabel: INCIDENT.typeLabel,
      engineType: INCIDENT.engineType,
      message: INCIDENT.message,
      createdAt: INCIDENT.createdAt,
    }
    expect(WriteOutcomes.afterRetry(RETRIED, viewWith({ incidents: [again] })).actions).toEqual([])
  })

  test("reports an instance that moved on", () => {
    expect(WriteOutcomes.afterRetry(RETRIED, viewWith({}))).toEqual({
      tone: "info",
      title: "Moved on from Activity_ChargePayment.",
      actions: [],
    })
  })

  test("names the element it moved on from by the instance's path or its diagram, never its id", () => {
    const passed = viewWith({
      path: [
        {
          elementId: "Activity_ChargePayment",
          elementName: "Charge payment",
          startedAt: "2026-10-21T08:00:00Z",
          endedAt: "2026-10-21T08:01:00Z",
          state: "completed",
        },
      ],
    })
    const drawn = viewWith({
      diagramXml: '<bpmn:serviceTask id="Activity_ChargePayment" name="Charge&#10;payment" />',
    })

    expect(WriteOutcomes.afterRetry(RETRIED, passed).title).toBe("Moved on from Charge payment.")
    expect(WriteOutcomes.afterRetry(RETRIED, drawn).title).toBe("Moved on from Charge payment.")
  })

  test("names the element with its name when the instance still waits there as before", () => {
    const view = viewWith({ waitStates: [FAILED_JOB_AT_ITS_ELEMENT] })
    expect(WriteOutcomes.afterRetry(RETRIED, view).title).toBe(
      "Waiting at Charge payment for the next attempt.",
    )
    expect(WriteOutcomes.afterRetry(RETRIED, view, true).detail).toContain(
      "keeps checking for a minute",
    )
    expect(WriteOutcomes.afterRetry(RETRIED, view).detail).toContain("Refresh later")
    expect(WriteOutcomes.isSettled(RETRIED, view)).toBe(false)
  })

  test("counts a new wait at the element as moving on: the user task after its async continuation", () => {
    const task = {
      ...FAILED_JOB_AT_ITS_ELEMENT,
      kindLabel: "User task",
      since: "2026-10-21T08:02:00Z",
    }
    const view = viewWith({ waitStates: [task] })

    expect(WriteOutcomes.isSettled(RETRIED, view)).toBe(true)
    expect(WriteOutcomes.afterRetry(RETRIED, view).title).toBe("Moved on from Charge payment.")
  })

  test("counts the items a multi-instance body runs after its retry as moving on", () => {
    const body = { ...INCIDENT, elementId: "Activity_ApproveEach" }
    const job = {
      ...FAILED_JOB_AT_ITS_ELEMENT,
      elementId: "Activity_ApproveEach",
      elementName: "Approve each",
    }
    const retried = WriteOutcomes.retried(body, viewWith({ waitStates: [job] }))
    const item = { ...job, kindLabel: "User task", since: "2026-10-21T08:02:00Z" }
    const view = viewWith({ waitStates: [item, item, item] })

    expect(WriteOutcomes.isSettled(retried, viewWith({ waitStates: [job] }))).toBe(false)
    expect(WriteOutcomes.isSettled(retried, view)).toBe(true)
    expect(WriteOutcomes.afterRetry(retried, view).title).toBe("Moved on from Approve each.")
  })
})

const FRESH = { ageMs: 1200 }

describe("the confirmation of a write", () => {
  test("says how old the data is and whether live updates keep it current", () => {
    const facts = (ageMs: number, live?: LiveUpdates) =>
      WriteRequests.retry(viewWith({}), INCIDENT, { ageMs, live }).facts.at(-1)
    expect(facts(1200)).toBe("Data read just now")
    expect(facts(125_000, { status: "live", everySeconds: 30 })).toBe("Data read 2m 5s ago")
    expect(facts(125_000, { status: "paused", reason: "user" })).toBe(
      "Data read 2m 5s ago · live updates are paused",
    )
    expect(facts(9000, { status: "reconnecting", retryAt: "2026-10-21T09:00:20.000Z" })).toBe(
      "Data read 9s ago · the last live update failed",
    )
    expect(facts(9000, { status: "stopped", reason: "refused" })).toBe(
      "Data read 9s ago · live updates stopped",
    )
    expect(facts(9000, { status: "off", environment: "production", everySeconds: 30 })).toBe(
      "Data read 9s ago · live updates are off",
    )
  })

  test("names the called instance a retry runs in", () => {
    const inCalled = {
      ...INCIDENT,
      inCalledInstance: { instanceId: "child-1", shortId: "child-1", bpmnProcessId: "shipment" },
    }
    const request = WriteRequests.retry(
      viewWith({ instance: { ...viewWith({}).instance, businessKey: "ORD-1" } }),
      inCalled,
      FRESH,
    )
    expect(request.facts).toEqual([
      "Instance ORD-1 (instance-1) · Order fulfillment v3",
      "In called instance shipment child-1",
      "Failed job: Card expired",
      "Retries 0 → 1",
      "Data read just now",
    ])
  })

  test("warns that a local variable of the failing element hides the change", () => {
    const row: VariableRow = {
      name: "amount",
      valueJson: "x".repeat(80),
      truncated: false,
      editor: "text",
      shadowedAt: ["Activity_ChargePayment"],
    }
    const request = WriteRequests.variableChange(viewWith({}), row, '"short"', FRESH)
    expect(request.facts).toEqual([
      "Instance instance-1 · Order fulfillment v3",
      `Value: ${"x".repeat(59)}… → "short"`,
      "Activity_ChargePayment keeps its own amount; this change does not reach it.",
      "Data read just now",
    ])
  })

  test("names the type a null variable will get", () => {
    const row: VariableRow = {
      name: "iban",
      type: "Null",
      valueJson: "null",
      truncated: false,
      editor: "any",
    }
    expect(WriteRequests.variableChange(viewWith({}), row, '"4117"', FRESH).facts[1]).toBe(
      'Null → text: null → "4117"',
    )
    expect(WriteRequests.variableChange(viewWith({}), row, "4117", FRESH).facts[1]).toBe(
      "Null → whole number: null → 4117",
    )
  })

  test("offers no retry after a change when there is not exactly one retryable incident", () => {
    expect(WriteOutcomes.afterChange("amount", viewWith({})).actions).toEqual([])
    const two = [INCIDENT, { ...INCIDENT, id: "incident-2" }]
    expect(WriteOutcomes.afterChange("amount", viewWith({ incidents: two })).actions).toEqual([])
  })
})

describe("an outcome next to the incident headline", () => {
  const headline = {
    tone: "danger" as const,
    title: "1 incident",
    detail: "CardExpiredException",
    actions: [],
  }

  test("stays a strip of its own, also when the same incident failed again", () => {
    const failed = { tone: "danger" as const, title: "Failed again at X.", actions: [] }
    const view = WriteOutcomes.shownIn(viewWith({ headline, incidents: [INCIDENT] }), failed)
    expect(view.outcome).toBe(failed)
    expect(view.headline).toBe(headline)

    const changed = { tone: "info" as const, title: "Changed amount.", actions: [] }
    expect(
      WriteOutcomes.shownIn(viewWith({ headline, incidents: [INCIDENT] }), changed).outcome,
    ).toBe(changed)
    expect(WriteOutcomes.shownIn(viewWith({}), undefined).outcome).toBeUndefined()
  })
})

describe("the value check", () => {
  test.each([
    ["text", '"hello"', true],
    ["text", "hello", false],
    ["integer", "-12", true],
    ["integer", "1.5", false],
    ["decimal", "1.5e3", true],
    ["decimal", "abc", false],
    ["boolean", "false", true],
    ["boolean", "yes", false],
    ["date", '"2026-10-22T10:00:00Z"', true],
    ["date", '"2026-10-22T10:00:00+02:00"', true],
    ["date", '"2026-10-22T10:00:00"', false],
    ["date", '"2026-13-45T10:00:00Z"', false],
    ["json", '{"a":[1,2]}', true],
    ["json", "{broken", false],
    ["integer", "null", true],
    ["any", '"text"', true],
    ["any", "text", false],
    ["integer", "9223372036854775807", true],
    ["integer", "-9223372036854775808", true],
    ["integer", "9223372036854775808", false],
    ["integer", " -9223372036854775809 ", false],
    ["any", "9223372036854775807", true],
    ["any", "9223372036854775808", false],
    ["any", '"9223372036854775808"', true],
    ["any", "9223372036854775808.5", true],
    ["decimal", "9223372036854775808", true],
    ["json", "9223372036854775808", true],
    ["decimal", "1.7976931348623157e308", true],
    ["decimal", " -1.7976931348623157e308 ", true],
    ["decimal", "5e-324", true],
    ["decimal", "1.8e308", false],
    ["decimal", "-1e400", false],
    ["decimal", `${"9".repeat(400)}.5`, false],
    ["decimal", `1${"0".repeat(400)}`, false],
    ["any", "1.7976931348623157e308", true],
    ["any", "1e400", false],
    ["any", ` -${"9".repeat(400)}.5 `, false],
    ["any", '"1e400"', true],
    ["any", "[1e400]", true],
    ["json", "1e400", true],
    ["integer", "1e400", false],
    ["text", "1e400", false],
  ] as const)("%s accepts %s: %s", (editor, valueJson, valid) => {
    const problem = VariableValues.whyInvalid({ name: "value", editor }, valueJson)
    expect(problem === undefined).toBe(valid)
  })

  test("names the variable, what it takes and its type", () => {
    expect(
      VariableValues.whyInvalid({ name: "when", editor: "date", type: "Date" }, '"soon"'),
    ).toBe("when takes a date and time with a zone, such as 2026-10-22T10:00:00Z (Date).")
  })

  test("names the variable, its type and the range Pulse writes, and for a null variable how to keep the digits", () => {
    expect(
      VariableValues.whyInvalid(
        { name: "ledger", editor: "integer", type: "Long" },
        "-9223372036854775809",
      ),
    ).toBe(
      "ledger takes a whole number (Long), and Pulse writes none outside -9223372036854775808 to 9223372036854775807.",
    )
    expect(
      VariableValues.whyInvalid(
        { name: "amount", editor: "integer", type: "Integer" },
        "9223372036854775808",
      ),
    ).toBe(
      "amount takes a whole number (Integer), and Pulse writes none outside -9223372036854775808 to 9223372036854775807.",
    )
    expect(
      VariableValues.whyInvalid({ name: "count", editor: "integer" }, "9223372036854775808"),
    ).toBe(
      "count takes a whole number (integer), and Pulse writes none outside -9223372036854775808 to 9223372036854775807.",
    )
    expect(
      VariableValues.whyInvalid(
        { name: "note", editor: "any", type: "Null" },
        "9223372036854775808",
      ),
    ).toBe(
      "Pulse writes no number without a fraction outside -9223372036854775808 to 9223372036854775807. Write note as text to keep every digit.",
    )
    expect(
      VariableValues.whyInvalid({ name: "amount", editor: "integer", type: "Integer" }, "4.5"),
    ).toBe("amount takes a whole number (Integer).")
  })

  test("names the variable, its type and the range of a double, and for a null variable how to keep the number as written", () => {
    expect(
      VariableValues.whyInvalid({ name: "ratio", editor: "decimal", type: "Double" }, "1.8e308"),
    ).toBe(
      "ratio takes a number (Double), and Pulse writes none outside -1.7976931348623157e308 to 1.7976931348623157e308.",
    )
    expect(VariableValues.whyInvalid({ name: "share", editor: "decimal" }, "-1e400")).toBe(
      "share takes a number (decimal), and Pulse writes none outside -1.7976931348623157e308 to 1.7976931348623157e308.",
    )
    expect(
      VariableValues.whyInvalid(
        { name: "note", editor: "any", type: "Null" },
        `${"9".repeat(400)}.5`,
      ),
    ).toBe(
      "Pulse writes no number outside -1.7976931348623157e308 to 1.7976931348623157e308, the range of a double. Write note as text to keep it as written.",
    )
    expect(
      VariableValues.whyInvalid({ name: "note", editor: "any", type: "Null" }, "9".repeat(400)),
    ).toBe(
      "Pulse writes no number without a fraction outside -9223372036854775808 to 9223372036854775807. Write note as text to keep every digit.",
    )
    expect(Number("1.7976931348623157e308")).toBe(Number.MAX_VALUE)
  })
})

describe("the write intents", () => {
  test.each([
    [{ type: "retryIncident", incidentId: "i" }, true],
    [{ type: "retryIncident" }, false],
    [{ type: "retryIncident", incidentId: 7 }, false],
    [{ type: "setVariable", name: "amount", valueJson: "1" }, true],
    [{ type: "setVariable", name: "", valueJson: "1" }, false],
    [{ type: "setVariable", name: "n".repeat(256), valueJson: "1" }, false],
    [{ type: "setVariable", name: "amount", valueJson: "x".repeat(64 * 1024 + 1) }, false],
    [{ type: "setVariable", name: "amount", valueJson: '"€"'.repeat(10_000) }, true],
    [{ type: "setVariable", name: "amount", valueJson: '"€"'.repeat(22_000) }, false],
    [{ type: "setVariable", name: "amount" }, false],
  ])("%o is %s", (intent, valid) => {
    expect(MessageGuards.isWebviewIntent(intent)).toBe(valid)
  })
})
