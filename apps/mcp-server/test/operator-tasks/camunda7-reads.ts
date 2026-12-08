import { expect } from "vitest"
import { instanceIdOf, MediumWorld } from "../engine-goldens/medium-world.js"
import { type Data, type Form, type List, saying, sentOnce } from "./facts.js"
import { LARGEST_CAUSE_C7 } from "./largest-cause.js"
import type { OperatorTask } from "./replay.js"

/**
 * The operator tasks that read Camunda 7 engines: two CIB seven engines of the medium world
 * (medium-world.ts), `prod-1` the default with 31 processes, `prod-2` with 25, under the goldens'
 * clock (2026-10-09 14:00 UTC). On `prod-1`, process-28 runs in 19 versions; on its latest the
 * order n=6 has its charge failed for good, n=3 waits at its review and n=9 at its mail, whose
 * worker failed. Each task's numbers are the world's, and where two tools count one thing, a step
 * holds the second to the first.
 */

export const ENGINES = {
  "prod-1": new MediumWorld({ keys: 30 }),
  "prod-2": new MediumWorld({ keys: 24 }),
}

/** The board the fleet task reads: both engines' counts and their incidents by process. */
export const FLEET_BOARD = {
  schemaVersion: 1,
  title: "Fleet",
  engines: Object.keys(ENGINES),
  rows: [{ row: [{ widget: "incidentSummary", props: { groupBy: "process" } }] }],
}

export const PROCESS = "process-28"
export const [LATEST, PREVIOUS] = ENGINES["prod-1"].versionsOf(PROCESS)
export const businessKeyOf = (n: number) => `bk-${instanceIdOf(LATEST, n)}`
export const FAILED_CHARGE = businessKeyOf(6)
const ROOT_CAUSE = "PaymentRefusedException: insufficient funds"

const health: OperatorTask = {
  id: "camunda7/engine-health",
  asks: "Is our default engine healthy, and what hurts it most?",
  steps: [
    {
      tool: "engine_list_engines",
      args: {},
      answers: ({ json }) => {
        const { engines, defaultEngineId } = json as { engines: Data[]; defaultEngineId: string }
        expect(engines.map(({ id, dialect }) => [id, dialect])).toEqual([
          ["prod-1", "c7"],
          ["prod-2", "c7"],
        ])
        return { engine: defaultEngineId }
      },
    },
    {
      tool: "engine_status",
      args: ({ engine }) => ({ engine }),
      answers: ({ json }) => {
        const status = json as { status: string; findings: Data[]; rootIncidentsTotal: number }
        expect(status.status).toBe("critical")
        expect(status.findings.map(({ code }) => code)).toEqual(
          expect.arrayContaining(["INCIDENTS_CRITICAL", "JOBS_OVERDUE", "NO_WORKER"]),
        )
        expect(status.findings[0].message).toMatch(
          new RegExp(`^${status.rootIncidentsTotal} open root incidents, \\d+ of them failedJob`),
        )
      },
    },
  ],
}

/** A day before the clock, as an operator's model writes it, and as the engine reads it. */
const YESTERDAY = { asked: "2026-10-08T14:00:00Z", sent: "2026-10-08T14:00:00.000+0000" }

const failingSinceYesterday: OperatorTask = {
  id: "camunda7/failing-since-yesterday",
  asks: `Why is ${PROCESS} failing since yesterday?`,
  steps: [
    {
      tool: "engine_status",
      args: { processDefinitionKeyIn: [PROCESS] },
      answers: ({ json }) => {
        const { incidents } = json as { incidents: Data[] }
        expect(incidents[0]).toMatchObject({ activityId: "charge", rootCause: ROOT_CAUSE })
        return { failedCharges: incidents[0].count }
      },
    },
    {
      tool: "engine_list_incidents",
      args: {
        processDefinitionKey: PROCESS,
        activityId: "charge",
        incidentTimestampAfter: YESTERDAY.asked,
        sortBy: "incidentTimestamp",
        sortOrder: "desc",
      },
      answers: ({ json, sent }, { failedCharges }) => {
        const { items, totalCount } = json as List
        const where = items.map(({ processDefinitionId: id, activityId }) =>
          [String(id).split(":")[0], activityId].join("/"),
        )
        expect([...new Set(where)]).toEqual([`${PROCESS}/charge`])
        expect(items.every(({ incidentTimestamp: at }) => String(at) > YESTERDAY.sent)).toBe(true)
        expect(totalCount).toBeGreaterThan(0)
        expect(totalCount).toBeLessThan(failedCharges as number)
        expect(sentOnce(sent, "GET /incident").query?.incidentTimestampAfter).toBe(YESTERDAY.sent)
        return { jobId: items[0].configuration }
      },
    },
    {
      tool: "engine_get_job_stacktrace",
      args: ({ jobId }) => ({ jobId }),
      answers: saying(`Caused by: com.example.payment.${ROOT_CAUSE}`),
    },
  ],
}

