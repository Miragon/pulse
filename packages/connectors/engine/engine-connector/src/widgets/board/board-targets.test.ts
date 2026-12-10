import { describe, expect, it } from "vitest"
import type { CockpitSection, EngineDialect } from "../../view-models.js"
import { routeServes } from "../../view-models.dialects.js"
import { BOARD, ENDED_INSTANCE, RUNNING_INSTANCE } from "./board.test-support.js"
import { boardDecorations } from "./board-diagram.js"
import { engineTargetOf } from "./board-targets.js"

/** What the cockpit's routes read of an engine of `dialect`, as the board view asks them. */
const servesOn = (dialect: EngineDialect) => (section: CockpitSection) =>
  routeServes(section, dialect)

describe("a tile's target on the cockpit's routes, on Camunda 7", () => {
  it.each([
    [
      "an instance that runs: its detail, named by its business key",
      { kind: "instance", engine: "prod-a", instanceId: RUNNING_INSTANCE },
      { section: "instance-detail", processInstanceId: RUNNING_INSTANCE, label: "INV-0042" },
    ],
    [
      "an instance the board lists as ended: its history",
      { kind: "instance", engine: "prod-a", instanceId: ENDED_INSTANCE },
      { section: "history", processInstanceId: ENDED_INSTANCE },
    ],
    [
      "an ended instance of another engine is not this one",
      { kind: "instance", engine: "down", instanceId: ENDED_INSTANCE },
      { section: "instance-detail", processInstanceId: ENDED_INSTANCE },
    ],
    [
      "a row of an incident list: the incident, named by its element",
      { kind: "instance", engine: "prod-a", instanceId: RUNNING_INSTANCE, incidentId: "inc-1" },
      { section: "incident-detail", incidentId: "inc-1", label: "approve" },
    ],
    [
      "an incident the board does not list: by its id",
      { kind: "instance", engine: "down", instanceId: RUNNING_INSTANCE, incidentId: "inc-1" },
      { section: "incident-detail", incidentId: "inc-1" },
    ],
    [
      "the instances of a process: the process, named as the board's tiles name it",
      {
        kind: "instances",
        engine: "prod-a",
        bpmnProcessId: "invoice",
        filter: { scope: "running", elementId: "approve" },
      },
      { section: "process-detail", processDefinitionKey: "invoice", label: "Invoice receipt" },
    ],
    [
      "a process no tile names: by its key",
      { kind: "instances", engine: "prod-a", bpmnProcessId: "order", filter: { scope: "running" } },
      { section: "process-detail", processDefinitionKey: "order" },
    ],
    [
      "those with incident: the process on its incidents",
      {
        kind: "instances",
        engine: "prod-a",
        bpmnProcessId: "invoice",
        filter: { scope: "withIncident" },
      },
      {
        section: "process-detail",
        processDefinitionKey: "invoice",
        focus: "incidents",
        label: "Invoice receipt",
      },
    ],
    [
      "a summary row of a tenant: the process in that tenant (F17b)",
      {
        kind: "instances",
        engine: "prod-a",
        bpmnProcessId: "invoice",
        tenantId: "north",
        filter: { scope: "withIncident" },
      },
      {
        section: "process-detail",
        processDefinitionKey: "invoice",
        tenantId: "north",
        focus: "incidents",
      },
    ],
    [
      "an engine's count: its overview",
      { kind: "instances", engine: "prod-a", filter: { scope: "running" } },
      { section: "overview" },
    ],
    [
      "an engine's count with incident: its incidents",
      { kind: "instances", engine: "prod-a", filter: { scope: "withIncident" } },
      { section: "incidents" },
    ],
  ] as const)("%s", (_case, target, view) => {
    expect(engineTargetOf(target, BOARD, servesOn("c7"))).toEqual({ engine: target.engine, view })
  })
})

