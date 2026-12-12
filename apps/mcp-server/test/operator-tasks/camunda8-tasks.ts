import { expect } from "vitest"
import { MediumCluster, PART } from "../engine-goldens/medium-c8-world.js"
import { type Data, type Form, matching, saying } from "./facts.js"
import { LARGEST_CAUSE_C8 } from "./largest-cause.js"
import type { Answer, OperatorTask, Step } from "./replay.js"

/**
 * The operator tasks on a Camunda 8 cluster: the medium cluster of the request-count golden
 * (medium-c8-world.ts), `c8`, the default, beside a Camunda 7 engine, `shop`, under the goldens'
 * clock. payment's outage holds past 10,000 open incidents, more than the cluster counts, and the
 * order n=6 of process-28's latest version has its charge failed. The first tasks read what a
 * cluster serves today. One task per slice of #841 that gives the model a cluster read (M1, M3 to
 * M6, U6) asks what its tool answers once it serves a cluster: it fails today, as score.json
 * expects, and its slice flips it.
 */

export const CLUSTER = new MediumCluster({ keys: 30, outage: true })

/** The board the fleet task reads: the cluster and the Camunda 7 engine beside it. */
export const FLEET_BOARD = {
  schemaVersion: 1,
  title: "Fleet",
  engines: ["c8", "shop"],
  rows: [{ row: [{ widget: "incidentSummary", props: { groupBy: "process" } }] }],
}

/** Order n=6 of process-28's latest version: running, its charge failed for good. */
export const FAILED = { version: CLUSTER.versionsOf("process-28")[0], n: 6, ended: false }
const ORDER = CLUSTER.keyOf(FAILED)
const INCIDENT = CLUSTER.keyOf(FAILED, PART.incident)
const CARD_DECLINED = "Card declined: insufficient funds"
const OUTAGE = "card gateway unreachable"
const MAIL_REFUSED = "Unhandled error event MAIL_REFUSED"

/** The open incidents of process-28's versions whose mail the gateway refused, in the world. */
const REFUSED_MAILS = CLUSTER.versionsOf("process-28")
  .flatMap((version) => CLUSTER.incidents(version, (fact) => fact.state === "notifyFailed"))
  .reduce((sum, segment) => sum + segment.count, 0)

type Incidents = Form<{ rows: Data[]; next: string | null; totals: Data | null }>

/** A screen of a kind #841 adds (M6, U6): its rows in the contract's read model's names. */
type Listed = Form<{ engine: string; rows: Data[] }> & { readonly screen: string }

/** Where the rows' incidents are and of which type, each once: `charge/JOB_NO_RETRIES`. */
const kindsOf = (rows: readonly Data[]) => [
  ...new Set(rows.map(({ elementId, type }) => `${String(elementId)}/${String(type)}`)),
]

const health: OperatorTask = {
  id: "camunda8/cluster-health",
  asks: "Is the cluster healthy, and what hurts it most?",
  steps: [
    {
      tool: "engine_status",
      args: {},
      answers: ({ json }) => {
        const status = json as { engine: Data; status: string; findings: Data[] }
        expect(status.engine.id).toBe("c8")
        expect(status.status).toBe("critical")
        // Past what a cluster counts, the total is a lower bound, and says so.
        expect(status.findings[0].message).toMatch(/^at least \d+ open root incidents/)
        expect(status.findings.map(({ message }) => message).join("\n")).toContain(
          `incidents at payment/charge: StatusRuntimeException: UNAVAILABLE: ${OUTAGE}`,
        )
      },
    },
  ],
}

/** A first page of payment's incidents: each one a charge out of retries, the outage's. */
const outageRows = ({ json }: Answer) => {
  const { rows, next } = (json as Incidents).data
  expect(rows).toHaveLength(50)
  expect(kindsOf(rows)).toEqual(["charge/JOB_NO_RETRIES"])
  expect(String(rows[0].message)).toContain(OUTAGE)
  return { next, seen: rows.map(({ id }) => id) }
}

