import { describe, expect, test } from "vitest"
import { CauseScope } from "../../src/index.js"

describe("a cause list's scope", () => {
  test("names a cause only with its element, its type and its signature", () => {
    const cause = { elementId: "charge", type: "failedJob", signature: "card declined" }

    expect(CauseScope.namesCause(cause)).toBe(true)
    expect(CauseScope.namesCause({ elementId: "charge", signature: "card declined" })).toBe(false)
    expect(CauseScope.namesCause({ type: "failedJob", signature: "card declined" })).toBe(false)
    expect(CauseScope.namesCause({ elementId: "charge", type: "failedJob" })).toBe(false)
  })

  test("searches by the text trimmed and in lower case, none where nothing is searched", () => {
    expect(CauseScope.searched({ search: " Order FULFIL " })).toBe("order fulfil")
    expect(CauseScope.searched({ search: "   " })).toBe("")
    expect(CauseScope.searched({})).toBe("")
  })

  test("finds a process by a part of its key, its name or its tenant, in any case", () => {
    const audit = { bpmnProcessId: "audit-trail", name: "Audit Trail", tenantId: "North" }
    const finds = (search: string, process: Parameters<typeof CauseScope.findsProcess>[1]) =>
      CauseScope.findsProcess(CauseScope.searched({ search }), process)

    expect(finds("trail", audit)).toBe(true)
    expect(finds(" AUDIT T", audit)).toBe(true)
    expect(finds("north", audit)).toBe(true)
    expect(finds("charge", audit)).toBe(false)
    expect(finds("north", { bpmnProcessId: "audit", name: null, tenantId: null })).toBe(false)
    expect(finds("", { bpmnProcessId: "audit" })).toBe(true)
    expect(CauseScope.finds("card", [undefined, null, "Card declined"])).toBe(true)
    expect(CauseScope.finds("card", [undefined, null, "Printer offline"])).toBe(false)
  })
})
