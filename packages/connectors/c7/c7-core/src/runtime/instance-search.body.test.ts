import { DefinitionId, ElementId, InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, it } from "vitest"
import { fakePort, type Route } from "../testing/fake-port.js"
import { InstanceSearch } from "./instance-search.js"

/**
 * An element's filter over a multi-instance task (#838): APR-1's items wait at `Activity_Approve`,
 * APR-2's token waits only at its body (`Activity_Approve#multiInstanceBody`), whose job failed and
 * holds an open incident, as the engine's executions name them. The element's counts hold both
 * tokens (`ElementStatisticsReader`), so the instances waiting at the element are both: the
 * process screen's list and its counts, a board's counter and the migration panel's tokens.
 */

const VERSION = DefinitionId("approval:1:a")
const APPROVE = ElementId("Activity_Approve")
const BODY = "Activity_Approve#multiInstanceBody"

/** The running instances, newest first, each with the activity its executions wait at. */
const INSTANCES = [
  { id: "apr-2", waitsAt: BODY, incident: true, startTime: "2026-12-06T09:00:02.000+0000" },
  {
    id: "apr-1",
    waitsAt: "Activity_Approve",
    incident: false,
    startTime: "2026-12-06T09:00:01.000+0000",
  },
] as const

interface HistoryBody {
  readonly processInstanceIds?: readonly string[]
  readonly activityIdIn?: readonly string[]
}

/** The history's rows `body` finds: an execution of the instance waits at one of its activities. */
function matching(body: HistoryBody) {
  return INSTANCES.filter(
    ({ id, waitsAt }) =>
      (body.processInstanceIds?.includes(id) ?? true) &&
      (body.activityIdIn?.includes(waitsAt) ?? true),
  ).map(({ id, startTime }) => ({
    id,
    processDefinitionId: VERSION,
    processDefinitionKey: "approval",
    processDefinitionVersion: 1,
    state: "ACTIVE",
    startTime,
  }))
}

const WITH_INCIDENT: readonly string[] = INSTANCES.filter(({ incident }) => incident).map(
  ({ id }) => id,
)

/** The runtime's instances with an open incident: of the scope, or among the ids it is given. */
const withIncident: Route = (input) =>
  (input.query.processInstanceIds?.split(",") ?? WITH_INCIDENT)
    .filter((id) => WITH_INCIDENT.includes(id))
    .map((id) => ({ id, definitionId: VERSION }))

const search = new InstanceSearch(
  fakePort({
    getProcessInstances: withIncident,
    getProcessInstancesCount: () => ({ count: WITH_INCIDENT.length }),
    queryHistoricProcessInstances: (input) => matching(input.body as HistoryBody),
    queryHistoricProcessInstancesCount: (input) => ({
      count: matching(input.body as HistoryBody).length,
    }),
  }),
)

const atApprove = { definitionId: VERSION, lifecycle: "running", activeElementId: APPROVE } as const

describe("an element's filter over a token that waits only at the element's multi-instance body", () => {
  it("lists the instance beside the one whose items wait at the element, newest first", async () => {
    const page = await search.search(atApprove, { limit: 50 })

    expect(page.items.map(({ id, hasIncident }) => [id, hasIncident])).toStrictEqual([
      ["apr-2", true],
      ["apr-1", false],
    ])
  })

  it("counts both, the body's with its incident and the items' without one", async () => {
    expect(await search.count(atApprove)).toStrictEqual({ count: 2 })
    expect(await search.count({ ...atApprove, withIncident: true })).toStrictEqual({ count: 1 })
    expect(await search.count({ ...atApprove, withIncident: false })).toStrictEqual({ count: 1 })
  })

  it("finds it among the instances a migration moves, as the panel reads their tokens", async () => {
    const instanceIds = INSTANCES.map(({ id }) => InstanceId(id))

    const page = await search.search({ ...atApprove, instanceIds }, { limit: instanceIds.length })

    expect(page.items.map(({ id }) => id)).toStrictEqual(["apr-2", "apr-1"])
  })
})
