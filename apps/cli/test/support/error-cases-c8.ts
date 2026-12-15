/**
 * The error-path cases of the CLI's Camunda 8 goldens (src/cli/goldens/error-paths-c8.golden.test.ts)
 * and the cluster answers that make them: a copy of the C8 adapter's case file
 * (packages/connectors/c8/c8-adapter/test/goldens/error-cases.ts) below this header, its case list,
 * the cases of Camunda 8 alone and every answer. Apps share no code, so each surface keeps its copy,
 * and scripts/error-path-goldens.test.mjs holds the copies equal, so a change to one changes the
 * others in the same commit. The answers are explained in the C8 adapter's goldens README
 * (packages/connectors/c8/c8-adapter/test/__golden__/error-paths/README.md).
 */

import { clusterWorld, INSTANCE_KEY, problemOf, topologyOf } from "./c8-cluster-world.js"
import type { EngineAnswer, EngineReply, SentRequest } from "./c8-loopback.js"

export const ERROR_PATH_CASES = [
  "redirect",
  "unauthorized-none",
  "unauthorized-basic",
  "unauthorized-bearer",
  "unauthorized-passthrough",
  "wrong-rest-root",
  "missing-resource",
  "engine-text-echoes-secret-basic",
  "engine-text-echoes-secret-bearer",
  "deadline-exceeded",
  "unreachable",
  "tls-failure",
  "dns-failure",
  "too-large-response",
  "basic-password-euro",
  "path-value-dot",
  "double-slash-root",
  "token-line-break-inside",
  "token-line-break-trailing",
  "integer-beyond-2-53",
] as const

export type ErrorPathCase = (typeof ERROR_PATH_CASES)[number]

export const CAMUNDA_8_CASES = [
  "token-endpoint-refusal",
  "token-endpoint-rate-limit",
  "unauthorized-renewed",
  "unauthorized-after-the-one-retry",
  "version-below-the-floor",
  "url-of-operate",
  "no-secondary-storage",
  "statistics-past-10000-rows",
  "write-forbidden",
  "write-conflict",
  "write-backpressure",
  "write-timeout",
  "write-read-only",
] as const

export type Camunda8Case = (typeof CAMUNDA_8_CASES)[number]

export const TOKEN_PATH = "/realms/pulse/protocol/openid-connect/token"

const LOGIN_PAGE =
  "https://sso.example.com/realms/ops/protocol/openid-connect/auth?client_id=camunda&state=4711"

export const redirectToLogin: EngineAnswer = () => ({
  status: 302,
  raw: "",
  headers: { Location: LOGIN_PAGE },
})

export const unauthorizedWithoutLogin: EngineAnswer = (request) =>
  problemOf(
    401,
    "Unauthorized",
    "An Authentication object was not found in the SecurityContext",
    request.target,
  )

export const unauthorizedBasic: EngineAnswer = (request) => ({
  ...problemOf(401, "Unauthorized", "Unauthorized", request.target),
  headers: { "WWW-Authenticate": 'Basic realm="Realm"' },
})

const BEARER_REFUSED: EngineReply = {
  status: 401,
  raw: "",
  headers: {
    "WWW-Authenticate":
      'Bearer error="invalid_token", error_description="An error occurred while attempting to decode the Jwt: Malformed token", error_uri="https://tools.ietf.org/html/rfc6750#section-3.1"',
  },
}

export const outsideV2: EngineAnswer = (request) =>
  request.target.startsWith("/v2/")
    ? clusterWorld(request)
    : problemOf(404, "Not Found", "No message available", request.target)

export const operateInsteadOfV2: EngineAnswer = (request) =>
  request.target.startsWith("/v2/")
    ? clusterWorld(request)
    : problemOf(404, "Not Found", `No endpoint GET ${request.target}.`, request.target)

export const missingInstance: EngineAnswer = (request) => {
  const key = /^\/v2\/process-instances\/(\d+)$/.exec(request.target)?.[1]
  return key === undefined
    ? clusterWorld(request)
    : problemOf(404, "NOT_FOUND", `Process Instance with key '${key}' not found`, request.target)
}

const STACK_FRAME = "\tat io.camunda.exporter.Payments.charge(Payments.java:17)\n"

const ECHOED_SECRETS =
  "Failed to execute the request: the payment call of order B-7 failed\n" +
  "\tsent Authorization: Basic ZGVtbzpkZW1vLXNlY3JldA== for user demo, password demo-secret\n" +
  "\tsent Authorization: Bearer tok-demo-123\n" +
  "\tasked for it with client_id=pulse-reader&client_secret=reader-secret\n" +
  STACK_FRAME.repeat(8) +
  "the end of the cluster's message"

export const echoesSecrets: EngineAnswer = (request) =>
  request.target === TOKEN_PATH
    ? issuing(["tok-demo-123"])(request)
    : problemOf(500, "INTERNAL_SERVER_ERROR", ECHOED_SECRETS, request.target)

function tokenAnswer(token: string): EngineReply {
  return {
    body: {
      access_token: token,
      expires_in: 300,
      refresh_expires_in: 0,
      token_type: "Bearer",
      "not-before-policy": 0,
      scope: "profile email",
    },
  }
}

export function issuing(tokens: readonly string[], cluster: EngineAnswer = clusterWorld) {
  let issued = 0
  return (request: SentRequest): EngineReply => {
    if (request.target !== TOKEN_PATH) {
      return cluster(request)
    }
    const token = tokens[Math.min(issued, tokens.length - 1)] ?? ""
    issued += 1
    return tokenAnswer(token)
  }
}

