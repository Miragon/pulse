import { readFileSync } from "node:fs"
import http from "node:http"
import type { AddressInfo } from "node:net"
import path from "node:path"
import { CHAIN_PREFIX, chainRoute } from "./chain-engine.js"
import { invoiceTaskRoute } from "./invoice-tasks.js"
import { createOrderInstance } from "./order-instance.js"
import { REALISTIC_PREFIX, realisticRoute } from "./realistic-engine.js"
import { TENANT_PREFIX, tenantRoute } from "./tenant-engine.js"

export interface StubEngine {
  /** `baseUrl` of the healthy engine (`…/engine-rest`). */
  baseUrl: string
  /** `baseUrl` of an engine that answers every request with a 503. */
  brokenBaseUrl: string
  /** `baseUrl` of an engine that refuses every login with a 401, as CIB seven's auth filter does. */
  loginRefusedBaseUrl: string
  /** `baseUrl` of an engine that denies the server's account every read with a 403. */
  accessDeniedBaseUrl: string
  /** `baseUrl` of the realistic engine (`realistic-engine.ts`): long names, 160 instances, 73 jobs. */
  realisticBaseUrl: string
  /**
   * `baseUrl` of the engine at history level NONE (`noHistoryRoute`): the stub's engine whose
   * history holds no instance, its runtime the running invoices.
   */
  noHistoryBaseUrl: string
  /**
   * `baseUrl` of the chain engine (`chain-engine.ts`): an instance that waits for the root incident
   * of the instance it called, as an engine recorded it, and an ended one.
   */
  chainBaseUrl: string
  /**
   * `baseUrl` of the tenant engine (`tenant-engine.ts`): a key deployed without a tenant and in
   * one, with jobs in each.
   */
  tenantBaseUrl: string
  /** Origin of the scenario control routes (see {@link startStubEngine}). */
  controlUrl: string
  close(): Promise<void>
}

interface ProcessDefinition {
  id: string
  name: string | null
  key: string
}

const DEFINITIONS = JSON.parse(
  readFileSync(path.join(import.meta.dirname, "fixtures", "process-definitions.json"), "utf8"),
) as ProcessDefinition[]

/** The one diagram the stub serves (key `invoice`), for the BPMN canvas scenario. */
const INVOICE_BPMN = readFileSync(
  path.join(import.meta.dirname, "fixtures", "invoice.bpmn"),
  "utf8",
)

/**
 * What runs at each element now (the process flow's "Running"): two instances wait at the
 * invoice's `approveInvoice`; the other definitions run nothing the stub draws.
 */
function activityStatistics(key: string): unknown[] {
  return key === "invoice"
    ? [{ id: "approveInvoice", instances: 2, failedJobs: 0, incidents: [] }]
    : []
}

/** The invoice instances started in the window ("Throughput"); no other definition started any. */
const INVOICE_STARTED = 12

/**
 * What those twelve instances passed (the process flow's "Throughput"): two still wait at
 * `approveInvoice`, eight were paid and two rejected.
 */
const INVOICE_HISTORY = [
  { id: "StartEvent_received", instances: 0, finished: 12, canceled: 0 },
  { id: "approveInvoice", instances: 2, finished: 10, canceled: 0 },
  { id: "Gateway_approved", instances: 0, finished: 10, canceled: 0 },
  { id: "EndEvent_paid", instances: 0, finished: 8, canceled: 0 },
  { id: "EndEvent_rejected", instances: 0, finished: 2, canceled: 0 },
]

const isInvoice = (key: string | null, id: string | null) =>
  key === "invoice" || DEFINITIONS.some((d) => d.id === id && d.key === "invoice")

/**
 * The history reads of "Throughput": the cohort counts per key or version, and a version's
 * history statistics. Any other history count (the overview's 24 h) falls through to 0.
 */
function historyResource(url: URL): { status: number; body: unknown } | null {
  const { pathname, searchParams } = url
  const key = searchParams.get("processDefinitionKey")
  const id = searchParams.get("processDefinitionId")
  if (pathname === "/engine-rest/history/process-instance/count" && (key ?? id)) {
    return { status: 200, body: { count: isInvoice(key, id) ? INVOICE_STARTED : 0 } }
  }
  const match = /^\/engine-rest\/history\/process-definition\/([^/]+)\/statistics$/.exec(pathname)
  if (!match) return null
  return { status: 200, body: isInvoice(null, decodeURIComponent(match[1])) ? INVOICE_HISTORY : [] }
}

