import { DefinitionId, ElementId, InstanceId } from "@miragon/pulse-engine-core"
import { describe, expect, test } from "vitest"
import { runtimeOver } from "./support/fake-engine.js"
import { engineFailure, jsonAnswer, REST_URL } from "./support/fake-engine-rest.js"

const VERSION = "pulse-status-approval:1:a"
const APPROVE_EACH = ElementId("Activity_ApproveEach")

const RUNNING_NEWEST_FIRST_BY_WAITING_ACTIVITY = [
  { id: "apr-2", waitsAt: "Activity_ApproveEach#multiInstanceBody", incident: true },
  { id: "apr-1", waitsAt: "Activity_ApproveEach", incident: false },
] as const

const WITH_INCIDENT: readonly string[] = RUNNING_NEWEST_FIRST_BY_WAITING_ACTIVITY.filter(
  ({ incident }) => incident,
).map(({ id }) => id)

interface HistoryBody {
  readonly processInstanceIds?: readonly string[]
  readonly activityIdIn?: readonly string[]
}

function historyRowsWaitingAtAskedActivities(body: HistoryBody) {
  return RUNNING_NEWEST_FIRST_BY_WAITING_ACTIVITY.filter(
    ({ id, waitsAt }) =>
      (body.processInstanceIds?.includes(id) ?? true) &&
      (body.activityIdIn?.includes(waitsAt) ?? true),
  ).map(({ id }, index) => ({
    id,
    processDefinitionId: VERSION,
    processDefinitionKey: "pulse-status-approval",
    processDefinitionVersion: 1,
    state: "ACTIVE",
    startTime: `2026-12-06T09:00:0${String(2 - index)}.000+0000`,
  }))
}

const engineNamingEachTokenByItsActivity: typeof fetch = async (input, init) => {
  const request = new Request(input, init)
  const url = new URL(request.url)
  const route = `${request.method} ${url.pathname.replace(new URL(REST_URL).pathname, "")}`
  const listed = url.searchParams.get("processInstanceIds")?.split(",") ?? WITH_INCIDENT
  const flagged = listed.filter((id) => WITH_INCIDENT.includes(id))
  switch (route) {
    case "POST /history/process-instance":
      return jsonAnswer(historyRowsWaitingAtAskedActivities((await request.json()) as HistoryBody))
    case "POST /history/process-instance/count": {
      const body = (await request.json()) as HistoryBody
      return jsonAnswer({ count: historyRowsWaitingAtAskedActivities(body).length })
    }
    case "GET /process-instance":
      return jsonAnswer(flagged.map((id) => ({ id, definitionId: VERSION })))
    case "GET /process-instance/count":
      return jsonAnswer({ count: flagged.length })
    default:
      return engineFailure(404, "NotFoundException", `no fake route for ${route}`)
  }
}

const runtime = runtimeOver({ send: engineNamingEachTokenByItsActivity, requests: [] })

const atApproveEach = {
  definitionId: DefinitionId(VERSION),
  lifecycle: "running",
  activeElementId: APPROVE_EACH,
} as const

describe("the C7 adapter's element filter over a token that waits only at the multi-instance body (#838)", () => {
  test("lists and counts it beside the instance whose items wait at the element, as the badge counts both", async () => {
    const page = await runtime.searchInstances(atApproveEach, { limit: 50 })

    expect(page.items.map(({ id, hasIncident }) => [id, hasIncident])).toEqual([
      ["apr-2", true],
      ["apr-1", false],
    ])
    expect(await runtime.countInstances(atApproveEach)).toEqual({ count: 2 })
    expect(await runtime.countInstances({ ...atApproveEach, withIncident: true })).toEqual({
      count: 1,
    })
  })

  test("finds it among a migration's instances, as the migration panel reads the element's tokens", async () => {
    const instanceIds = RUNNING_NEWEST_FIRST_BY_WAITING_ACTIVITY.map(({ id }) => InstanceId(id))

    const page = await runtime.searchInstances(
      { ...atApproveEach, instanceIds },
      { limit: instanceIds.length },
    )

    expect(page.items.map(({ id }) => id)).toEqual(["apr-2", "apr-1"])
  })
})
