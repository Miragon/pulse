import {
  type EngineAnswer,
  type EngineReply,
  type LoopbackServer,
  type SentRequest,
  startC8Engine,
} from "../test/engine-goldens/fake-c8-cluster.js"
import {
  DEFINITION,
  ELEMENTS,
  elementsFor,
  FAILED_JOB_KEY,
  FAILED_ORDER_KEY,
  INCIDENT,
  INCIDENT_KEY,
  incidentsFor,
  instancesFor,
  jobsFor,
  missing,
  notFound,
  ORDER_DEFINITION_KEY,
  orderOf,
  pageOf,
  type Search,
  STATISTICS,
  TOPOLOGY,
  variablesFor,
  VERSION_STATISTICS,
  ZEEBE_ORDER,
} from "./c8-world.js"
import { tasksFor } from "./c8-tasks.js"

export {
  COUNTED_ENDED,
  FAILED_JOB_KEY,
  FAILED_ORDER_KEY,
  INCIDENT_KEY,
  LONG_ORDER_KEY,
  QUIET_ORDER_KEY,
  SPLIT_ORDER,
} from "./c8-world.js"

/**
 * The Camunda 8 cluster of the host simulation's Camunda 8 composition (global-setup.ts and
 * web/global-setup.ts): one loopback engine that is the cluster under `/v2` and, at Keycloak's
 * path, the token endpoint of its client credentials grant. It answers the reads a board and the
 * web app's screens make of a cluster on 8.9 (c8-world.ts: its world and its searches): the
 * version, the per-process and per-version statistics, the definitions and one definition's
 * diagram (a small Zeebe process with a service task and a Camunda user task, served as text as a
 * cluster sends it), the elements' statistics, the instance, element instance, incident, job, user
 * task (c8-tasks.ts), message subscription and variable searches, an instance and an incident by
 * their keys. Its token endpoint names the client in the token it grants: the cluster grants the
 * client `NO_TASK_GRANT_CLIENT` no READ_USER_TASK, so its task search lists none, as 8.10 filters
 * silently. It takes the two writes of a retry of its incident (#842 S6), its job's retries and the
 * incident's resolution, and reads them as before, as a cluster's search shows a write late. Every
 * request is recorded, so a scenario counts what the server asked for:
 * `GET /__control/requests` answers them as `METHOD target`, `DELETE` forgets them. Kept free of
 * the server graph, so the spec's workers never load it.
 */

const C8_TOKEN_PATH = "/realms/pulse/protocol/openid-connect/token"
const CONTROL_PATH = "/__control/requests"

/** The client a profile logs in as unless it names another: the cluster grants it every read. */
const HOST_CLIENT = "pulse-host-sim"
/** A client the cluster grants no READ_USER_TASK (c8-billing's): its task search lists none. */
export const NO_TASK_GRANT_CLIENT = "pulse-host-sim-no-tasks"
/** The token the cluster grants that client, which its task search knows it by. */
const NO_TASK_GRANT_TOKEN = "c8-host-sim-token-no-tasks"

const json = (body: unknown): EngineReply => ({ body })

/** A request as `METHOD target`, a variable's write (#842 S9) and a cancel (S8) with its body as sent. */
const lineOf = ({ method, target, body }: SentRequest) =>
  method === "PUT" || target.endsWith("/cancellation")
    ? `${method} ${target} ${body ?? ""}`
    : `${method} ${target}`

/** The client a token request names, in its form (`client_id`) or its Basic credentials. */
function clientOf({ authorization, body }: SentRequest): string | null {
  const basic = /^Basic\s+(\S+)$/i.exec(authorization ?? "")
  if (basic === null) return new URLSearchParams(body ?? "").get("client_id")
  const id = Buffer.from(basic[1], "base64").toString("utf8").split(":")[0]
  return decodeURIComponent(id.replace(/\+/g, " "))
}

/** The token the cluster grants the client `request` names. */
const tokenOf = (request: SentRequest): EngineReply =>
  json({
    access_token:
      clientOf(request) === NO_TASK_GRANT_CLIENT ? NO_TASK_GRANT_TOKEN : "c8-host-sim-token",
    token_type: "Bearer",
    expires_in: 300,
  })

