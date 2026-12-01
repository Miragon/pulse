import type { ProcessScreenData } from "@miragon/pulse-screens"
import {
  createPageReader,
  playRecording,
  type ToolCaller,
  type ToolResult,
} from "@miragon/pulse-widget-shell/widgets"
import { describe, expect, it } from "vitest"
import { pageOf } from "../fixtures/fixture.ts"
import {
  countsPerElementRead,
  decorationsOf,
  elementIncidentsOf,
  FORMAT_VERSION,
  ownIncidentsOf,
  FormatVersionError,
  readScreen,
  readScreenDiagram,
  runningCountOf,
  runningOf,
  shownVersionOf,
  type ProcessScreen,
  type ScreenAnswer,
} from "../src/data/process-screen.ts"
import { VARIANT_TOOLS } from "../src/page.config.ts"
import { recordingOf } from "./recordings.ts"

/**
 * The process screen's reads and rules, the `camunda8` variant (src/data/process-screen.ts): the
 * two calls a load makes and what each section shows of the screen's form, pure, on a planted
 * form and on the variant's recording.
 */

/** The form the screen's types keep a part of: a `ProcessScreenData` is a `ProcessScreen`. */
const fromFormat = (form: ProcessScreenData): ProcessScreen => form

/** A process in two versions, the newest shown, an incident at one element and a copy at another. */
const SCREEN: ProcessScreen = fromFormat({
  engine: "c8",
  asOf: "2026-11-29T10:00:00.000Z",
  bpmnProcessId: "orders",
  selected: { id: "2", bpmnProcessId: "orders", version: 2 },
  versions: [
    { definition: { id: "2", bpmnProcessId: "orders", version: 2 }, running: 9, withIncident: 3 },
    { definition: { id: "1", bpmnProcessId: "orders", version: 1 }, running: 2, withIncident: 1 },
  ],
  badges: [
    { elementId: "Review", running: 6, incidents: 0, incidentsInCalledInstances: 0 },
    { elementId: "Charge", running: 0, incidents: 3, incidentsInCalledInstances: 0 },
    { elementId: "Ship", running: 1, incidents: 3, incidentsInCalledInstances: 2 },
  ],
  calls: [],
  notices: [
    {
      code: "olderVersionsRun",
      running: 2,
      withIncident: 1,
      show: { id: "1", bpmnProcessId: "orders", version: 1 },
    },
  ],
  unread: [],
})

/** A caller that answers each tool with `answers[tool]` and lists every call it took. */
function callerOf(answers: Record<string, unknown>) {
  const calls: { tool: string; args: Record<string, unknown> }[] = []
  const callTool: ToolCaller = (tool, args = {}) => {
    calls.push({ tool, args })
    return Promise.resolve({ structuredContent: answers[tool] } as ToolResult)
  }
  return { calls, reader: createPageReader(callTool) }
}

const answerOf = (data: ProcessScreen, formatVersion = FORMAT_VERSION): ScreenAnswer => ({
  screen: "process",
  formatVersion,
  data,
})

describe("the process screen's two calls", () => {
  it("reads the screen of the key, then the XML of the version it shows", async () => {
    const { calls, reader } = callerOf({
      engine_get_screen: answerOf(SCREEN),
      engine_get_process_definition_xml: { id: "2", bpmn20Xml: "<definitions/>" },
    })
    expect(await readScreenDiagram(reader, "orders")).toEqual({
      screen: SCREEN,
      xml: "<definitions/>",
    })
    expect(calls).toEqual([
      { tool: "engine_get_screen", args: { screen: "process", processDefinitionKey: "orders" } },
      { tool: "engine_get_process_definition_xml", args: { processDefinitionId: "2" } },
    ])
  })

  it("reads no XML where the screen shows no version, and says an engine without one", async () => {
    const none = callerOf({ engine_get_screen: answerOf({ ...SCREEN, selected: null }) })
    expect((await readScreenDiagram(none.reader, "orders")).xml).toBeNull()
    expect(none.calls.map(({ tool }) => tool)).toEqual(["engine_get_screen"])
    const withoutXml = callerOf({
      engine_get_screen: answerOf(SCREEN),
      engine_get_process_definition_xml: { id: "2", bpmn20Xml: null },
    })
    expect((await readScreenDiagram(withoutXml.reader, "orders")).xml).toBeNull()
  })

  it("fails loud on an XML answer without its field, never drawing no diagram", async () => {
    const { reader } = callerOf({
      engine_get_screen: answerOf(SCREEN),
      engine_get_process_definition_xml: { id: "2", xml: "<definitions/>" },
    })
    await expect(readScreenDiagram(reader, "orders")).rejects.toThrow(/without bpmn20Xml/)
  })

  it("refuses a form of another version, naming both", async () => {
    const { reader } = callerOf({ engine_get_screen: answerOf(SCREEN, FORMAT_VERSION + 1) })
    const failure = readScreen(reader, "orders")
    await expect(failure).rejects.toBeInstanceOf(FormatVersionError)
    await expect(failure).rejects.toThrow(
      `format version ${String(FORMAT_VERSION + 1)}, and this page reads version ${String(FORMAT_VERSION)}`,
    )
  })
})