/** `/process-definition/{id}/{xml|statistics}` of a fixture definition, or null. */
function definitionResource(pathname: string): { status: number; body: unknown } | null {
  const match = /^\/engine-rest\/process-definition\/([^/]+)\/(xml|statistics)$/.exec(pathname)
  if (!match) return null
  const id = decodeURIComponent(match[1])
  const definition = DEFINITIONS.find((d) => d.id === id)
  if (!definition) return { status: 404, body: { type: "RestException", message: `No ${id}` } }
  if (match[2] === "statistics") return { status: 200, body: activityStatistics(definition.key) }
  // The other definitions have no diagram here: their names stay the engine's (enrichment).
  if (definition.key !== "invoice") {
    return { status: 404, body: { type: "RestException", message: `No diagram for ${id}` } }
  }
  return { status: 200, body: { id, bpmn20Xml: INVOICE_BPMN } }
}

/**
 * Per-definition statistics: distinct instance counts (2, 1, 0 in the fixture's order, 3 in
 * all, as `/process-instance/count` says), so the overview's issue-then-instances order is
 * the fixture's; no failed job and no incident.
 */
function definitionStatistics() {
  return DEFINITIONS.map((definition, i) => ({
    id: definition.id,
    instances: DEFINITIONS.length - 1 - i,
    failedJobs: 0,
    incidents: [],
    definition,
  }))
}

/**
 * The overview's engine-wide reads: statistics, the open incidents (none) and the counts; the
 * cross-engine landscape's backlog counts the external tasks (none).
 */
function overviewResource(pathname: string): { status: number; body: unknown } | null {
  switch (pathname) {
    // What the engine is: a board's engine strip names its product.
    case "/engine-rest/telemetry/data":
      return { status: 200, body: { product: { name: "CIB seven", version: "2.2.0" } } }
    case "/engine-rest/process-definition/statistics":
      return { status: 200, body: definitionStatistics() }
    case "/engine-rest/incident":
      return { status: 200, body: [] }
    case "/engine-rest/incident/count":
    case "/engine-rest/history/process-instance/count":
    case "/engine-rest/external-task/count":
      return { status: 200, body: { count: 0 } }
    case "/engine-rest/process-instance/count":
      return { status: 200, body: { count: 3 } }
    default:
      return null
  }
}

/** The invoice version every stub instance and job runs on. */
const INVOICE_V3 = "invoice:3:7f1c2a9e-2f4b-11f1-9c7e-0242ac120004"

/** The one instance the stub serves whole (the instance view): it waits at `approveInvoice`. */
const INVOICE_INSTANCE = "pi-invoice-42"

/**
 * Its two open incidents: one at an element the diagram names (`approveInvoice`), one at an
 * element the diagram does not hold (`chargeCard`, the stub jobs' element), named by its id.
 * Only reads scoped to this instance or naming one by its id see them (the incident view: the
 * incident, then its failed job); the engine-wide reads stay empty.
 */
function invoiceIncident(id: string, activityId: string, incidentMessage: string) {
  return {
    id,
    processDefinitionId: INVOICE_V3,
    processInstanceId: INVOICE_INSTANCE,
    executionId: INVOICE_INSTANCE,
    activityId,
    failedActivityId: activityId,
    incidentType: "failedJob",
    incidentMessage,
    incidentTimestamp: "2026-10-10T08:00:00.000+0000",
    configuration: `job-${id}`,
    causeIncidentId: id,
    rootCauseIncidentId: id,
  }
}

const INVOICE_INSTANCE_INCIDENTS = [
  invoiceIncident("inc-approve", "approveInvoice", "Approver lookup failed"),
  invoiceIncident("inc-charge", "chargeCard", "Card declined"),
]

/**
 * The incident view's reads of one of {@link INVOICE_INSTANCE_INCIDENTS}: the incident by its id
 * and the failed job its configuration names (no retries left); null for every other request.
 */