const SEARCHES: Readonly<Record<string, (search: Search, request: SentRequest) => EngineReply>> = {
  "/v2/process-definitions/statistics/process-instances": (search) => pageOf(STATISTICS, search),
  "/v2/process-definitions/statistics/process-instances-by-version": (search) =>
    pageOf(search.filter?.processDefinitionId === "pulse-order" ? VERSION_STATISTICS : [], search),
  "/v2/process-definitions/search": (search) => {
    const id = search.filter?.processDefinitionId
    return pageOf(id === undefined || id === "pulse-order" ? [DEFINITION] : [], search)
  },
  "/v2/process-instances/search": instancesFor,
  "/v2/element-instances/search": elementsFor,
  "/v2/incidents/search": incidentsFor,
  "/v2/jobs/search": jobsFor,
  "/v2/user-tasks/search": (search, { authorization }) =>
    tasksFor(search, authorization !== `Bearer ${NO_TASK_GRANT_TOKEN}`),
  "/v2/message-subscriptions/search": (search) => pageOf([], search),
  "/v2/variables/search": variablesFor,
  [`/v2/process-definitions/${ORDER_DEFINITION_KEY}/statistics/element-instances`]: () =>
    json({ items: ELEMENTS }),
}

const READS: Readonly<Record<string, EngineReply>> = {
  "/v2/topology": json(TOPOLOGY),
  [`/v2/process-definitions/${ORDER_DEFINITION_KEY}`]: json(DEFINITION),
  [`/v2/process-definitions/${ORDER_DEFINITION_KEY}/xml`]: {
    raw: ZEEBE_ORDER,
    contentType: "text/xml;charset=UTF-8",
  },
  [`/v2/incidents/${INCIDENT_KEY}`]: json(INCIDENT),
}

/** A resource of a collection the cluster holds by key: an instance, an incident, a version. */
const RESOURCE =
  /^\/v2\/(?:process-instances|incidents|process-definitions|element-instances)\/\d+(?:\/xml)?$/

/** A read by its target: the world's answer, an order by its key, else what the cluster lacks. */
function readOf(target: string): EngineReply {
  const read = READS[target]
  if (read !== undefined) return read
  const order = orderOf(target.replace(/^\/v2\/process-instances\//, ""))
  if (target.startsWith("/v2/process-instances/") && order !== undefined) return json(order)
  return RESOURCE.test(target) ? missing(target) : notFound(target)
}

/**
 * The writes the cluster takes: a retry of the world's incident, the job's retries then its
 * resolution (#842 S6), a variable of its failed order (#842 S9) and that order's cancel (S8),
 * which it keeps as before, as a cluster's search shows a write late.
 */
const WRITES: ReadonlySet<string> = new Set([
  `PATCH /v2/jobs/${FAILED_JOB_KEY}`,
  `POST /v2/incidents/${INCIDENT_KEY}/resolution`,
  `PUT /v2/element-instances/${FAILED_ORDER_KEY}/variables`,
  `POST /v2/process-instances/${FAILED_ORDER_KEY}/cancellation`,
])

/** The cluster's answer to `request`, the token endpoint's to a token request. */
const clusterAnswer: EngineAnswer = (request) => {
  if (request.target === C8_TOKEN_PATH) return tokenOf(request)
  if (WRITES.has(`${request.method} ${request.target}`)) return { status: 204, raw: "" }
  const search = SEARCHES[request.target]
  if (request.method === "POST" && search !== undefined) {
    return search(JSON.parse(request.body ?? "{}") as Search, request)
  }
  return readOf(request.target)
}

export interface C8Engine {
  /** `http://127.0.0.1:<port>`: the REST root is `${origin}/v2`, the token endpoint below it. */
  readonly origin: string
  /**
   * A profile of this cluster: client credentials, the secret in `secretVariable`, the client
   * `clientId` (one the cluster grants every read unless it names another).
   */
  profile(
    secretVariable: string,
    extra?: Record<string, unknown>,
    clientId?: string,
  ): Record<string, unknown>
  close(): Promise<void>
}

/** Starts the cluster; its control answers and forgets what it was asked. */
export async function startC8HostEngine(): Promise<C8Engine> {
  const asked: SentRequest[] = []
  const answer: EngineAnswer = (request) => {
    if (request.target !== CONTROL_PATH) {
      asked.push(request)
      return clusterAnswer(request)
    }
    if (request.method === "DELETE") asked.length = 0
    return json(asked.map(lineOf))
  }
  const engine: LoopbackServer = await startC8Engine(answer)
  return {
    origin: engine.origin,
    profile: (secretVariable, extra = {}, clientId = HOST_CLIENT) => ({
      url: `${engine.origin}/v2`,
      flavor: "camunda8",
      auth: {
        type: "clientCredentials",
        tokenEndpoint: `${engine.origin}${C8_TOKEN_PATH}`,
        clientId,
        clientSecretEnv: secretVariable,
      },
      ...extra,
    }),
    close: () => engine.close(),
  }
}

/** What the cluster was asked since the last forget, as `METHOD target`; `forget` clears it. */
export async function c8Requests(control: string, forget = false): Promise<string[]> {
  const response = await fetch(`${control}${CONTROL_PATH}`, { method: forget ? "DELETE" : "GET" })
  return (await response.json()) as string[]
}
