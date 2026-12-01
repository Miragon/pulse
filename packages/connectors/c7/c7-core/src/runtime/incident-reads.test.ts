import { ElementId, IncidentId, RuntimeError } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { fakeFailure, fakePort, type Route } from "../testing/fake-port.js"
import {
  incidentsOf,
  ORDER_1,
  ROOT,
  rootIncident,
  searchOver,
  secondsBefore,
} from "../testing/incident-search.test-support.js"
import { DefinitionReader } from "./definition-reader.js"
import { IncidentReader } from "./incident-reader.js"

const COPY = { ...rootIncident("inc-copy"), rootCauseIncidentId: "inc-called" }
const OUTSIDE = {
  ...rootIncident("inc-batch"),
  activityId: undefined,
  processInstanceId: undefined,
}

/** `count` root incidents raised a second apart, newest first, every third a copy before it. */
function rowsWithCopies(count: number): object[] {
  return Array.from({ length: count }, (_, index) => [
    ...(index % 3 === 0
      ? [{ ...COPY, id: `copy-${index}`, incidentTimestamp: secondsBefore(index) }]
      : []),
    rootIncident(`inc-${index}`, secondsBefore(index)),
  ]).flat()
}

function readerOver(getIncident: Route | undefined) {
  const port = fakePort({
    ...(getIncident === undefined ? {} : { getIncident }),
    getProcessDefinitions: () => [ORDER_1],
  })
  return { port, reader: new IncidentReader(port, new DefinitionReader(port)) }
}

describe("IncidentSearch.count", () => {
  it("counts what the search lists, never a copy or an incident outside any process", async () => {
    const { search } = searchOver(incidentsOf([COPY, ROOT, OUTSIDE, rootIncident("inc-2")]))

    expect(await search.count({})).toStrictEqual({ count: 2 })
  })

  it("asks for nothing more than one window where the filter finds none", async () => {
    const { port, search } = searchOver(incidentsOf([]))

    expect(await search.count({ type: "failedExternalTask" })).toStrictEqual({ count: 0 })
    expect(port.calls.map((call) => call.input.query.incidentType)).toStrictEqual([
      "failedExternalTask",
    ])
  })

  it("walks pages of 500, reading each version once for the whole walk", async () => {
    const { port, search } = searchOver(incidentsOf(rowsWithCopies(1200)))

    expect(await search.count({})).toStrictEqual({ count: 1200 })
    const versionReads = port.calls.filter((call) => call.operationId === "getProcessDefinitions")
    expect(versionReads).toHaveLength(1)
  })

  it("counts an element's incidents and its body's", async () => {
    const body = `${ROOT.activityId}#multiInstanceBody`
    const { search } = searchOver((input) =>
      input.query.activityId === body
        ? [{ ...rootIncident("inc-body"), activityId: body }]
        : [ROOT],
    )

    expect(await search.count({ elementId: ElementId(ROOT.activityId) })).toStrictEqual({
      count: 2,
    })
  })

  it("stops after 10 pages of 500, a lower bound of what it counted", async () => {
    const { search } = searchOver(incidentsOf(rowsWithCopies(5001)))

    expect(await search.count({})).toStrictEqual({ count: 5000, atLeast: true })
  })
})

describe("IncidentReader.read", () => {
  it("is the incident the search lists while it is open", async () => {
    const { search } = searchOver(incidentsOf([ROOT]))
    const { port, reader } = readerOver(() => ROOT)

    const [listed] = (await search.search({}, { limit: 1 })).items

    expect(await reader.read(IncidentId("inc-1"))).toStrictEqual(listed)
    expect(port.calls.map((call) => call.operationId)).toStrictEqual([
      "getIncident",
      "getProcessDefinitions",
    ])
  })

  it.each([
    ["a call activity's copy of an incident in a called instance", COPY],
    ["an incident outside any process", OUTSIDE],
    [
      "an incident of a version the engine does not list",
      { ...ROOT, processDefinitionId: "x:9:z" },
    ],
  ])("is undefined for %s", async (_what, answer) => {
    const { reader } = readerOver(() => answer)

    expect(await reader.read(IncidentId(answer.id))).toBeUndefined()
  })

  it.each([
    ["resolved or gone", 404, "InvalidRequestException"],
    ["gone meanwhile", 500, "NullValueException"],
  ])("is undefined for an incident %s, reading no version", async (_what, status, type) => {
    const { port, reader } = readerOver(() => {
      throw fakeFailure(status, type)
    })

    expect(await reader.read(IncidentId("inc-1"))).toBeUndefined()
    expect(port.calls.map((call) => call.operationId)).toStrictEqual(["getIncident"])
  })

  it("asks nothing for an id no engine assigns", async () => {
    const { port, reader } = readerOver(undefined)

    expect(await reader.read(IncidentId("inc/1"))).toBeUndefined()
    expect(port.calls).toStrictEqual([])
  })

  it("fails on any other failure and on an answer it cannot use", async () => {
    const failing = readerOver(() => {
      throw fakeFailure(500, "ProcessEngineException")
    })
    await expect(failing.reader.read(IncidentId("inc-1"))).rejects.toThrow(
      "HTTP 500 ProcessEngineException",
    )
    const unusable = readerOver(() => ({ ...ROOT, incidentTimestamp: undefined }))
    const error = await unusable.reader.read(IncidentId("inc-1")).catch((cause: unknown) => cause)
    expect(error).toBeInstanceOf(RuntimeError)
  })
})
