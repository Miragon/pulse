import { describe, expect, it } from "vitest"
import { WorkflowError, type WorkflowErrorReason } from "@miragon/pulse-c7-core"
import {
  ambiguousSelection,
  AS_EXPORTED,
  asToolError,
  WorkflowToolError,
} from "./workflow-errors.js"

const of = (reason: WorkflowErrorReason) => {
  const error = asToolError(new WorkflowError(reason))
  if (!(error instanceof WorkflowToolError)) throw new Error("expected a WorkflowToolError")
  return [error.code, error.message]
}

const candidate = (id: string) => ({ id, key: "order", state: "ACTIVE" })

describe("asToolError", () => {
  it("words each selection reason in the tools' parameter names", () => {
    expect(of({ kind: "selection-conflict" })).toEqual([
      "INVALID_SELECTION",
      "processInstanceId excludes businessKey, processDefinitionKey and latest.",
    ])
    expect(of({ kind: "selection-missing", latest: true })).toEqual([
      "INVALID_SELECTION",
      "latest needs businessKey or processDefinitionKey.",
    ])
    expect(of({ kind: "selection-missing", latest: false })).toEqual([
      "INVALID_SELECTION",
      "Select a process instance: processInstanceId, businessKey (optionally with processDefinitionKey) or processDefinitionKey with latest: true.",
    ])
    expect(
      of({
        kind: "selection-not-found",
        selection: { businessKey: "B-1", processDefinitionKey: "order", latest: false },
      }),
    ).toEqual([
      "NOT_FOUND",
      'No process instance with businessKey "B-1" and processDefinitionKey "order", running or in the history. If the engine\'s history level is none, ended instances cannot be found.',
    ])
    expect(of({ kind: "latest-needs-history" })).toEqual([
      "INVALID_SELECTION",
      "latest needs the history (level activity or higher) to order instances; pass processInstanceId instead.",
    ])
    expect(of({ kind: "instance-missing", id: "p1" })).toEqual([
      "NOT_FOUND",
      "Process instance p1 does not exist, neither running nor in the history. If the engine's history level is none, ended instances cannot be found.",
    ])
  })

  it("lists the candidates of an ambiguous selection and offers only the filter not given", () => {
    const three = ["a", "b", "c"].map(candidate)
    expect(
      of({
        kind: "selection-ambiguous",
        selection: { businessKey: "B-1", latest: false },
        candidates: three,
        more: false,
      }),
    ).toEqual([
      "AMBIGUOUS_SELECTION",
      `businessKey "B-1" matches 3 process instances: pass one as processInstanceId, narrow with processDefinitionKey, or take the most recently started with latest: true. Candidates, running before ended, the most recently started first (running ones without startTime last, in engine order): ${JSON.stringify(three)}`,
    ])
    const [, byKey] = of({
      kind: "selection-ambiguous",
      selection: { processDefinitionKey: "order", latest: false },
      candidates: three,
      more: false,
    })
    expect(byKey).toContain("pass one as processInstanceId, narrow with businessKey, or take")
    const ten = Array.from({ length: 10 }, (_, index) => candidate(`p${index}`))
    const [, both] = of({
      kind: "selection-ambiguous",
      selection: { businessKey: "B-1", processDefinitionKey: "order", latest: false },
      candidates: ten,
      more: true,
    })
    expect(both).toContain('processDefinitionKey "order" match more than 10 process instances')
    expect(both).toContain("pass one as processInstanceId, or take the most recently started")
    expect(both).toContain(JSON.stringify(ten))
  })

  it("never offers latest to a selection that took it, or where the candidates' calls say why (#841 M1)", () => {
    const three = ["a", "b", "c"].map(candidate)
    const list = `Candidates, running before ended, the most recently started first (running ones without startTime last, in engine order): ${JSON.stringify(three)}`
    const reason = {
      kind: "selection-ambiguous",
      selection: { businessKey: "B-1", latest: true },
      candidates: three,
      more: true,
    } as const
    expect(of(reason)).toEqual([
      "AMBIGUOUS_SELECTION",
      `businessKey "B-1" matches more than 3 process instances: pass one as processInstanceId or narrow with processDefinitionKey. ${list}`,
    ])
    const why = "each match read was called by a candidate"
    const both = { businessKey: "B-1", processDefinitionKey: "order", latest: false }
    expect(ambiguousSelection({ ...reason, selection: both }, why).message).toBe(
      `businessKey "B-1" and processDefinitionKey "order" match more than 3 process instances: ${why}, so pass one as processInstanceId. ${list}`,
    )
    const one = { ...reason, candidates: three.slice(0, 1) }
    expect(ambiguousSelection(one, why).message).toContain(
      `${why}, so pass the candidate's id as processInstanceId or narrow with processDefinitionKey. Candidates`,
    )
  })

  it("names the engine asked in a NOT_FOUND, as the client's engine errors do", () => {
    const missing = asToolError(new WorkflowError({ kind: "instance-missing", id: "p1" }), "prod-a")
    expect(missing).toMatchObject({
      code: "NOT_FOUND",
      message:
        "Process instance p1 does not exist, neither running nor in the history (engine prod-a). If the engine's history level is none, ended instances cannot be found.",
    })
    const conflict = asToolError(new WorkflowError({ kind: "selection-conflict" }), "prod-a")
    expect((conflict as Error).message).not.toContain("prod-a")
  })

  it("closes a cluster's NOT_FOUND with its words, never Camunda 7's history level (#841 M1)", () => {
    const selection = { businessKey: "B-1", latest: false }
    const reasons = [
      { kind: "selection-not-found", selection },
      { kind: "instance-missing", id: "2251799813685400" },
    ] as const
    for (const reason of reasons) {
      const message = (asToolError(new WorkflowError(reason), "c8", AS_EXPORTED) as Error).message
      expect(message).toMatch(/ \(engine c8\)\. A cluster answers as exported: an instance /)
      expect(message).not.toContain("history level")
    }
  })

  it("names the request and what is wrong in an answer it cannot read", () => {
    const reason = {
      kind: "unexpected-answer",
      operationId: "getProcessDefinitionStatistics",
      problem: "version is missing",
    } as const
    expect(asToolError(new WorkflowError(reason), "prod-a")).toMatchObject({
      code: "UNEXPECTED_ANSWER",
      message:
        "The engine answered getProcessDefinitionStatistics in a shape the REST API does not document (engine prod-a): version is missing.",
    })
    expect(of(reason)).toEqual([
      "UNEXPECTED_ANSWER",
      "The engine answered getProcessDefinitionStatistics in a shape the REST API does not document: version is missing.",
    ])
  })

  it("keeps the kind of any other reason and returns other errors unchanged", () => {
    expect(of({ kind: "advance-suspended", id: "p1" })).toEqual(["WORKFLOW", "advance-suspended"])
    const other = new Error("[500] boom")
    expect(asToolError(other)).toBe(other)
  })
})
