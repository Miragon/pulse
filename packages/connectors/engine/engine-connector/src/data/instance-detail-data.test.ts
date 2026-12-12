import { beforeEach, describe, expect, it, vi } from "vitest"
import { cibsevenProvider } from "../providers/index.js"

// Primary-read failures are the rejection table in `honest-numbers.test.ts`.
vi.mock("@miragon/pulse-c7-client/sdk", () => ({
  getActivityInstanceTree: vi.fn(),
  getHistoricProcessInstance: vi.fn(),
  getIncident: vi.fn(),
  getIncidents: vi.fn(),
  getIncidentsCount: vi.fn(),
  getProcessDefinitionBpmn20Xml: vi.fn(),
  getProcessDefinitionByKey: vi.fn(),
  getProcessDefinitions: vi.fn(),
  getProcessInstance: vi.fn(),
  getProcessInstanceVariables: vi.fn(),
  getTasks: vi.fn(),
  getTasksCount: vi.fn(),
}))

vi.mock("../lib/bpmn/task-form-schema.js", () => ({ buildTaskFormSchema: vi.fn() }))

import {
  getActivityInstanceTree,
  getHistoricProcessInstance,
  getIncident,
  getIncidents,
  getIncidentsCount,
  getProcessDefinitionBpmn20Xml,
  getProcessDefinitions,
  getProcessInstance,
  getProcessInstanceVariables,
  getTasks,
  getTasksCount,
} from "@miragon/pulse-c7-client/sdk"
import { buildTaskFormSchema } from "../lib/bpmn/task-form-schema.js"

import { ROOT_CAUSE_READS } from "./incident-scan.js"
import { buildInstanceDetailData } from "./instance-detail-data.js"

const mockedActivityTree = vi.mocked(getActivityInstanceTree)
const mockedHistoric = vi.mocked(getHistoricProcessInstance)
const mockedIncident = vi.mocked(getIncident)
const mockedIncidents = vi.mocked(getIncidents)
const mockedIncidentsCount = vi.mocked(getIncidentsCount)
const mockedBpmn = vi.mocked(getProcessDefinitionBpmn20Xml)
const mockedDefinitions = vi.mocked(getProcessDefinitions)
const mockedInstance = vi.mocked(getProcessInstance)
const mockedVariables = vi.mocked(getProcessInstanceVariables)
const mockedTasks = vi.mocked(getTasks)
const mockedTasksCount = vi.mocked(getTasksCount)
const mockedFormSchema = vi.mocked(buildTaskFormSchema)

type FakeClient = Parameters<typeof buildInstanceDetailData>[0]
// A fresh client per test: the XML read is cached per engine client. Its `get` is what c7-core's
// reads would send (the statistics among them), so a test can tell none was sent.
let fakeClient = {} as FakeClient
const sentThroughCore = () => vi.mocked(fakeClient.get)

beforeEach(() => {
  fakeClient = { get: vi.fn() } as unknown as FakeClient
  vi.clearAllMocks()
})