function invoiceIncidentResource(url: URL): { status: number; body: unknown } | null {
  const byId = /^\/engine-rest\/incident\/([^/]+)$/.exec(url.pathname)
  const incident = byId
    ? INVOICE_INSTANCE_INCIDENTS.find((one) => one.id === decodeURIComponent(byId[1]))
    : undefined
  if (incident) return { status: 200, body: incident }
  const jobId = url.pathname === "/engine-rest/job" ? url.searchParams.get("jobId") : null
  const failed = INVOICE_INSTANCE_INCIDENTS.find((one) => one.configuration === jobId)
  if (!failed) return null
  return {
    status: 200,
    body: [
      {
        ...failedJob(failed.configuration, INVOICE_INSTANCE, failed.incidentMessage),
        failedActivityId: failed.activityId,
      },
    ],
  }
}

/** The instance view's reads of {@link INVOICE_INSTANCE}, or null. */
function instanceResource(url: URL): { status: number; body: unknown } | null {
  const { pathname, searchParams } = url
  const base = `/engine-rest/process-instance/${INVOICE_INSTANCE}`
  const scoped = searchParams.get("processInstanceId") === INVOICE_INSTANCE
  switch (true) {
    case pathname === base:
      return {
        status: 200,
        body: {
          id: INVOICE_INSTANCE,
          definitionId: INVOICE_V3,
          businessKey: "INV-2026-0042",
          suspended: false,
          ended: false,
        },
      }
    case pathname === `${base}/activity-instances`:
      return {
        status: 200,
        body: {
          id: INVOICE_INSTANCE,
          activityId: "invoice",
          activityName: "Invoice Receipt",
          activityType: "processDefinition",
          childActivityInstances: [
            {
              id: "approveInvoice:ai-1",
              activityId: "approveInvoice",
              activityName: "Approve Invoice",
              activityType: "userTask",
              childActivityInstances: [],
              childTransitionInstances: [],
            },
          ],
          childTransitionInstances: [],
        },
      }
    case pathname === `${base}/variables`:
      return { status: 200, body: { amount: { type: "Double", value: 129.9, valueInfo: {} } } }
    case scoped && pathname === "/engine-rest/incident":
      return { status: 200, body: INVOICE_INSTANCE_INCIDENTS }
    case scoped && pathname === "/engine-rest/incident/count":
      return { status: 200, body: { count: INVOICE_INSTANCE_INCIDENTS.length } }
    case scoped && pathname === "/engine-rest/task":
      return { status: 200, body: [] }
    case scoped && pathname === "/engine-rest/task/count":
      return { status: 200, body: { count: 0 } }
    default:
      return null
  }
}

/** The two invoice instances a board's list shows: the one the instance view serves, and one more. */
function historicInvoice(id: string, businessKey: string, startTime: string) {
  return {
    id,
    processDefinitionId: INVOICE_V3,
    processDefinitionKey: "invoice",
    processDefinitionName: "Invoice Receipt",
    processDefinitionVersion: 3,
    businessKey,
    startTime,
    state: "ACTIVE",
  }
}

const RUNNING_INVOICES = [
  historicInvoice(INVOICE_INSTANCE, "INV-2026-0042", "2026-10-10T07:30:00.000+0000"),
  historicInvoice("pi-invoice-43", "INV-2026-0043", "2026-10-10T07:45:00.000+0000"),
]

/** An ended invoice of order ORD-7003, which the search finds beside the cluster's running order. */
const ENDED_INVOICE = {
  ...historicInvoice("pi-invoice-7003", "ORD-7003", "2026-10-09T07:30:00.000+0000"),
  endTime: "2026-10-09T08:10:00.000+0000",
  state: "COMPLETED",
}

/** Every instance the history holds, which the search finds by its id or its business key. */
const HISTORY = [...RUNNING_INVOICES, ENDED_INVOICE]

/**
 * The search's reads (the web app's `engine_screen_find_data`): the history's instances with a
 * given id or business key (POST, the filter in the body), and the history's count over every
 * instance (3), which the search holds against the running instances the statistics count (3), so
 * the stub's history misses none. Null for every other request.
 */
