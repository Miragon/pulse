import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  IncidentId,
  InstanceId,
  IsoTimestamp,
  type Incident,
  type IncidentDetails,
  type InstanceDetail,
  type WaitState,
} from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import type { ElementLink, ElementLinks } from "../../src/core/panels/model-links.js"
import type { IncidentRow } from "../../src/core/protocol/index.js"
import { HandoverText } from "../../src/core/views/handover-text.js"
import { InstanceHeadline } from "../../src/core/views/instance-headline.js"
import { InstanceViewBuilder } from "../../src/core/views/instance-view-builder.js"

const ROOT = InstanceId("8f3c2a1e-0000-4000-8000-000000000001")
const CHILD = InstanceId("8f3c2a1e-0000-4000-8000-000000000002")
const GRANDCHILD = InstanceId("8f3c2a1e-0000-4000-8000-000000000003")
const ELEMENT = ElementId("Activity_Wait")
const SINCE = IsoTimestamp("2026-10-21T08:00:00Z")

function detailWith(changes: Partial<InstanceDetail>): InstanceDetail {
  return {
    instance: {
      id: ROOT,
      definition: {
        id: DefinitionId("order:1"),
        bpmnProcessId: BpmnProcessId("order"),
        tenantId: null,
        version: 1,
      },
      state: "running",
      hasIncident: false,
    },
    path: [],
    waitStates: [],
    incidents: [],
    calledInstances: [],
    variables: [],
    truncated: { path: false, incidents: false, waitStates: false, variables: false },
    ...changes,
  }
}

function viewOf(
  detail: InstanceDetail,
  fullDetails: ReadonlyMap<IncidentId, IncidentDetails> = new Map(),
  modelLinks?: ElementLinks,
) {
  return new InstanceViewBuilder({
    writable: false,
    engine: { name: "local", environment: "local", host: "localhost" },
    asOf: new Date(SINCE),
    detail,
    diagramXml: "<definitions/>",
    calledProcesses: [],
    fullDetails,
    ...(modelLinks === undefined ? {} : { modelLinks }),
  }).build()
}

function incident(id: string, changes: Partial<Incident> = {}): Incident {
  return {
    id: IncidentId(id),
    instanceId: ROOT,
    definition: {
      id: DefinitionId("order:1"),
      bpmnProcessId: BpmnProcessId("order"),
      tenantId: null,
      version: 1,
    },
    elementId: ELEMENT,
    type: "failedJob",
    message: "boom",
    createdAt: SINCE,
    ...changes,
  }
}

function complete(kind: IncidentDetails["kind"], rootCause: string): IncidentDetails {
  return { kind, text: `${rootCause}\n  more lines`, truncated: false, rootCause }
}

const CAUSES = [
  incident("from-a-stack-trace", { details: complete("stacktrace", "MissingBean: no bean") }),
  incident("from-a-worker", {
    job: { id: "job-1", type: "charge-card" },
    details: complete("errorMessage", "Card declined"),
  }),
  incident("from-the-engine", {
    type: "mappingError",
    message: "No variable customerId",
    details: complete("errorMessage", "No variable customerId"),
  }),
  incident("without-details"),
]

const WORKER_WAIT: WaitState = {
  kind: "workerTask",
  taskType: "charge-card",
  instanceId: ROOT,
  elementId: ELEMENT,
  incidentId: IncidentId("from-a-worker"),
}

function wait(kind: WaitState): WaitState {
  return kind
}