describe("what the sections show of the screen", () => {
  it("shows the shown version's row, none where the screen shows none", () => {
    expect(shownVersionOf(SCREEN)).toEqual(SCREEN.versions[0])
    expect(shownVersionOf({ ...SCREEN, selected: null })).toBeUndefined()
  })

  it("decorates the diagram as the shared screens do: each count apart, a root incident outlined", () => {
    expect(decorationsOf(SCREEN)).toEqual([
      {
        elementId: "Review",
        counts: [{ kind: "running", count: 6, scope: "running" }],
        incident: false,
        call: null,
      },
      {
        elementId: "Charge",
        counts: [{ kind: "incidents", count: 3, scope: "withIncident" }],
        incident: true,
        call: null,
      },
      {
        elementId: "Ship",
        counts: [
          { kind: "incidents", count: 3, scope: "withIncident" },
          { kind: "incidentsInCalledInstances", count: 2, scope: "withIncident" },
          { kind: "running", count: 1, scope: "running" },
        ],
        incident: true,
        call: null,
      },
    ])
  })

  it("lists the elements with incidents, the most first, the copies apart", () => {
    const { own, called } = elementIncidentsOf(SCREEN)
    expect(own.map(({ elementId }) => elementId)).toEqual(["Charge", "Ship"])
    expect(called.map(({ elementId }) => elementId)).toEqual(["Ship"])
  })

  it("counts an element the engine left undivided as its incidents together, never a split", () => {
    const undivided = { incidentsInCalledInstances: null, undivided: true } as const
    const screen: ProcessScreen = {
      ...SCREEN,
      badges: [
        { ...undivided, elementId: "Ship", running: 1, incidents: 12_000 },
        { ...undivided, elementId: "Pack", running: 0, incidents: 12_003, ownIncidentsAtLeast: 3 },
      ],
    }
    const { own, called } = elementIncidentsOf(screen)
    const together = (count: number) => ({
      kind: "incidentsInCalledInstances",
      count,
      scope: "withIncident",
      undivided: true,
    })
    const running = (count: number) => ({ kind: "running", count, scope: "running", atLeast: true })

    expect(decorationsOf(screen)).toEqual([
      { elementId: "Ship", counts: [together(12_000), running(1)], incident: false, call: null },
      { elementId: "Pack", counts: [together(12_003), running(0)], incident: true, call: null },
    ])
    expect(own.map((badge) => [badge.elementId, ownIncidentsOf(badge)])).toEqual([
      ["Pack", { atLeast: 3 }],
      ["Ship", null],
    ])
    expect(called.map(({ elementId }) => elementId)).toEqual(["Pack", "Ship"])
    expect(runningOf(screen).map((badge) => [badge.elementId, runningCountOf(badge)])).toEqual([
      ["Ship", { atLeast: 1 }],
      ["Pack", { atLeast: 0 }],
    ])
    expect(SCREEN.badges.map(ownIncidentsOf)).toEqual([0, 3, 3])
    expect(SCREEN.badges.map(runningCountOf)).toEqual([6, 0, 1])
  })

  it("lists the elements where instances run, the most first", () => {
    expect(runningOf(SCREEN).map(({ elementId, running }) => [elementId, running])).toEqual([
      ["Review", 6],
      ["Ship", 1],
    ])
  })

  it("knows the counts per element read only where the server read the statistics", () => {
    expect(countsPerElementRead(SCREEN)).toBe(true)
    expect(countsPerElementRead({ ...SCREEN, unread: ["calledProcesses", "diagram"] })).toBe(true)
    expect(countsPerElementRead({ ...SCREEN, badges: [], unread: ["statistics"] })).toBe(false)
  })
})

const EXAMPLE = recordingOf("camunda8")

describe.runIf(EXAMPLE !== undefined)("the process screen's recording", () => {
  it("is read in two calls, the screen's form of version 1 and the shown version's XML", async () => {
    const fixture = EXAMPLE ?? expect.fail("no recording")
    const { callTool, now, timeZone } = playRecording(fixture, {
      tools: VARIANT_TOOLS.camunda8,
    })
    const calls: string[] = []
    const reader = createPageReader(
      (tool, args, options) => {
        calls.push(tool)
        return callTool(tool, args, options)
      },
      { now, timeZone },
    )
    const { screen, xml } = await readScreenDiagram(reader, pageOf(fixture))
    expect(calls).toEqual(["engine_get_screen", "engine_get_process_definition_xml"])
    expect(screen.bpmnProcessId).toBe(pageOf(fixture))
    expect(shownVersionOf(screen)).toBeDefined()
    expect(xml).toContain(`id="${pageOf(fixture)}"`)
  })
})