function searchRoute(
  method: string,
  url: URL,
  body: unknown,
): { status: number; body: unknown } | null {
  if (method !== "POST" || !url.pathname.startsWith("/engine-rest/history/process-instance")) {
    return null
  }
  const filter: Record<string, unknown> = Object.fromEntries(
    Object.entries((body ?? {}) as Record<string, unknown>).filter(([key]) => key !== "sorting"),
  )
  const keys = Object.keys(filter)
  if (url.pathname === "/engine-rest/history/process-instance/count" && keys.length === 0) {
    return { status: 200, body: { count: HISTORY.length } }
  }
  if (url.pathname !== "/engine-rest/history/process-instance" || keys.length !== 1) return null
  const { processInstanceBusinessKey: key, processInstanceIds: ids } = filter
  if (typeof key === "string") {
    return { status: 200, body: HISTORY.filter(({ businessKey }) => businessKey === key) }
  }
  return Array.isArray(ids)
    ? { status: 200, body: HISTORY.filter(({ id }) => ids.includes(id)) }
    : null
}

/** The path of the stub's engine at history level NONE, before its REST root. */
const NO_HISTORY_PREFIX = "/no-history"

/**
 * The engine at history level NONE (`/no-history/engine-rest`, test:web's `noHistory` deployment):
 * the stub's engine whose history holds no instance (its count 0, its searches empty), so the web
 * app's search finds the running invoices in the runtime alone, by their id or their business key
 * (`GET /process-instance`, every one a root without an incident), and the ended invoice of ORD-7003
 * nowhere. Null for every other request, which the stub answers as its healthy engine does.
 */
function noHistoryRoute(method: string, url: URL): { status: number; body: unknown } | null {
  if (method === "POST" && url.pathname === "/engine-rest/history/process-instance/count") {
    return { status: 200, body: { count: 0 } }
  }
  if (method === "POST" && url.pathname === "/engine-rest/history/process-instance") {
    return { status: 200, body: [] }
  }
  const query = url.searchParams
  if (method !== "GET" || url.pathname !== "/engine-rest/process-instance") return null
  if (query.has("withIncident") || query.has("subProcessInstance")) return null
  const key = query.get("businessKey")
  const ids = query.get("processInstanceIds")?.split(",")
  if (key === null && ids === undefined) return null
  const rows = RUNNING_INVOICES.filter((invoice) =>
    key === null ? ids?.includes(invoice.id) === true : invoice.businessKey === key,
  )
  return {
    status: 200,
    body: rows.map(({ id, processDefinitionId, businessKey }) => ({
      id,
      definitionId: processDefinitionId,
      businessKey,
      suspended: false,
    })),
  }
}

/**
 * A board's reads beyond the overview's (fixtures/boards): the history's running invoices (POST,
 * the filter in the body) and their count, both waiting at `approveInvoice` as the process
 * statistics say, and the runtime's instances with an incident, none engine-wide as the stub's
 * other engine-wide reads say. Null for every other request, so no other view reads them.
 */
function boardRoute(
  method: string,
  url: URL,
  body: unknown,
): { status: number; body: unknown } | null {
  const filter = (body ?? {}) as { processDefinitionKey?: unknown; activityIdIn?: unknown }
  const invoices = filter.processDefinitionKey === "invoice"
  if (method === "POST" && url.pathname === "/engine-rest/history/process-instance/count") {
    return { status: 200, body: { count: invoices ? RUNNING_INVOICES.length : 0 } }
  }
  if (method === "POST" && url.pathname === "/engine-rest/history/process-instance") {
    return { status: 200, body: invoices ? RUNNING_INVOICES : [] }
  }
  const withIncident = url.searchParams.get("withIncident") === "true"
  if (method === "GET" && url.pathname === "/engine-rest/process-instance" && withIncident) {
    return { status: 200, body: [] }
  }
  return null
}

function filterDefinitions(query: URLSearchParams): ProcessDefinition[] {
  const key = query.get("key")
  return DEFINITIONS.filter((d) => !key || d.key === key)
}