describe("the instance view", () => {
  test("describes every kind of wait state", () => {
    const base = { instanceId: ROOT, elementId: ELEMENT }
    const view = viewOf(
      detailWith({
        waitStates: [
          wait({ ...base, kind: "userTask" }),
          wait({ ...base, kind: "workerTask", taskType: "send-mail" }),
          wait({ ...base, kind: "asyncContinuation", retriesLeft: 2 }),
          wait({ ...base, kind: "asyncContinuation" }),
          wait({ ...base, kind: "timer", dueAt: SINCE }),
          wait({ ...base, kind: "message", messageName: "PaymentReceived" }),
          wait({ ...base, kind: "signal", signalName: "Stop" }),
          wait({ ...base, kind: "other", description: "Conditional event" }),
        ],
      }),
    )
    expect(view.waitStates.map((row) => [row.kindLabel, row.detail, row.dueAt])).toEqual([
      ["User task", "Unassigned", undefined],
      ["Worker task", "Task type send-mail", undefined],
      ["Async continuation", "2 retries left", undefined],
      ["Async continuation", undefined, undefined],
      ["Timer", undefined, "2026-10-21T08:00:00.000Z"],
      ["Message", "PaymentReceived", undefined],
      ["Signal", "Stop", undefined],
      ["Waiting", "Conditional event", undefined],
    ])
  })

  test("says one retry left in the singular, every other count in the plural", () => {
    const base = { instanceId: ROOT, elementId: ELEMENT, kind: "asyncContinuation" } as const
    const view = viewOf(
      detailWith({
        waitStates: [
          wait({ ...base, retriesLeft: 1 }),
          wait({ ...base, retriesLeft: 0 }),
          wait({ ...base, retriesLeft: 3 }),
        ],
      }),
    )
    expect(view.waitStates.map((row) => row.detail)).toEqual([
      "1 retry left",
      "0 retries left",
      "3 retries left",
    ])
  })

  test("marks the call activity that leads to a wait two levels down", () => {
    const view = viewOf(
      detailWith({
        calledInstances: [
          {
            id: CHILD,
            parentInstanceId: ROOT,
            bpmnProcessId: BpmnProcessId("child"),
            tenantId: null,
            state: "running",
            calledFromElementId: ElementId("Activity_CallChild"),
          },
          {
            id: GRANDCHILD,
            parentInstanceId: CHILD,
            bpmnProcessId: BpmnProcessId("grandchild"),
            tenantId: null,
            state: "running",
          },
        ],
        waitStates: [{ kind: "userTask", instanceId: GRANDCHILD, elementId: ELEMENT }],
      }),
    )
    expect(view.markers).toEqual([{ elementId: "Activity_CallChild", kind: "waiting" }])
    expect(view.waitStates[0]?.calledInstance).toEqual({
      instanceId: GRANDCHILD,
      shortId: "8f3c2a1e…",
      bpmnProcessId: "grandchild",
    })
  })

  test("lets an incident outrank a wait at the same element", () => {
    const incidentId = IncidentId("i-1")
    const view = viewOf(
      detailWith({
        waitStates: [
          { kind: "asyncContinuation", instanceId: ROOT, elementId: ELEMENT, since: SINCE },
        ],
        incidents: [
          {
            id: incidentId,
            instanceId: ROOT,
            definition: {
              id: DefinitionId("order:1"),
              bpmnProcessId: BpmnProcessId("order"),
              tenantId: null,
              version: 1,
            },
            elementId: ELEMENT,
            type: "failedJob",
            message: "boom",
            createdAt: SINCE,
          },
          {
            id: IncidentId("i-2"),
            instanceId: ROOT,
            definition: {
              id: DefinitionId("order:1"),
              bpmnProcessId: BpmnProcessId("order"),
              tenantId: null,
              version: 1,
            },
            elementId: ELEMENT,
            type: "failedJob",
            message: "boom again",
            createdAt: SINCE,
            details: {
              kind: "errorMessage",
              text: "worker said no",
              truncated: false,
              rootCause: "worker said no",
            },
          },
        ],
      }),
    )
    expect(view.markers).toEqual([{ elementId: "Activity_Wait", kind: "incident" }])
    expect(view.headline).toMatchObject({ title: "2 incidents", detail: "boom", actions: [] })
    expect(view.incidents[1]).toMatchObject({
      detailsLabel: "Error message",
      rootCause: "worker said no",
    })
  })

  test("names the scope of element variables", () => {
    const view = viewOf(
      detailWith({
        variables: [
          {
            name: "reviewer",
            scope: { kind: "element", elementId: ELEMENT },
            valueJson: '"mia"',
            truncated: true,
          },
        ],
      }),
    )
    expect(view.variables).toEqual([
      { name: "reviewer", valueJson: '"mia"', truncated: true, scopeElementId: "Activity_Wait" },
    ])
  })
})