describe("a tile's target on a cluster, each drill keyed on the mark of the route it opens", () => {
  const incident = {
    kind: "instance",
    engine: "prod-a",
    instanceId: RUNNING_INSTANCE,
    incidentId: "inc-1",
  } as const
  const withIncident = {
    kind: "instances",
    engine: "prod-a",
    filter: { scope: "withIncident" },
  } as const

  it("opens an incident at the instance that holds it, the incident in focus", () => {
    expect(engineTargetOf(incident, BOARD, servesOn("c8"))).toEqual({
      engine: "prod-a",
      view: {
        section: "instance-detail",
        processInstanceId: RUNNING_INSTANCE,
        incidentId: "inc-1",
        label: "INV-0042",
      },
    })
  })

  it.each([
    ["an engine's count with incident", withIncident],
    ["an ended instance", { kind: "instance", engine: "prod-a", instanceId: ENDED_INSTANCE }],
    ["a running instance", { kind: "instance", engine: "prod-a", instanceId: RUNNING_INSTANCE }],
    ["an engine's count", { kind: "instances", engine: "prod-a", filter: { scope: "running" } }],
    [
      "a process's instances with incident",
      {
        kind: "instances",
        engine: "prod-a",
        bpmnProcessId: "invoice",
        filter: { scope: "withIncident" },
      },
    ],
  ] as const)("opens %s as on Camunda 7", (_case, target) => {
    expect(engineTargetOf(target, BOARD, servesOn("c8"))).toEqual(
      engineTargetOf(target, BOARD, servesOn("c7")),
    )
  })

  it("opens an engine's count with incident at its processes with one only where its incidents do not read it", () => {
    const allButIncidents = (section: CockpitSection) => section !== "incidents"
    expect(engineTargetOf(withIncident, BOARD, allButIncidents).view).toEqual({
      section: "overview",
      focus: "incidents",
    })
    expect(engineTargetOf(incident, BOARD, allButIncidents).view).toEqual({
      section: "incident-detail",
      incidentId: "inc-1",
      label: "approve",
    })
  })
})

describe("a process's name for its crumb, from any tile that names it on that engine", () => {
  const toInvoice = (engine: string) =>
    ({ kind: "instances", engine, bpmnProcessId: "invoice", filter: { scope: "running" } }) as const

  it.each(["incidentSummary", "instanceList", "incidentList", "processDiagram"] as const)(
    "a board with only its %s tile",
    (kind) => {
      const only = { ...BOARD, rows: [BOARD.rows.flat().filter((tile) => tile.kind === kind)] }
      expect(engineTargetOf(toInvoice("prod-a"), only, servesOn("c7")).view).toMatchObject({
        label: "Invoice receipt",
      })
    },
  )

  it("never one another engine's tile names", () => {
    expect(engineTargetOf(toInvoice("down"), BOARD, servesOn("c7")).view).not.toHaveProperty(
      "label",
    )
  })
})

describe("the counts a board's diagram draws", () => {
  it("what runs in blue, the open root incidents in red, those of called instances apart and quiet", () => {
    expect(
      boardDecorations([
        { elementId: "approve", active: 7, incidents: 2, incidentsInCalledInstances: 1 },
        { elementId: "call", active: 0, incidents: 0, incidentsInCalledInstances: 4 },
      ]),
    ).toEqual([
      {
        elementId: "approve",
        counts: [
          { kind: "incidents", count: 2 },
          { kind: "incidentsInCalledInstances", count: 1 },
          { kind: "running", count: 7 },
        ],
        incident: true,
      },
      // A call activity with incidents in its called instances alone carries no incident outline.
      {
        elementId: "call",
        counts: [
          { kind: "incidents", count: 0 },
          { kind: "incidentsInCalledInstances", count: 4 },
          { kind: "running", count: 0 },
        ],
        incident: false,
      },
    ])
  })

  it("the incidents of an element its engine left undivided together, what runs a lower bound", () => {
    const undivided = { incidentsInCalledInstances: null, undivided: true } as const
    expect(
      boardDecorations([
        { ...undivided, elementId: "call", active: 3, incidents: 12_000 },
        { ...undivided, elementId: "sub", active: 0, incidents: 12_003, ownIncidentsAtLeast: 3 },
        { ...undivided, elementId: "quiet", active: 2, incidents: 0 },
      ]),
    ).toStrictEqual([
      {
        elementId: "call",
        counts: [
          { kind: "incidentsInCalledInstances", count: 12_000, undivided: true },
          { kind: "running", count: 3, atLeast: true },
        ],
        incident: false,
      },
      {
        elementId: "sub",
        counts: [
          { kind: "incidentsInCalledInstances", count: 12_003, undivided: true },
          { kind: "running", count: 0, atLeast: true },
        ],
        incident: true,
      },
      {
        elementId: "quiet",
        counts: [{ kind: "running", count: 2, atLeast: true }],
        incident: false,
      },
    ])
  })
})