function route(url: URL): { status: number; body: unknown } {
  const { pathname, searchParams } = url
  if (pathname.startsWith("/broken/")) {
    return {
      status: 503,
      body: { type: "ProcessEngineException", message: "Engine is shutting down" },
    }
  }
  // The engine runs and answers, but not to these credentials: a 401 without a body.
  if (pathname.startsWith("/login-refused/")) return { status: 401, body: undefined }
  // The engine takes the login but denies the account the read: a 403 with the engine's own body.
  if (pathname.startsWith("/access-denied/")) {
    return {
      status: 403,
      body: {
        type: "AuthorizationException",
        message: "The user with id 'viewer' does not have 'READ' permission on resource '*'.",
      },
    }
  }
  if (pathname === "/engine-rest/process-definition/count") {
    return { status: 200, body: { count: filterDefinitions(searchParams).length } }
  }
  if (pathname === "/engine-rest/process-definition") {
    const first = Number(searchParams.get("firstResult") ?? 0)
    const max = Number(searchParams.get("maxResults") ?? DEFINITIONS.length)
    return { status: 200, body: filterDefinitions(searchParams).slice(first, first + max) }
  }
  const resource =
    instanceResource(url) ??
    invoiceIncidentResource(url) ??
    historyResource(url) ??
    overviewResource(pathname) ??
    definitionResource(pathname)
  if (resource) return resource
  // Unmapped on purpose (and logged): a widget that starts needing another
  // endpoint shows its error state instead of rendering made-up data.
  console.warn(`[host-sim] stub engine: no fixture for ${pathname}`)
  return {
    status: 404,
    body: {
      type: "InvalidRequestException",
      message: `host-sim stub engine has no fixture for ${pathname}`,
    },
  }
}

interface StubJob {
  id: string
  processInstanceId: string
  processDefinitionKey: string
  processDefinitionId: string
  failedActivityId: string
  retries: number
  exceptionMessage: string
  dueDate: null
  suspended: boolean
  priority: number
  createTime: string
}

/** A failed job (no retries left) of the invoice fixture. */
function failedJob(id: string, processInstanceId: string, exceptionMessage: string): StubJob {
  return {
    id,
    processInstanceId,
    processDefinitionKey: "invoice",
    processDefinitionId: INVOICE_V3,
    failedActivityId: "chargeCard",
    retries: 0,
    exceptionMessage,
    dueDate: null,
    suspended: false,
    priority: 0,
    createTime: "2026-10-10T08:00:00.000+0000",
  }
}

/**
 * The stub's jobs. `job-1` is the write scenario's (`write-refresh.spec.ts`):
 * failed until a retry lands, the one stateful corner of the stub's engine
 * data (the search holds are scenario control), owned by that one scenario.
 * The others are never written: the row menu scenario opens the menu of
 * `job-2`'s row with another row under it. Sixteen, so a 600 px budget shows
 * some of them ("k of 16") under the compact cockpit's 28 px rows, its row actions
 * included, and 800 px all. `job-5`'s message is longer than the error column's
 * 10rem floor, so a narrow card cuts it (and opens it as a disclosure); the
 * others fit it whole.
 */
function stubJobs(): Map<string, StubJob> {
  return new Map(
    [
      failedJob("job-1", "pi-1", "Card declined"),
      failedJob("job-2", "pi-2", "Card expired"),
      failedJob("job-3", "pi-3", "Billing address unknown"),
      failedJob("job-4", "pi-4", "Insufficient funds"),
      failedJob("job-5", "pi-5", "Issuer unavailable, try again later"),
      failedJob("job-6", "pi-6", "Limit exceeded"),
      failedJob("job-7", "pi-7", "Card blocked"),
      failedJob("job-8", "pi-8", "Currency not supported"),
      failedJob("job-9", "pi-9", "Gateway timeout"),
      failedJob("job-10", "pi-10", "Fraud check failed"),
      failedJob("job-11", "pi-11", "Security code mismatch"),
      failedJob("job-12", "pi-12", "Account closed"),
      failedJob("job-13", "pi-13", "Risk score too high"),
      failedJob("job-14", "pi-14", "Bank holiday"),
      failedJob("job-15", "pi-15", "Invalid IBAN"),
      failedJob("job-16", "pi-16", "Duplicate payment"),
    ].map((job) => [job.id, job]),
  )
}