const outageIncidents: OperatorTask = {
  id: "camunda8/outage-incidents",
  asks: "Which incidents does the payment outage hold?",
  steps: [
    {
      tool: "engine_get_screen",
      args: { screen: "incidents", processDefinitionKey: "payment" },
      answers: outageRows,
    },
    {
      tool: "engine_get_screen",
      args: ({ next }) => ({ screen: "incidents", processDefinitionKey: "payment", after: next }),
      answers: ({ json }, { seen }) => {
        const { rows } = (json as Incidents).data
        expect(rows.length).toBeGreaterThan(0)
        expect(rows.filter(({ id }) => (seen as unknown[]).includes(id))).toEqual([])
      },
    },
  ],
}

const wherePaymentStops: OperatorTask = {
  id: "camunda8/where-payment-stops",
  asks: "Where in payment do the instances stop, and does the engine screen count them alike?",
  steps: [
    {
      tool: "engine_activity_counts",
      args: { processDefinitionKey: "payment" },
      answers: ({ json }) => {
        const { activities } = json as { activities: Data[] }
        const charge = activities.find(({ activityId }) => activityId === "charge")!
        // Counted whole past the cluster's 10,000, from the statistics, never a capped search.
        expect(charge.incidents).toBeGreaterThan(10_000)
        // A service task holds no user task: none, counted without a read (#841 U3).
        expect(charge.openTasks).toBe(0)
        return { atCharge: charge.incidents }
      },
    },
    {
      tool: "engine_get_screen",
      args: { screen: "engine" },
      answers: ({ json }, { atCharge }) => {
        const { processes } = (json as Form<{ processes: Data[] }>).data
        const payment = processes.find(({ bpmnProcessId }) => bpmnProcessId === "payment")
        expect(payment).toMatchObject({ withIncident: atCharge, incidentsAtLeast: true })
      },
    },
  ],
}

const paymentInNumbers: OperatorTask = {
  id: "camunda8/payment-in-numbers",
  asks: "How did payment run over the last two weeks?",
  steps: [
    {
      tool: "engine_process_stats",
      args: { processDefinitionKey: "payment", bucket: "day" },
      answers: ({ json }) => {
        const stats = json as { now: Data; history: Data; buckets: Data[] }
        expect(stats.now).toMatchObject({ incidents: 10_000, incidentsAtLeast: true })
        // Its charges out of retries past what the cluster counts: a lower bound (#841 J5).
        expect(stats.now).toMatchObject({ failedJobs: 10_000, failedJobsAtLeast: true })
        // Its instances wait at no user task: none open, counted (#841 U4).
        expect(stats.now.openTasks).toBe(0)
        // What a cluster does not count is unknown, never 0.
        expect(stats.history.timeToLiveDays).toBeNull()
        expect(stats.buckets).toHaveLength(14)
      },
    },
  ],
}

const fleetBoard: OperatorTask = {
  id: "camunda8/fleet-board",
  asks: "How is the fleet doing, the cluster beside the Camunda 7 engine?",
  steps: [
    {
      tool: "engine_get_board",
      args: { board: "fleet" },
      answers: ({ json }) => {
        const { engines } = (json as Form<{ engines: Data[] }>).data
        expect(engines.map(({ name, state, product }) => [name, state, product])).toEqual([
          ["c8", "ready", "Camunda 8"],
          ["shop", "ready", "CIB seven"],
        ])
        return { totals: engines[0].totals }
      },
    },
    {
      tool: "engine_get_screen",
      args: { screen: "engine", engine: "c8" },
      answers: ({ json }, { totals }) => {
        const { processes } = (json as Form<{ processes: Data[] }>).data
        const running = processes.reduce((sum, { running: count }) => sum + Number(count), 0)
        expect(running).toBe((totals as Data).running)
      },
    },
  ],
}

