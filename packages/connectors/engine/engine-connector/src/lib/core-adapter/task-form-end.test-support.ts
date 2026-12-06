/**
 * A task form's enum and the instance its last task ends (#574), a case c7-runtime.engine.test.ts
 * runs on its seeded engine, on what it deploys and starts itself and removes again, so the world,
 * the other cases and the recorded board stay as they are. The instance's one user task holds a
 * required enum, its `<camunda:value>` children on the field: the cockpit's instance view offers
 * them by id and name, the engine refuses a completion with the name and takes the id. Then the
 * runtime answers the instance's record and tree with 404 and its variables with 500
 * NullValueException, and the view reads the instance as ended from its history, with the
 * decision among the variables its history keeps.
 */

import { C7_BOARD_ENGINE } from "@miragon/pulse-c7-core/testing"
import { expect } from "vitest"
import { buildInstanceDetailData } from "../../data/instance-detail-data.js"
import { completeUserTask } from "../bpmn/complete-user-task.js"
import type { ContractSuite } from "./contract-cases.test-support.js"

const PROCESS = "pulse-task-form-end"

/** The issue's process: its one user task decides by an enum, then the instance ends. */
const TASK_FORM_END_XML = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" id="Definitions_TaskFormEnd" targetNamespace="http://bpmn.io/schema/bpmn">
  <bpmn:process id="${PROCESS}" name="Task form end" isExecutable="true" camunda:historyTimeToLive="1">
    <bpmn:startEvent id="Event_Start" />
    <bpmn:sequenceFlow id="Flow_StartToDecide" sourceRef="Event_Start" targetRef="Activity_Decide" />
    <bpmn:userTask id="Activity_Decide" name="Decide">
      <bpmn:extensionElements>
        <camunda:formData>
          <camunda:formField id="decision" label="Decision" type="enum">
            <camunda:validation><camunda:constraint name="required" /></camunda:validation>
            <camunda:value id="approve" name="Approve" />
            <camunda:value id="reject" name="Reject" />
          </camunda:formField>
        </camunda:formData>
      </bpmn:extensionElements>
    </bpmn:userTask>
    <bpmn:sequenceFlow id="Flow_DecideToEnd" sourceRef="Activity_Decide" targetRef="Event_End" />
    <bpmn:endEvent id="Event_End" />
  </bpmn:process>
</bpmn:definitions>`

/** The engine's answer of a request the case sends itself: its status and its JSON, if any. */
async function answer(url: string, method = "GET", body?: unknown) {
  const response = await fetch(url, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  })
  const text = await response.text()
  return { status: response.status, json: (text ? JSON.parse(text) : undefined) as unknown }
}

/** Deploys the process and starts one instance, which waits at its task. */
async function startInstance(url: string): Promise<{ deploymentId: string; instanceId: string }> {
  const form = new FormData()
  form.append("deployment-name", PROCESS)
  form.append("model", new Blob([TASK_FORM_END_XML], { type: "text/xml" }), "decide.bpmn")
  const response = await fetch(`${url}/deployment/create`, { method: "POST", body: form })
  if (!response.ok) throw new Error(`deploying ${PROCESS}: HTTP ${String(response.status)}`)
  const deployed = (await response.json()) as {
    id: string
    deployedProcessDefinitions: Record<string, { id: string }>
  }
  const [definition] = Object.values(deployed.deployedProcessDefinitions)
  if (definition === undefined) throw new Error(`deploying ${PROCESS} created no version`)
  const started = await answer(`${url}/process-definition/${definition.id}/start`, "POST", {})
  return { deploymentId: deployed.id, instanceId: (started.json as { id: string }).id }
}

async function enumThenEnded(suite: ContractSuite): Promise<void> {
  const { url, resolve } = suite
  const { deploymentId, instanceId } = await startInstance(url)
  try {
    const client = resolve(C7_BOARD_ENGINE.engine).client
    const args = { processInstanceId: instanceId }
    const running = await buildInstanceDetailData(client, "end", args)
    const [task] = running.openTasks
    expect(task?.formSchema?.fields).toEqual([
      {
        name: "decision",
        label: "Decision",
        type: "String",
        required: true,
        suggestedValues: [
          { id: "approve", name: "Approve" },
          { id: "reject", name: "Reject" },
        ],
        source: "form-data",
      },
    ])
    const taskId = task?.id ?? ""
    // The engine checks an enum against its ids: the name it shows is refused.
    await expect(
      completeUserTask(client, taskId, { decision: { value: "Approve", type: "String" } }),
    ).rejects.toThrow(/Invalid value for enum form property/)
    await completeUserTask(client, taskId, { decision: { value: "approve", type: "String" } })

    // The runtime's answers for the instance its last task ended (CIB seven 2.2 in #574).
    const record = await answer(`${url}/process-instance/${instanceId}`)
    const tree = await answer(`${url}/process-instance/${instanceId}/activity-instances`)
    const variables = await answer(`${url}/process-instance/${instanceId}/variables`)
    expect([record.status, tree.status, variables.status]).toEqual([404, 404, 500])
    expect(variables.json).toMatchObject({ type: "NullValueException" })

    expect(await buildInstanceDetailData(client, "end", args)).toMatchObject({
      instance: { id: instanceId, ended: true, suspended: false },
      definitionKey: PROCESS,
      activityTree: null,
      activeActivityIds: [],
      variables: { decision: { type: "String", value: "approve" } },
      incidents: [],
      incidentCount: 0,
      openTasks: [],
      openTaskCount: 0,
    })
  } finally {
    await answer(`${url}/deployment/${deploymentId}?cascade=true`, "DELETE")
  }
}

/** Each case by its name, over the seeded engine. */
export const TASK_FORM_END_CASES: ReadonlyArray<
  readonly [string, (suite: ContractSuite) => Promise<void>]
> = [
  [
    "task form: an enum offers its values by id and name, and the instance its last task ends reads as ended",
    enumThenEnded,
  ],
]
