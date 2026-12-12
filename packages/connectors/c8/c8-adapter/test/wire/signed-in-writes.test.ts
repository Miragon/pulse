import { TokenFailure } from "@miragon/pulse-http/oauth"
import { IncidentId } from "@miragon/pulse-engine-core"
import type { EngineConnection } from "@miragon/pulse-runtime-view/ports"
import { describe, expect, test } from "vitest"
import { C8Adapter } from "../../src/index.js"
import {
  fakeCamundaRest,
  problem,
  REST_URL,
  type RestRoute,
  TOPOLOGY,
} from "../support/fake-camunda-rest.js"
import {
  SIGN_IN_AGAIN,
  SIGN_IN_TOKEN_ENDPOINT,
  SIGNED_IN_HINT,
  SignedInTokens,
} from "../support/signed-in-tokens.js"

const OPEN = {
  route: "GET /incidents/7",
  answer: {
    incidentKey: "7",
    processInstanceKey: "200",
    processDefinitionKey: "100",
    processDefinitionId: "pulse-order",
    elementId: "Activity_ChargePayment",
    errorType: "JOB_NO_RETRIES",
    errorMessage: "the card gateway is unreachable",
    state: "ACTIVE",
    creationTime: "2026-12-12T10:00:00.000Z",
    jobKey: "400",
  },
}

function retryOver(routes: readonly RestRoute[], tokens: SignedInTokens) {
  const camunda = fakeCamundaRest(routes)
  const connection: EngineConnection = {
    endpoint: REST_URL,
    credentials: { kind: "signedIn", tokens, tokenEndpoint: SIGN_IN_TOKEN_ENDPOINT },
    readOnly: false,
  }
  const commands = new C8Adapter(camunda.send, () => 0).commands(connection)
  return { camunda, retry: () => commands?.retryIncident?.(IncidentId("7")) }
}

describe("a write of a person signed in to a cluster", () => {
  test("sends the sign-in's token on the commands' connection too", async () => {
    const { camunda, retry } = retryOver(
      [
        TOPOLOGY,
        OPEN,
        { route: "PATCH /jobs/400", answer: new Response(null, { status: 204 }) },
        { route: "POST /incidents/7/resolution", answer: new Response(null, { status: 204 }) },
      ],
      new SignedInTokens(["access-1"]),
    )

    await retry()

    expect(new Set(camunda.requests.map(({ authorization }) => authorization))).toEqual(
      new Set(["Bearer access-1"]),
    )
  })

  test("says the cluster refused the sign-in's token on a 401", async () => {
    const { retry } = retryOver(
      [TOPOLOGY, OPEN, { route: "PATCH /jobs/400", answer: new Response("", { status: 401 }) }],
      new SignedInTokens(["access-1"]),
    )

    await expect(retry()).rejects.toMatchObject({
      failure: "unauthorized",
      mayHaveApplied: false,
      hint: SIGNED_IN_HINT,
    })
  })

  test("names the permission a 403 lacks, for the user or the client the cluster takes it for", async () => {
    const { retry } = retryOver(
      [
        TOPOLOGY,
        OPEN,
        { route: "PATCH /jobs/400", answer: problem(403, "FORBIDDEN", "Insufficient permissions") },
      ],
      new SignedInTokens(["access-1"]),
    )

    await expect(retry()).rejects.toMatchObject({
      failure: "forbidden",
      hint: "This change needs the permission UPDATE_PROCESS_INSTANCE on the cluster: grant it to the user or client Pulse signs in with.",
    })
  })

  test("asks to sign in again when the sign-in ended before the write", async () => {
    const token = new TokenFailure("grant", { status: 400, error: "invalid_grant" })
    const { camunda, retry } = retryOver([], new SignedInTokens([], { token }))

    await expect(retry()).rejects.toMatchObject({
      failure: "unauthorized",
      message: "Your sign-in to this cluster ended (invalid_grant).",
      hint: SIGN_IN_AGAIN,
    })
    expect(camunda.requests).toEqual([])
  })
})