const orderByKey: OperatorTask = {
  id: "camunda8/order-by-key",
  asks: `What is wrong with order ${ORDER}?`,
  steps: [
    {
      tool: "engine_get_screen",
      args: { screen: "find", text: ORDER },
      answers: matching({ data: { hits: [{ id: ORDER, state: "running", hasIncident: true }] } }),
    },
    {
      tool: "engine_get_screen",
      args: { screen: "instance", processInstanceId: ORDER },
      answers: ({ json }) => {
        const { headline, incidents } = (json as Form<{ headline: Data; incidents: Data[] }>).data
        expect(headline).toMatchObject({ code: "incident", elementId: "charge" })
        expect(incidents).toMatchObject([{ message: CARD_DECLINED, retriesLeft: 0 }])
      },
    },
  ],
}

const refusedList: OperatorTask = {
  id: "camunda8/refused-incident-list",
  asks: "List the cluster's open incidents.",
  steps: [
    {
      tool: "engine_list_incidents",
      args: {},
      refused: "[ENGINE_DIALECT_NOT_SERVED]",
      answers: ({ text, sent }) => {
        expect(text).toContain("engine_get_screen")
        expect(sent).toEqual([])
      },
    },
    {
      tool: "engine_get_screen",
      args: { screen: "incidents" },
      answers: ({ json }) => {
        const { totals } = (json as Incidents).data
        expect(totals).toMatchObject({ incidentsAtLeast: true })
      },
    },
  ],
}

/**
 * A slot's one step: its tool, its arguments and the facts of its question that its answer holds
 * once the tool serves a cluster, each a fact a tool that answers anything else fails. M6's and
 * U6's forms are their slices' own: their facts name the rows in the contract's read model
 * (`JobSummary`, `OpenTask`), and a slice whose form names them otherwise renames them and keeps
 * the facts when it flips the task.
 */
const slot = (id: string, at: string, asks: string, step: Step): OperatorTask => ({
  id: `camunda8/${id}`,
  asks,
  slot: at,
  steps: [step],
})

