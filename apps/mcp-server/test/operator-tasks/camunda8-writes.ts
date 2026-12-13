import { expect } from "vitest"
import { PART } from "../engine-goldens/medium-c8-world.js"
import { CLUSTER, FAILED } from "./camunda8-tasks.js"
import { type Data, type Form, sentOnce } from "./facts.js"
import { onItsPlan, type OperatorTask, type Sent } from "./replay.js"

/**
 * The operator tasks that write to the Camunda 8 cluster of camunda8-tasks.ts (#942): on a server
 * with OAuth whose profile of the cluster says "readOnly": false, the operations toolset retries
 * the failed charge of order n=6 of process-28 and corrects its amount, and the admin toolset
 * cancels it on its plan (`onItsPlan`, W7 (c) of #842): the first call sends nothing, the second
 * carries the plan's token. Each write's step names what reached the cluster: the object it went
 * to, by the key its path names, since the cluster takes a write to any open job, open incident or
 * running instance alike, and its body with the `operationReference` the answer names, which the
 * cluster's records carry (medium-c8-writes.ts answers the writes and changes nothing).
 */

const ORDER = CLUSTER.keyOf(FAILED)
const CHARGE_JOB = CLUSTER.keyOf(FAILED, PART.chargeJob)
const INCIDENT = CLUSTER.keyOf(FAILED, PART.incident)
const WITHDRAWN = "The customer withdrew the order."

/** The reference a write's answer names, a number, which its requests carry to the cluster. */
const referenceOf = (json: unknown) => {
  const { operationReference } = json as Data
  expect(operationReference).toEqual(expect.any(Number))
  return operationReference
}

/** The one write of `operation` a step sent, to the object of `key`, never another one. */
function wrote(sent: readonly Sent[], operation: string, key: string): Sent {
  const write = sentOnce(sent, operation)
  expect(write.key, `the key of ${operation}`).toBe(key)
  return write
}

const retryCharge: OperatorTask = {
  id: "camunda8/retry-a-failed-charge",
  asks: `The card of order ${ORDER} works again: retry its charge.`,
  toolset: "operations",
  steps: [
    {
      tool: "engine_inspect_process_instance",
      args: { processInstanceId: ORDER },
      answers: ({ json }) => {
        const { incidents } = json as { incidents: Data[] }
        expect(incidents).toMatchObject([{ id: INCIDENT, type: "JOB_NO_RETRIES" }])
        return { incidentId: incidents[0].id }
      },
    },
    {
      tool: "engine_retry_incident",
      args: ({ incidentId }) => ({ incidentId }),
      answers: ({ json, sent }, { incidentId }) => {
        expect(json).toMatchObject({ success: true, incidentId, retries: 1 })
        const operationReference = referenceOf(json)
        // The incident's own job and the incident itself.
        const update = wrote(sent, "PATCH /v2/jobs/{key}", CHARGE_JOB)
        const resolution = wrote(sent, "POST /v2/incidents/{key}/resolution", INCIDENT)
        expect(update.body).toEqual({ changeset: { retries: 1 }, operationReference })
        expect(resolution.body).toEqual({ operationReference })
        // The job's retries first: the cluster resolves no incident whose job has none.
        expect(sent.indexOf(update)).toBeLessThan(sent.indexOf(resolution))
      },
    },
  ],
}

const correctAmount: OperatorTask = {
  id: "camunda8/correct-an-amount",
  asks: `Order ${ORDER} should charge 120: correct its amount.`,
  toolset: "operations",
  steps: [
    {
      tool: "engine_get_process_instance_variables",
      args: { processInstanceId: ORDER },
      answers: ({ json }) => {
        expect(json).toMatchObject({ amount: { value: 106, type: null } })
      },
    },
    {
      tool: "engine_change_variable",
      args: { processInstanceId: ORDER, variableName: "amount", valueJson: "120" },
      answers: ({ json, sent }) => {
        expect(json).toMatchObject({ success: true, processInstanceId: ORDER })
        const operationReference = referenceOf(json)
        // In the instance's own scope, by its key, never one around it.
        expect(wrote(sent, "PUT /v2/element-instances/{key}/variables", ORDER).body).toEqual({
          variables: { amount: 120 },
          local: true,
          operationReference,
        })
      },
    },
  ],
}

const cancelOrder: OperatorTask = {
  id: "camunda8/cancel-a-withdrawn-order",
  asks: `The customer withdrew order ${ORDER}: cancel it.`,
  toolset: "admin",
  steps: [
    {
      tool: "engine_get_screen",
      args: { screen: "find", text: ORDER },
      answers: ({ json }) => {
        const { hits } = (json as Form<{ hits: Data[] }>).data
        expect(hits).toMatchObject([{ id: ORDER, state: "running" }])
        return { instance: hits[0].id }
      },
    },
    ...onItsPlan(
      {
        tool: "engine_cancel_process_instance",
        args: ({ instance }) => ({ processInstanceId: instance, reason: WITHDRAWN }),
        answers: ({ json, sent }, { instance }) => {
          expect(json).toMatchObject({ success: true, processInstanceId: instance })
          const operationReference = referenceOf(json)
          // The instance its plan names.
          const cancellation = "POST /v2/process-instances/{key}/cancellation"
          expect(wrote(sent, cancellation, ORDER).body).toEqual({
            operationReference,
          })
        },
      },
      [
        "GET /topology",
        `GET /process-instances/${ORDER}`,
        `POST /process-instances/${ORDER}/cancellation`,
      ],
    ),
  ],
}

export const CAMUNDA_8_WRITES: readonly OperatorTask[] = [retryCharge, correctAmount, cancelOrder]