/**
 * `/job` reads, the count (GET, query) and the panel's query (POST, its
 * filter in the body), and the retries write; null for every other request.
 * The jobs are active and due now: an executable count takes those with
 * retries left, and none is suspended or due later (the landscape's backlog).
 */
function jobRoute(
  method: string,
  url: URL,
  body: unknown,
  jobs: Map<string, StubJob>,
): { status: number; body: unknown } | null {
  const { pathname, searchParams } = url
  const failedOnly =
    searchParams.get("noRetriesLeft") === "true" ||
    (body as { noRetriesLeft?: unknown } | undefined)?.noRetriesLeft === true
  const executableOnly = searchParams.get("executable") === "true"
  const none = searchParams.get("suspended") === "true" || searchParams.has("dueDates")
  const listed = () =>
    [...jobs.values()].filter(
      (j) => !none && (!failedOnly || j.retries === 0) && (!executableOnly || j.retries > 0),
    )
  if (method === "GET" && pathname === "/engine-rest/job/count") {
    return { status: 200, body: { count: listed().length } }
  }
  if (method === "POST" && pathname === "/engine-rest/job") return { status: 200, body: listed() }
  const retries = /^\/engine-rest\/job\/([^/]+)\/retries$/.exec(pathname)
  const job = retries ? jobs.get(decodeURIComponent(retries[1])) : undefined
  if (method === "PUT" && job) {
    job.retries = Number((body as { retries?: unknown } | undefined)?.retries ?? 0)
    return { status: 204, body: undefined }
  }
  return null
}

async function readText(req: http.IncomingMessage): Promise<string> {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString("utf8")
}

/**
 * What a request searches for, without the `%` wildcards and lower-cased ("" = none): an
 * instance search's business key (`orQueries[0]`, or at the top level, where "With incident"
 * sends it: c7-core's `searchedInstances`), or a control route's `term`.
 */
function searchTerm(url: URL, body: unknown): string {
  const search = body as
    { businessKeyLike?: unknown; orQueries?: Array<{ businessKeyLike?: unknown }> } | undefined
  const businessKeyLike = search?.orQueries?.[0]?.businessKeyLike ?? search?.businessKeyLike
  const term =
    url.searchParams.get("term") ?? (typeof businessKeyLike === "string" ? businessKeyLike : "")
  return term.replaceAll("%", "").toLowerCase()
}

/**
 * Per-term holds on the engine's answers to a search (see
 * {@link startStubEngine}). Counted: a term stays held until EVERY scenario
 * that held it has released it, so two runs of one scenario in parallel
 * (`--repeat-each`) never release each other's in-flight state early.
 */
function createSearchHolds() {
  const held = new Map<string, { holders: number; waiting: Array<() => void> }>()
  return {
    hold(term: string): void {
      const entry = held.get(term) ?? { holders: 0, waiting: [] }
      entry.holders += 1
      held.set(term, entry)
    },
    /** Drops one hold; the last one answers the waiting requests. Returns how many it answered. */
    release(term: string): number {
      const entry = held.get(term)
      if (!entry) return 0
      entry.holders -= 1
      if (entry.holders > 0) return 0
      held.delete(term)
      for (const answer of entry.waiting) answer()
      return entry.waiting.length
    },
    /** How many requests for `term` wait for its release. */
    waiting(term: string): number {
      return held.get(term)?.waiting.length ?? 0
    },
    /** Answers now or, while `term` is held, once it is released. */
    answer(term: string, send: () => void): void {
      const entry = term === "" ? undefined : held.get(term)
      if (entry) entry.waiting.push(send)
      else send()
    },
  }
}