describe("the cause of an incident", () => {
  test("is labelled by its source: a stack trace, a worker's error, an error of the engine", () => {
    const view = viewOf(detailWith({ incidents: CAUSES, waitStates: [WORKER_WAIT] }))

    expect(view.incidents.map((row) => [row.causeLabel, row.rootCause])).toEqual([
      ["Root cause", "MissingBean: no bean"],
      ["Worker error", "Card declined"],
      ["Cause", "No variable customerId"],
      [undefined, undefined],
    ])
  })

  test("names a worker's error only where the incident stops a worker task, never by its job", () => {
    const failedJob = incident("failed-job", {
      job: { id: "job-3" },
      details: complete("errorMessage", "Connection refused"),
    })
    const unlinked = incident("unlinked-job", {
      job: { id: "job-4", type: "charge-card" },
      details: complete("errorMessage", "Card declined"),
    })
    const base = { instanceId: ROOT, elementId: ELEMENT }
    const view = viewOf(
      detailWith({
        incidents: [failedJob, unlinked],
        waitStates: [
          { ...base, kind: "asyncContinuation", retriesLeft: 0, incidentId: failedJob.id },
          { ...base, kind: "workerTask", taskType: "charge-card" },
        ],
      }),
    )

    expect(view.incidents.map((row) => row.causeLabel)).toEqual(["Cause", "Cause"])
  })

  test("is labelled by the complete details it came from, not by the shortened ones", () => {
    const shortened = incident("shortened", {
      job: { id: "job-2" },
      details: { kind: "errorMessage", text: "Wrapper: outer", truncated: true },
    })
    const view = viewOf(
      detailWith({ incidents: [shortened] }),
      new Map([[shortened.id, complete("stacktrace", "Inner: the real cause")]]),
    )

    expect(view.incidents[0]).toMatchObject({
      causeLabel: "Root cause",
      rootCause: "Inner: the real cause",
    })
  })

  test("keeps its label apart from the errors the local model names on the same card", () => {
    const failed = incident("io-mapping", {
      type: "ioMappingError",
      message: "Failed to evaluate expression 'customer.id'",
      details: complete("errorMessage", "Failed to evaluate expression 'customer.id'"),
    })
    const model = {
      uri: "file:///shop/order.bpmn",
      fileName: "order.bpmn",
      bpmnProcessId: BpmnProcessId("order"),
      tenantId: null,
      xml: "<definitions/>",
    }
    const configuration = {
      inputs: [],
      outputs: [],
      errors: [{ code: "PAYMENT_DECLINED", name: "Payment declined" }],
    }
    const link: ElementLink = {
      model,
      elementId: ELEMENT,
      element: { location: { uri: model.uri, line: 7 }, configuration },
      differsFromDeployed: false,
    }

    const [row] = viewOf(
      detailWith({ incidents: [failed] }),
      new Map(),
      new Map([[failed.id, link]]),
    ).incidents

    expect([row?.causeLabel, ...(row?.model?.settings ?? []).map(({ label }) => label)]).toEqual([
      "Cause",
      "Error",
    ])
  })

  test("is handed over with the label its card shows", () => {
    const text = HandoverText.of(
      viewOf(detailWith({ incidents: CAUSES, waitStates: [WORKER_WAIT] })),
    )

    expect(text).toContain("  - Root cause: MissingBean: no bean")
    expect(text).toContain("  - Worker error: Card declined")
    expect(text).toContain("  - Cause: No variable customerId")
    expect(text.match(/Root cause:/g)).toHaveLength(1)
  })

  test("is handed over as a cause when a row names no label", () => {
    const view = viewOf(detailWith({ incidents: CAUSES.slice(0, 1) }))
    const { causeLabel, ...unlabelled } = view.incidents[0]!

    const text = HandoverText.of({ ...view, incidents: [unlabelled] })

    expect(causeLabel).toBe("Root cause")
    expect(text).toContain("  - Cause: MissingBean: no bean")
  })
})

describe("the strip under the instance header", () => {
  const row = { rootCause: "CardExpired", message: "boom" } as IncidentRow
  const one = {
    code: "incident",
    incidentId: "incident-1",
    elementId: "Activity_Wait",
    since: SINCE,
    suspended: false,
  } as const

  test("stays away for one incident and a running instance", () => {
    expect(InstanceHeadline.of(one, [row])).toBeUndefined()
    expect(InstanceHeadline.of(null, [])).toBeUndefined()
  })

  test("says when the instance is suspended or has ended", () => {
    expect(InstanceHeadline.of({ ...one, suspended: true }, [row])?.title).toBe(
      "This instance is suspended.",
    )
    expect(InstanceHeadline.of({ code: "suspended" }, [])?.title).toBe(
      "This instance is suspended.",
    )
    expect(InstanceHeadline.of({ code: "ended", state: "terminated" }, [])?.title).toBe(
      "This instance is cancelled.",
    )
  })

  test("sums up several incidents without actions, which sit on each card", () => {
    const several = { code: "incidents", count: 2, suspended: true } as const

    expect(InstanceHeadline.of(several, [row, { message: "other" } as IncidentRow])).toEqual({
      tone: "danger",
      title: "2 incidents · suspended",
      detail: "CardExpired",
      actions: [],
    })
    expect(
      InstanceHeadline.of({ ...several, suspended: false }, [
        { message: "boom" } as IncidentRow,
        row,
      ]),
    ).toEqual({
      tone: "danger",
      title: "2 incidents",
      detail: "boom",
      actions: [],
    })
  })
})