const SLOTS = [
  // M1 serves it: the order runs, stopped at its charge, whose job ran out of retries on the card's
  // decline, the incident that holds it there; read as the instance screen reads it, nothing again.
  slot("inspect-an-order", "M1", `What happened to order ${ORDER}?`, {
    tool: "engine_inspect_process_instance",
    args: { processInstanceId: ORDER },
    answers: ({ json, sent }) => {
      expect(json).toMatchObject({
        id: ORDER,
        businessKey: `bk-${ORDER}`,
        definition: { key: "process-28", id: CLUSTER.definitionKeyOf(FAILED.version) },
        state: "ACTIVE",
        waitingAt: [{ activityId: "charge", kind: "workerTask", retries: 0, incidentId: INCIDENT }],
        incidents: [
          { id: INCIDENT, type: "JOB_NO_RETRIES", activityId: "charge", message: CARD_DECLINED },
        ],
        children: [],
      })
      expect(sent.map(({ operation }) => operation)).not.toContain("GET /v2/incidents/{key}")
    },
  }),
  // M3 serves it: the order's own variables, no type on a cluster, each value parsed from its
  // JSON, so the amount is the number 106, read from the instance's scope by its key.
  slot("order-variables", "M3", `Which amount does order ${ORDER} carry?`, {
    tool: "engine_get_process_instance_variables",
    args: { processInstanceId: ORDER },
    answers: ({ json, sent }) => {
      expect(json).toMatchObject({
        orderId: { value: `bk-${ORDER}`, type: null },
        amount: { value: 106, type: null },
      })
      const scope = sent.find(({ operation }) => operation === "POST /v2/variables/search")
      expect(scope?.asked).toContain("filter.scopeKey")
    },
  }),
  slot("incident-ticket", "M4", `Draft a ticket for the incident of order ${ORDER}.`, {
    tool: "engine_format_incident_issue",
    args: { incidentId: CLUSTER.keyOf(FAILED, PART.incident) },
    answers: saying(CARD_DECLINED, "process-28"),
  }),
  // process-28 holds failed charges and refused mails: narrowed to the mails (#841 M5), the rows
  // are every refused mail of its versions and theirs alone, each the gateway's refusal, on one
  // page without the processes' counts, and the filter reached the cluster, so a screen that drops
  // it fails these facts.
  slot("refused-mails", "M5", "Which of process-28's incidents are mails the gateway refused?", {
    tool: "engine_get_screen",
    args: {
      screen: "incidents",
      processDefinitionKey: "process-28",
      activityId: "notify",
      incidentType: "UNHANDLED_ERROR_EVENT",
    },
    answers: ({ json, sent }) => {
      const { rows, next, totals } = (json as Incidents).data
      expect(rows).toHaveLength(REFUSED_MAILS)
      expect({ next, totals }).toEqual({ next: null, totals: null })
      expect(kindsOf(rows)).toEqual(["notify/UNHANDLED_ERROR_EVENT"])
      expect(new Set(rows.map(({ message }) => message))).toEqual(new Set([MAIL_REFUSED]))
      expect(new Set(rows.map(({ definition }) => (definition as Data).bpmnProcessId))).toEqual(
        new Set(["process-28"]),
      )
      const searches = sent.filter(({ operation }) => operation === "POST /v2/incidents/search")
      expect(searches.map(({ asked }) => asked)).toContainEqual(
        expect.arrayContaining(["filter.elementId", "filter.errorType"]),
      )
    },
  }),
  // payment's outage holds more jobs out of retries than the cluster counts: the list of those
  // alone, every row out of retries, the outage's charges among them, and its count a lower bound.
  slot("jobs-without-retries", "M6", "Which jobs of the cluster ran out of retries?", {
    tool: "engine_get_screen",
    args: { screen: "jobs", failedOnly: true },
    answers: ({ json }) => {
      const { screen, data } = json as Listed & Form<{ segment: string; counts: Data }>
      expect({ screen, engine: data.engine }).toEqual({ screen: "jobs", engine: "c8" })
      expect(data.segment).toBe("withoutRetries")
      expect(data.counts.withoutRetries).toBe(10_000)
      expect(data.counts.atLeast).toContain("withoutRetries")
      // Out of retries, every one, the failed charges of payment's outage among them.
      expect(data.rows).toHaveLength(50)
      expect(data.rows.filter(({ retriesLeft }) => retriesLeft !== 0)).toEqual([])
      expect(data.rows.map(({ elementId }) => elementId)).toContain("charge")
    },
  }),
  // Every instance in review waits on its review, the cluster's one user task, more of them than
  // the cluster counts: a first page of them, the oldest first, and their count a lower bound.
  slot("waiting-user-tasks", "U6", "Which user tasks wait on the cluster?", {
    tool: "engine_get_screen",
    args: { screen: "tasks" },
    answers: ({ json }) => {
      const { screen, data } = json as Listed & Form<{ totals: Data; next: string | null }>
      expect({ screen, engine: data.engine }).toEqual({ screen: "tasks", engine: "c8" })
      expect(data.totals).toEqual({ openTasks: 10_000, openTasksAtLeast: true })
      expect(data.rows).toHaveLength(50)
      expect(data.next).not.toBeNull()
      expect([...new Set(data.rows.map(({ elementId }) => elementId))]).toEqual(["review"])
      const created = data.rows.map(({ createdAt }) => String(createdAt))
      expect([...created].sort()).toEqual(created)
    },
  }),
]

export const CAMUNDA_8_TASKS: readonly OperatorTask[] = [
  health,
  outageIncidents,
  wherePaymentStops,
  paymentInNumbers,
  fleetBoard,
  orderByKey,
  refusedList,
  ...SLOTS,
  LARGEST_CAUSE_C8,
]