const orderByBusinessKey: OperatorTask = {
  id: "camunda7/order-by-business-key",
  asks: `What happened to order ${FAILED_CHARGE}?`,
  steps: [
    {
      tool: "engine_inspect_process_instance",
      args: { businessKey: FAILED_CHARGE },
      answers: ({ json }) => {
        const inspected = json as { id: string; waitingAt: Data[]; incidents: Data[] }
        expect(inspected.waitingAt).toMatchObject([{ activityId: "charge", retries: 0 }])
        expect(inspected.incidents).toMatchObject([{ type: "failedJob", rootCause: ROOT_CAUSE }])
        return { id: inspected.id, incident: inspected.incidents[0].id }
      },
    },
    {
      tool: "engine_get_screen",
      args: ({ id }) => ({ screen: "instance", processInstanceId: id }),
      answers: ({ json }, { incident }) => {
        const { incidents } = (json as Form<{ incidents: Array<{ rootIncident: Data }> }>).data
        expect(incidents.map(({ rootIncident }) => rootIncident.id)).toEqual([incident])
      },
    },
  ],
}

const whereInstancesStop: OperatorTask = {
  id: "camunda7/where-instances-stop",
  asks: `Where do the instances of ${PROCESS} stop, and does the status count them alike?`,
  steps: [
    {
      tool: "engine_activity_counts",
      args: { processDefinitionKey: PROCESS },
      answers: ({ json }) => {
        const { activities } = json as { activities: Data[] }
        const at = (id: string) => activities.find(({ activityId }) => activityId === id)!
        expect(at("review")).toMatchObject({ openTasks: at("review").running, incidents: 0 })
        expect(at("callBilling").incidents).toBe(0)
        return {
          charge: at("charge").incidents,
          called: at("callBilling").incidentsInCalledInstances,
        }
      },
    },
    {
      tool: "engine_status",
      args: { processDefinitionKeyIn: [PROCESS] },
      answers: ({ json }, { charge, called }) => {
        const status = json as { incidents: Data[]; propagated: number }
        expect(status.incidents[0]).toMatchObject({ activityId: "charge", count: charge })
        expect(status.propagated).toBe(called)
      },
    },
  ],
}

/** Yesterday's day, as the model asks for it. */
const DAY = { after: "2026-10-08T00:00:00Z", before: "2026-10-09T00:00:00Z" }

const yesterdayInNumbers: OperatorTask = {
  id: "camunda7/yesterday-in-numbers",
  asks: `How many orders of ${PROCESS} started and ended yesterday, and does the history agree?`,
  steps: [
    {
      tool: "engine_process_stats",
      args: { processDefinitionKey: PROCESS, bucket: "day", from: DAY.after, to: DAY.before },
      answers: ({ json }) => {
        const { buckets } = json as { buckets: Data[] }
        expect(buckets).toMatchObject([
          { start: "2026-10-08T00:00:00.000Z", end: "2026-10-09T00:00:00.000Z" },
        ])
        return { started: buckets[0].started, ended: buckets[0].ended }
      },
    },
    {
      tool: "engine_query_historic_process_instances",
      args: { processDefinitionKey: PROCESS, startedAfter: DAY.after, startedBefore: DAY.before },
      answers: ({ json, sent }, { started }) => {
        expect((json as List).totalCount).toBe(started)
        expect(sentOnce(sent, "GET /history/process-instance").query).toMatchObject({
          startedAfter: "2026-10-08T00:00:00.000+0000",
        })
      },
    },
    {
      tool: "engine_query_historic_process_instances",
      args: { processDefinitionKey: PROCESS, finishedAfter: DAY.after, finishedBefore: DAY.before },
      answers: ({ json }, { ended }) => {
        expect((json as List).totalCount).toBe(ended)
      },
    },
  ],
}

/** An engine's count of a board, by the sum over the processes of its engine screen. */
const summed = (processes: Data[], key: string) =>
  processes.reduce((sum, row) => sum + Number(row[key]), 0)

const fleetBoard: OperatorTask = {
  id: "camunda7/fleet-board",
  asks: "How is the fleet doing, and do the board's numbers match each engine's?",
  steps: [
    {
      tool: "engine_get_board",
      args: { board: "fleet" },
      answers: ({ json }) => {
        const { engines } = (json as Form<{ engines: Data[] }>).data
        expect(engines.map(({ name, state }) => [name, state])).toEqual([
          ["prod-1", "ready"],
          ["prod-2", "ready"],
        ])
        return { totals: engines[1].totals }
      },
    },
    {
      tool: "engine_get_screen",
      args: { screen: "engine", engine: "prod-2" },
      answers: ({ json }, { totals }) => {
        const { processes } = (json as Form<{ processes: Data[] }>).data
        expect({
          running: summed(processes, "running"),
          withIncident: summed(processes, "withIncident"),
        }).toEqual(totals)
      },
    },
  ],
}

export const CAMUNDA_7_READS = [
  health,
  failingSinceYesterday,
  orderByBusinessKey,
  whereInstancesStop,
  yesterdayInNumbers,
  fleetBoard,
  LARGEST_CAUSE_C7,
]