/**
 * A CIB seven REST stand-in for the host simulation: the real cockpit tool runs
 * against it through the real server, so the view renders the payload the
 * server ACTUALLY builds (view envelope, data shape, engine id) from a fixed
 * engine response (`fixtures/process-definitions.json` with their statistics,
 * no open incident, the `invoice` diagram `fixtures/invoice.bpmn` with two instances at
 * `approveInvoice`, each with its open task there (`invoice-tasks.ts`), twelve started in the last
 * 30 days in its history, sixteen failed jobs, and
 * one invoice instance with two open incidents that only its own reads and a read by an
 * incident's id see, one more whose variable and task the forms write, `order-instance.ts`, and
 * the reads of a board over it, `boardRoute`).
 * The broken base URL turns any tool into a genuine `isError` result: an
 * engine 503 through the server's own error mapping.
 *
 * Scenario control, so an in-flight state is observable without a timing
 * window: `POST /__control/hold?term=<term>` makes every request that
 * searches for `<term>` (its business-key search without the `%` wildcards,
 * case insensitive) wait; `POST /__control/release?term=<term>` drops that
 * hold, and the last release answers the waiting ones and lets later ones
 * through; `GET /__control/waiting?term=<term>` says how many wait. Holds are
 * per term, so scenarios searching for other terms never wait on each other.
 * `GET /__control/writes` gives what the forms wrote to the order instance
 * (`order-instance.ts`), each body as the engine got it.
 */
export async function startStubEngine(): Promise<StubEngine> {
  const jobs = stubJobs()
  const holds = createSearchHolds()
  const order = createOrderInstance(INVOICE_V3)
  const server = http.createServer((req, res) => {
    void readText(req).then((text) => {
      const requestBody = text ? (JSON.parse(text) as unknown) : undefined
      const asked = new URL(req.url ?? "/", "http://stub")
      const noHistory = asked.pathname.startsWith(`${NO_HISTORY_PREFIX}/`)
      const url = noHistory
        ? new URL(`${asked.pathname.slice(NO_HISTORY_PREFIX.length)}${asked.search}`, "http://stub")
        : asked
      const send = (status: number, body: unknown, contentType = "application/json") => {
        res.writeHead(status, { "content-type": contentType })
        if (body === undefined) res.end()
        else
          res.end(
            typeof body === "string" && contentType !== "application/json"
              ? body
              : JSON.stringify(body),
          )
      }
      const term = searchTerm(url, requestBody)
      if (req.method === "POST" && url.pathname === "/__control/hold") {
        holds.hold(term)
        send(200, { held: term })
      } else if (req.method === "POST" && url.pathname === "/__control/release") {
        send(200, { released: holds.release(term) })
      } else if (req.method === "GET" && url.pathname === "/__control/waiting") {
        send(200, { waiting: holds.waiting(term) })
      } else if (req.method === "GET" && url.pathname === "/__control/writes") {
        send(200, order.writes())
      } else {
        const method = req.method ?? "GET"
        const reply: { status: number; body: unknown; contentType?: string } =
          (noHistory ? noHistoryRoute(method, url) : null) ??
          order.route(method, url, text) ??
          chainRoute(method, url, requestBody) ??
          tenantRoute(method, url, requestBody) ??
          realisticRoute(method, url, requestBody) ??
          jobRoute(method, url, requestBody, jobs) ??
          searchRoute(method, url, requestBody) ??
          boardRoute(method, url, requestBody) ??
          invoiceTaskRoute(method, url) ??
          route(url)
        holds.answer(term, () => send(reply.status, reply.body, reply.contentType))
      }
    })
  })
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const { port } = server.address() as AddressInfo
  const origin = `http://127.0.0.1:${port}`
  return {
    baseUrl: `${origin}/engine-rest`,
    brokenBaseUrl: `${origin}/broken/engine-rest`,
    loginRefusedBaseUrl: `${origin}/login-refused/engine-rest`,
    accessDeniedBaseUrl: `${origin}/access-denied/engine-rest`,
    realisticBaseUrl: `${origin}${REALISTIC_PREFIX}/engine-rest`,
    chainBaseUrl: `${origin}${CHAIN_PREFIX}/engine-rest`,
    tenantBaseUrl: `${origin}${TENANT_PREFIX}/engine-rest`,
    noHistoryBaseUrl: `${origin}${NO_HISTORY_PREFIX}/engine-rest`,
    controlUrl: origin,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections()
        server.close((err) => (err ? reject(err) : resolve()))
      }),
  }
}