export const acceptingOnly =
  (token: string): EngineAnswer =>
  (request) =>
    request.authorization === `Bearer ${token}` ? clusterWorld(request) : BEARER_REFUSED

export const refusingEveryToken: EngineAnswer = () => BEARER_REFUSED

export const refusingTheClient: EngineAnswer = (request) =>
  request.target === TOKEN_PATH
    ? {
        status: 401,
        body: {
          error: "unauthorized_client",
          error_description: "Invalid client or Invalid client credentials",
        },
      }
    : clusterWorld(request)

export function rateLimitedOnce(): EngineAnswer {
  const tokens = issuing(["tok-after-the-wait"])
  let limited = false
  return (request) => {
    if (request.target !== TOKEN_PATH || limited) {
      return tokens(request)
    }
    limited = true
    return { status: 429, raw: "", headers: { "Retry-After": "30" } }
  }
}

export const belowTheFloor: EngineAnswer = (request) =>
  request.target === "/v2/topology" ? topologyOf("8.8.12") : clusterWorld(request)

const NO_STORAGE =
  "This endpoint requires a secondary storage, but none is set. Secondary storage can be configured using the 'camunda.data.secondary-storage.type' property."

export const withoutSecondaryStorage: EngineAnswer = (request) =>
  request.target === "/v2/topology"
    ? clusterWorld(request)
    : problemOf(403, "FORBIDDEN", NO_STORAGE, request.target)

const STATISTICS = "/v2/process-definitions/statistics/process-instances"

const FULL_STATISTICS_PAGE = Array.from({ length: 500 }, (_, index) => ({
  processDefinitionId: `pulse-process-${String(index)}`,
  tenantId: "<default>",
  latestProcessDefinitionName: null,
  hasMultipleVersions: false,
  activeInstancesWithoutIncidentCount: 1,
  activeInstancesWithIncidentCount: 0,
}))

export const statisticsPastTheCap: EngineAnswer = (request) =>
  request.target === STATISTICS
    ? {
        body: {
          items: FULL_STATISTICS_PAGE,
          page: {
            totalItems: 10_001,
            hasMoreTotalItems: false,
            startCursor: null,
            endCursor: null,
          },
        },
      }
    : clusterWorld(request)

export const RETRIED_INCIDENT_KEY = "2251799813685387"

const RETRIED_JOB_KEY = "2251799813685388"
const RETRIED_INCIDENT_PATH = `/v2/incidents/${RETRIED_INCIDENT_KEY}`

const RETRIED_INCIDENT = {
  incidentKey: RETRIED_INCIDENT_KEY,
  processDefinitionId: "pulse-order",
  processDefinitionKey: "2251799813685326",
  processInstanceKey: INSTANCE_KEY,
  rootProcessInstanceKey: INSTANCE_KEY,
  errorType: "JOB_NO_RETRIES",
  errorMessage: "Card declined: insufficient funds",
  elementId: "Activity_ChargePayment",
  elementInstanceKey: "9007199254741001",
  creationTime: "2026-11-15T08:42:01.002Z",
  state: "ACTIVE",
  tenantId: "<default>",
  jobKey: RETRIED_JOB_KEY,
}

const RETRIED_JOB_PATH = `/v2/jobs/${RETRIED_JOB_KEY}`
const CHANGED_VARIABLES_PATH = `/v2/element-instances/${INSTANCE_KEY}/variables`
const CANCELLATION_PATH = `/v2/process-instances/${INSTANCE_KEY}/cancellation`

type WriteDetails = Readonly<Partial<Record<string, string>>>

function refusingTheWrites(status: number, title: string, details: WriteDetails): EngineAnswer {
  return (request) => {
    if (request.target === RETRIED_INCIDENT_PATH) {
      return { body: RETRIED_INCIDENT }
    }
    const detail = details[request.target]
    if (detail !== undefined) {
      return problemOf(status, title, detail, request.target)
    }
    return request.target === `${RETRIED_INCIDENT_PATH}/resolution`
      ? { status: 204, raw: "" }
      : clusterWorld(request)
  }
}

function everyWrite(detail: string): WriteDetails {
  return {
    [RETRIED_JOB_PATH]: detail,
    [CHANGED_VARIABLES_PATH]: detail,
    [CANCELLATION_PATH]: detail,
  }
}

function missingGrant(operation: string): string {
  return `Insufficient permissions to perform operation '${operation}' on resource 'PROCESS_DEFINITION', required resource identifiers are one of '[*, pulse-order]'`
}

export const forbiddenWrites = refusingTheWrites(403, "FORBIDDEN", {
  [RETRIED_JOB_PATH]: missingGrant("UPDATE_PROCESS_INSTANCE"),
  [CHANGED_VARIABLES_PATH]: missingGrant("UPDATE_PROCESS_INSTANCE"),
  [CANCELLATION_PATH]: missingGrant("CANCEL_PROCESS_INSTANCE"),
})

export const conflictingWrites = refusingTheWrites(409, "INVALID_STATE", {
  [RETRIED_JOB_PATH]: `Expected to update retries for job with key '${RETRIED_JOB_KEY}', but it is not failed`,
  [CANCELLATION_PATH]: `Expected to cancel a process instance with key '${INSTANCE_KEY}', but it is already being terminated`,
})

export const backpressuredWrites = refusingTheWrites(
  503,
  "RESOURCE_EXHAUSTED",
  everyWrite("Expected to handle REST API request, but the broker rejected it due to backpressure"),
)

export const timedOutWrites = refusingTheWrites(
  504,
  "DEADLINE_EXCEEDED",
  everyWrite(
    "Expected to handle REST API request, but request timed out between gateway and broker",
  ),
)