describe("buildInstanceDetailData", () => {
  beforeEach(() => {
    mockedInstance.mockResolvedValue({ id: "p1", definitionId: "K1:3:dep" })
    mockedActivityTree.mockResolvedValue({
      activityId: "root",
      childActivityInstances: [{ activityId: "A1" }],
    })
    mockedVariables.mockResolvedValue({})
    mockedIncidents.mockResolvedValue([] as never)
    mockedTasks.mockResolvedValue([] as never)
    mockedIncidentsCount.mockResolvedValue({ count: 0 })
    mockedTasksCount.mockResolvedValue({ count: 0 })
    mockedBpmn.mockResolvedValue({ bpmn20Xml: "<xml/>" })
    mockedFormSchema.mockResolvedValue({ taskId: "t1", fields: [] })
    mockedHistoric.mockResolvedValue({ id: "p1", startTime: null })
  })

  describe("the caller and the start, from the history (enrichment)", () => {
    it("names the instance that called this one and when it started, in one read", async () => {
      mockedHistoric.mockResolvedValueOnce({
        id: "p1",
        superProcessInstanceId: "caller-1",
        startTime: "2026-11-01T09:33:14.000+0100",
      })

      const data = await buildInstanceDetailData(fakeClient, "e", { processInstanceId: "p1" })

      expect(mockedHistoric).toHaveBeenCalledTimes(1)
      expect(mockedHistoric.mock.calls[0]?.[0]?.path).toEqual({ id: "p1" })
      expect(data.callerInstanceId).toBe("caller-1")
      expect(data.startTime).toBe("2026-11-01T09:33:14.000+0100")
    })

    it("are null for a top-level instance and when the history has none (level none)", async () => {
      const topLevel = await buildInstanceDetailData(fakeClient, "e", { processInstanceId: "p1" })
      expect([topLevel.callerInstanceId, topLevel.startTime]).toEqual([null, null])

      mockedHistoric.mockRejectedValueOnce(new Error("404 not found"))
      const unread = await buildInstanceDetailData(fakeClient, "e", { processInstanceId: "p1" })
      expect([unread.callerInstanceId, unread.startTime]).toEqual([null, null])
    })
  })

  describe("a copy at a call activity (enrichment)", () => {
    const copy = {
      id: "copy-1",
      processInstanceId: "p1",
      activityId: "CallCheck",
      incidentType: "failedJob",
      incidentMessage: null,
      rootCauseIncidentId: "root-1",
    }

    it("carries its root incident's message, element and called instance", async () => {
      mockedIncidents.mockResolvedValueOnce([
        copy,
        // A root of its own reads nothing more.
        { id: "own-1", activityId: "A1", incidentType: "failedJob", rootCauseIncidentId: "own-1" },
      ] as never)
      mockedIncident.mockResolvedValueOnce({
        id: "root-1",
        processDefinitionId: "Check:1:c",
        processInstanceId: "called-1",
        activityId: "CheckBlacklist",
        incidentMessage: "Blacklist provider unreachable",
      })
      mockedBpmn.mockImplementation(({ path }: { path: { id: string } }) =>
        Promise.resolve(
          path.id === "Check:1:c"
            ? {
                bpmn20Xml:
                  '<definitions><process id="Check"><serviceTask id="CheckBlacklist" name="Check blacklist"/></process></definitions>',
              }
            : { bpmn20Xml: "<xml/>" },
        ),
      )

      const data = await buildInstanceDetailData(fakeClient, "e", { processInstanceId: "p1" })

      expect(mockedIncident).toHaveBeenCalledTimes(1)
      expect(mockedIncident.mock.calls[0]?.[0]?.path).toEqual({ id: "root-1" })
      expect(data.incidents.map((i) => i.rootCause ?? null)).toEqual([
        {
          incidentId: "root-1",
          message: "Blacklist provider unreachable",
          activityId: "CheckBlacklist",
          activityName: "Check blacklist",
          processInstanceId: "called-1",
        },
        null,
      ])
      // The copy keeps its own (empty) message: the root's is the view's to show.
      expect(data.incidents[0]?.incidentMessage).toBeNull()
      // The root it stands for, which its row opens, by c7-core's rule; a root names none.
      expect(data.incidents.map((i) => i.rootIncidentId)).toEqual(["root-1", null])
    })

    it("reads at most ROOT_CAUSE_READS roots, every copy still naming the root it opens", async () => {
      const roots = Array.from({ length: ROOT_CAUSE_READS + 3 }, (_, n) => `root-${n}`)
      const copies = roots.map((root, n) => ({ ...copy, id: `c${n}`, rootCauseIncidentId: root }))
      mockedIncidents.mockResolvedValueOnce(copies)
      mockedIncident.mockImplementation(({ path }) =>
        Promise.resolve({ id: path.id, processInstanceId: `called-${path.id}` }),
      )
      const data = await buildInstanceDetailData(fakeClient, "e", { processInstanceId: "p1" })
      expect(mockedIncident).toHaveBeenCalledTimes(ROOT_CAUSE_READS)
      expect(data.incidents.filter((i) => i.rootCause)).toHaveLength(ROOT_CAUSE_READS)
      expect(data.incidents.map((i) => i.rootIncidentId)).toEqual(roots)
    })

    it("has no root where its read fails, so its message stays the engine's '—'", async () => {
      mockedIncidents.mockResolvedValueOnce([copy] as never)
      mockedIncident.mockRejectedValueOnce(new Error("engine down"))

      const data = await buildInstanceDetailData(fakeClient, "e", { processInstanceId: "p1" })

      expect(data.incidents[0]?.rootCause).toBeNull()
    })
  })

  it("collects the BPMN xml and the active + incident activity ids", async () => {
    mockedIncidents.mockResolvedValueOnce([
      { id: "i1", activityId: "A1", incidentType: "failedJob" },
    ] as never)

    const data = await buildInstanceDetailData(fakeClient, "engine-a", {
      processInstanceId: "p1",
    })

    expect(data.diagramDefinitionId).toBe("K1:3:dep")
    expect(data.activeActivityIds).toEqual(["root", "A1"])
    expect(data.incidentActivityIds).toEqual(["A1"])
    expect(data.engineId).toBe("engine-a")
    // A diagram without a named process element names none.
    expect(data.processDefinitionName).toBeNull()
  })

  // One freshness on every route: the bar says when the server read the instance.
  it("stamps the time its reads began, the bar's As of", async () => {
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-10-10T08:00:00.000Z"))
    try {
      const data = await buildInstanceDetailData(fakeClient, "e", { processInstanceId: "p1" })
      expect(data.fetchedAt).toBe("2026-10-10T08:00:00.000Z")
    } finally {
      vi.useRealTimers()
    }
  })

  it("names the process from its diagram and each incident row by the instance's business key", async () => {
    mockedInstance.mockResolvedValueOnce({
      id: "p1",
      definitionId: "K1:3:dep",
      businessKey: "LEA-2026-00424",
    })
    mockedBpmn.mockResolvedValueOnce({
      bpmn20Xml:
        '<definitions><process id="K1" name="Miravelo Bike Leasing"><task id="A1" name="Check"/></process></definitions>',
    })
    mockedIncidents.mockResolvedValueOnce([
      { id: "i1", processInstanceId: "p1", activityId: "A1", incidentType: "failedJob" },
    ] as never)

    const data = await buildInstanceDetailData(fakeClient, "engine-a", { processInstanceId: "p1" })

    expect(data.processDefinitionName).toBe("Miravelo Bike Leasing")
    expect(data.incidents.map((i) => i.businessKey)).toEqual(["LEA-2026-00424"])
  })

  it("names each incident's element from the instance's diagram, the id where it has no name", async () => {
    mockedBpmn.mockResolvedValueOnce({
      bpmn20Xml:
        '<definitions><process id="K1"><serviceTask id="A1" name="Charge card"/><serviceTask id="A2"/></process></definitions>',
    })
    mockedIncidents.mockResolvedValueOnce([
      { id: "i1", processInstanceId: "p1", activityId: "A1", incidentType: "failedJob" },
      { id: "i2", processInstanceId: "p1", activityId: "A2", incidentType: "failedJob" },
      // An id the diagram does not hold (nor an inherited key like "toString").
      { id: "i3", processInstanceId: "p1", activityId: "toString", incidentType: "failedJob" },
      { id: "i4", processInstanceId: "p1", incidentType: "custom" },
    ] as never)

    const data = await buildInstanceDetailData(fakeClient, "engine-a", { processInstanceId: "p1" })

    expect(data.incidents.map((i) => [i.activityId, i.activityName])).toEqual([
      ["A1", "Charge card"],
      ["A2", null],
      ["toString", null],
      [null, null],
    ])
    // The names come from the diagram the view reads anyway: no read of their own.
    expect(mockedBpmn).toHaveBeenCalledTimes(1)
  })

  it("keeps the incidents' elements, unnamed, when the diagram cannot be read (enrichment)", async () => {
    mockedBpmn.mockRejectedValueOnce(new Error("boom"))
    mockedIncidents.mockResolvedValueOnce([
      { id: "i1", processInstanceId: "p1", activityId: "A1", incidentType: "failedJob" },
    ] as never)

    const data = await buildInstanceDetailData(fakeClient, "engine-a", { processInstanceId: "p1" })

    expect(data.incidents).toEqual([
      expect.objectContaining({ id: "i1", activityId: "A1", activityName: null }),
    ])
  })

  // One rule (widget-shell `parseBpmnNames`): the Modeler
  // names the pool of a collaboration and writes a line break as `&#10;`.
  it("names a Modeler collaboration's process by its pool, the line break a space", async () => {
    mockedInstance.mockResolvedValueOnce({ id: "p1", definitionId: "K1:3:dep" })
    mockedBpmn.mockResolvedValueOnce({
      bpmn20Xml:
        '<definitions><collaboration id="C"><participant id="Pool" name="Miravelo -&#10;Bike Leasing" processRef="K1"/></collaboration><process id="K1"/></definitions>',
    })

    const data = await buildInstanceDetailData(fakeClient, "engine-a", { processInstanceId: "p1" })

    expect(data.processDefinitionName).toBe("Miravelo - Bike Leasing")
  })

  it("builds per-incident cockpit links when engine urls are supplied", async () => {
    mockedIncidents.mockResolvedValueOnce([
      { id: "i1", processInstanceId: "p1", incidentType: "failedJob" },
    ] as never)

    const data = await buildInstanceDetailData(
      fakeClient,
      "engine-a",
      { processInstanceId: "p1" },
      { baseUrl: "http://localhost:8080/engine-rest", provider: cibsevenProvider },
    )

    const [incident] = data.incidents
    expect(incident?.cockpitInstanceUrl).toContain("/process/K1/3/p1?tab=incidents")
    // The drill to the process takes the key the id names: no further read.
    expect(data.definitionKey).toBe("K1")
    expect(mockedDefinitions).not.toHaveBeenCalled()
    expect(sentThroughCore()).not.toHaveBeenCalled()
  })

  describe("the key of a bare generated definition id (the drill and the cockpit links)", () => {
    // A key over ~25 characters with UUID ids: the engine stores a bare id,
    // and a key parsed from it is that UUID (a cockpit route no key matches).
    const LONG_KEY = "customerOnboardingApprovalProcess"
    const UUID = "6f1c2a9e-0b7d-4c33-9a51-3d2e8f40b7aa"
    const URLS = { baseUrl: "http://localhost:8080/engine-rest", provider: cibsevenProvider }

    beforeEach(() => {
      mockedInstance.mockResolvedValue({ id: "p1", definitionId: UUID })
    })
    const withOneIncident = () =>
      mockedIncidents.mockResolvedValueOnce([
        { id: "i1", processInstanceId: "p1", incidentType: "failedJob" },
      ] as never)

    it("address the key that one definition's row resolves (ONE read, no statistics)", async () => {
      withOneIncident()
      mockedDefinitions.mockResolvedValueOnce([{ id: UUID, key: LONG_KEY, version: 1 }] as never)

      const data = await buildInstanceDetailData(
        fakeClient,
        "engine-a",
        { processInstanceId: "p1" },
        URLS,
      )

      const url = data.incidents[0]?.cockpitInstanceUrl
      expect(url).toContain(`/process/${LONG_KEY}/1/p1?tab=incidents`)
      expect(url).not.toContain(UUID)
      expect(data.definitionKey).toBe(LONG_KEY)
      expect(mockedDefinitions).toHaveBeenCalledTimes(1)
      expect(mockedDefinitions.mock.calls[0]?.[0]).toMatchObject({
        query: { processDefinitionIdIn: UUID, maxResults: 1 },
      })
      // An instance has one key: never the engine-wide statistics.
      expect(sentThroughCore()).not.toHaveBeenCalled()
    })

    it("are null when that read fails (enrichment), never the UUID as a key", async () => {
      withOneIncident()
      mockedDefinitions.mockRejectedValueOnce(new Error("boom"))

      const data = await buildInstanceDetailData(
        fakeClient,
        "engine-a",
        { processInstanceId: "p1" },
        URLS,
      )

      expect(data.incidents).toEqual([
        expect.objectContaining({ id: "i1", cockpitInstanceUrl: null }),
      ])
      // No drill to the process either: its key is unknown.
      expect(data.definitionKey).toBeNull()
    })

    it("resolve it for the drill to the process without incidents or engine urls too", async () => {
      mockedDefinitions.mockResolvedValueOnce([{ id: UUID, key: LONG_KEY, version: 1 }] as never)
      mockedBpmn.mockResolvedValueOnce({
        bpmn20Xml: `<definitions><process id="${LONG_KEY}" name="Customer onboarding"/></definitions>`,
      })

      const data = await buildInstanceDetailData(fakeClient, "engine-a", {
        processInstanceId: "p1",
      })

      expect(data.incidents).toEqual([])
      expect(data.definitionKey).toBe(LONG_KEY)
      // The resolved key also names the process from its diagram.
      expect(data.processDefinitionName).toBe("Customer onboarding")
      expect(mockedDefinitions).toHaveBeenCalledTimes(1)
      expect(sentThroughCore()).not.toHaveBeenCalled()
    })
  })

  it("leaves the cockpit link null without engine urls", async () => {
    mockedIncidents.mockResolvedValueOnce([{ id: "i1" }] as never)

    const data = await buildInstanceDetailData(fakeClient, "engine-a", {
      processInstanceId: "p1",
    })

    // Missing fields fall back rather than shipping undefined into the widget.
    expect(data.incidents).toEqual([
      expect.objectContaining({
        cockpitInstanceUrl: null,
        processInstanceId: "p1",
        incidentType: "unknown",
        incidentMessage: null,
        incidentTimestamp: "",
      }),
    ])
  })

  it("degrades to a null xml when the BPMN fetch fails", async () => {
    mockedBpmn.mockRejectedValueOnce(new Error("boom"))

    const data = await buildInstanceDetailData(fakeClient, "engine-a", {
      processInstanceId: "p1",
    })

    expect(data.diagramDefinitionId).toBeNull()
  })

  it("skips the BPMN fetch entirely when the instance carries no definition id", async () => {
    mockedInstance.mockResolvedValueOnce({ id: "p1" })

    const data = await buildInstanceDetailData(fakeClient, "engine-a", {
      processInstanceId: "p1",
    })

    expect(mockedBpmn).not.toHaveBeenCalled()
    expect(data.diagramDefinitionId).toBeNull()
  })

  it("attaches a form schema per open task; null (never 'no form') when one fails", async () => {
    mockedTasks.mockResolvedValueOnce([
      { id: "t1", taskDefinitionKey: "Task_1", processDefinitionId: "K1:3:dep" },
      { id: "t2", taskDefinitionKey: "Task_2", processDefinitionId: "K1:3:dep" },
    ] as never)
    mockedFormSchema
      .mockResolvedValueOnce({ taskId: "t1", fields: [{ id: "amount" }] } as never)
      .mockRejectedValueOnce(new Error("no form"))

    const data = await buildInstanceDetailData(fakeClient, "engine-a", {
      processInstanceId: "p1",
    })

    expect(data.openTasks).toHaveLength(2)
    expect(data.openTasks[0].formSchema).toMatchObject({ taskId: "t1" })
    expect(data.openTasks[1].formSchema).toBeNull()
  })

  it("leaves the open tasks' forms unknown (null) when the BPMN cannot be read", async () => {
    // A 403/5xx on the diagram is not "no BPMN": a <camunda:formData> form
    // could be hiding there, and an empty schema would offer the task
    // without it. The widget loads the form itself and shows that error.
    mockedBpmn.mockRejectedValueOnce(new Error("403 not authorized"))
    mockedTasks.mockResolvedValueOnce([
      { id: "t1", taskDefinitionKey: "Task_1", processDefinitionId: "K1:3:dep" },
    ] as never)

    const data = await buildInstanceDetailData(fakeClient, "engine-a", {
      processInstanceId: "p1",
    })

    expect(data.openTasks[0].formSchema).toBeNull()
    expect(mockedFormSchema).not.toHaveBeenCalled()
  })

  it("builds the forms from 'no BPMN' only when the instance names no definition", async () => {
    mockedInstance.mockResolvedValueOnce({ id: "p1" })
    mockedTasks.mockResolvedValueOnce([{ id: "t1", taskDefinitionKey: "Task_1" }] as never)

    const data = await buildInstanceDetailData(fakeClient, "engine-a", {
      processInstanceId: "p1",
    })

    expect(data.openTasks[0].formSchema).toEqual({ taskId: "t1", fields: [] })
    expect(mockedFormSchema).toHaveBeenCalledWith(fakeClient, "t1", {
      task: { id: "t1", taskDefinitionKey: "Task_1" },
      bpmnXml: null,
    })
  })

  it("reports the exact open incident and task totals from /count, not the capped lists", async () => {
    mockedIncidents.mockResolvedValueOnce([{ id: "i1", activityId: "A1" }] as never)
    mockedIncidentsCount.mockResolvedValueOnce({ count: 140 })
    mockedTasks.mockResolvedValueOnce([{ id: "t1" }] as never)
    mockedTasksCount.mockResolvedValueOnce({ count: 75 })
    mockedFormSchema.mockResolvedValue({ taskId: "t1", fields: [] })

    const data = await buildInstanceDetailData(fakeClient, "engine-a", {
      processInstanceId: "p1",
    })

    expect([data.incidents.length, data.incidentCount]).toEqual([1, 140])
    expect([data.openTasks.length, data.openTaskCount]).toEqual([1, 75])
    expect(mockedIncidentsCount.mock.calls[0]?.[0]?.query).toEqual({ processInstanceId: "p1" })
    expect(mockedTasksCount.mock.calls[0]?.[0]?.query).toEqual({ processInstanceId: "p1" })
  })

  it("fails (never '0 open incidents') when the incident read fails", async () => {
    mockedIncidents.mockRejectedValueOnce(new Error("503"))

    await expect(
      buildInstanceDetailData(fakeClient, "engine-a", { processInstanceId: "p1" }),
    ).rejects.toThrow("503")
  })
})
