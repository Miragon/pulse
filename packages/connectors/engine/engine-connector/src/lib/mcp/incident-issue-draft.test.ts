import { describe, expect, it } from "vitest"
import { buildIncidentIssuePayload, NO_VALUE } from "./incident-issue-draft.js"

/**
 * The draft from neutral input (#841 M4), which each dialect's branch maps its reads onto: the
 * business key's row stays out of the table where the incident has no instance, a value the dialect
 * gave none for reads "unknown", or "—" where none is a value of its own, and the engine's web app
 * is a section of its own name that the prefilled URL leaves out.
 */

const INPUT = {
  incident: { id: "9000001", type: "JOB_NO_RETRIES", elementId: "chargePayment" },
  definitionKey: "pulse-order",
  engineName: "Camunda 8",
  repository: "acme/ops",
}

const rowsOf = (body: string) => body.split("\n").filter((line) => line.startsWith("| "))

describe("buildIncidentIssuePayload", () => {
  it("leaves the business key out of the table where it is given none", () => {
    const { body } = buildIncidentIssuePayload(INPUT)
    expect(rowsOf(body).map((row) => row.split(" | ")[0])).toEqual([
      "| Field",
      "| ---",
      "| Incident ID",
      "| Incident type",
      "| Activity ID",
      "| Process definition key",
      "| Process definition ID",
      "| Process instance ID",
      "| Tenant",
      "| Timestamp",
      "| Root cause incident ID",
    ])
  })

  it("puts the business key after the instance: unknown where unread, none as none", () => {
    const row = (businessKey: string | null) =>
      rowsOf(buildIncidentIssuePayload({ ...INPUT, businessKey }).body).filter((line) =>
        line.startsWith("| Business key |"),
      )
    expect(row("ORD-1002")).toEqual(["| Business key | `ORD-1002` |"])
    expect(row(null)).toEqual(["| Business key | `unknown` |"])
    expect(row(NO_VALUE)).toEqual(["| Business key | `—` |"])
    const { body } = buildIncidentIssuePayload({ ...INPUT, businessKey: "ORD-1002" })
    expect(body.indexOf("| Process instance ID |")).toBeLessThan(body.indexOf("| Business key |"))
    expect(body.indexOf("| Business key |")).toBeLessThan(body.indexOf("| Tenant |"))
  })

  it("names the engine's web app by its own name, in the draft and never in the prefilled URL", () => {
    const webApp = { name: "Operate", url: "https://operate.example.com/operate" }
    const draft = buildIncidentIssuePayload({ ...INPUT, webApp })
    expect(draft.body).toContain("### Operate\n\nhttps://operate.example.com/operate\n")
    expect(draft.body).not.toContain("### Cockpit")
    const prefilled = new URL(draft.prefilledUrl ?? "").searchParams.get("body") ?? ""
    expect(prefilled).not.toContain("### Operate")
    expect(prefilled).not.toContain("operate.example.com")
  })

  it("says what it was given none of", () => {
    const { title, body } = buildIncidentIssuePayload({
      engineName: "Operaton",
      repository: null,
      incident: {},
    })
    expect(title).toBe("[Bug]: Engine incident (unknown) in unknown-process")
    expect(rowsOf(body)).toContain("| Tenant | `—` |")
    expect(rowsOf(body)).toContain("| Root cause incident ID | `—` |")
    expect(rowsOf(body)).toContain("| Process instance ID | `unknown` |")
    expect(body).toContain("_No incident message reported by the engine._")
    expect(body).toContain("### Process Engine\nOperaton")
  })
})
