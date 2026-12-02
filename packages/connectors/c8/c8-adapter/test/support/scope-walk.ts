import { type CamundaClient, RestCamundaClient } from "@miragon/pulse-c8-core"
import { expect, test } from "vitest"
import { CamundaTransports } from "../../src/camunda-transports.js"
import type { RunningCluster } from "./engine-container.js"
import { ClusterCalls, DEFAULT_TENANT, until } from "./seed-world.js"

const PAGE = 500
const LINES = PAGE + 20
const STEPS = LINES + 2

const LINES_MODEL = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:zeebe="http://camunda.org/schema/zeebe/1.0" id="lines" targetNamespace="https://miragon.io/pulse">
  <bpmn:process id="pulse-lines" name="Order lines" isExecutable="true">
    <bpmn:startEvent id="Start"><bpmn:outgoing>ToSettle</bpmn:outgoing></bpmn:startEvent>
    <bpmn:sequenceFlow id="ToSettle" sourceRef="Start" targetRef="Settle" />
    <bpmn:serviceTask id="Settle" name="Settle a line">
      <bpmn:extensionElements><zeebe:taskDefinition type="settle-line" /></bpmn:extensionElements>
      <bpmn:incoming>ToSettle</bpmn:incoming>
      <bpmn:multiInstanceLoopCharacteristics>
        <bpmn:extensionElements><zeebe:loopCharacteristics inputCollection="=lines" inputElement="line" /></bpmn:extensionElements>
      </bpmn:multiInstanceLoopCharacteristics>
    </bpmn:serviceTask>
  </bpmn:process>
</bpmn:definitions>`

type ClusterOf = () => RunningCluster

const inKeyOrder = (keys: readonly string[]) =>
  keys.every((key, index) => index === 0 || BigInt(keys[index - 1] ?? "") < BigInt(key))

async function startLines(cluster: RunningCluster): Promise<string> {
  const calls = new ClusterCalls(cluster.url, cluster.seed)
  const form = new FormData()
  form.append("resources", new Blob([LINES_MODEL], { type: "application/xml" }), "lines.bpmn")
  form.append("tenantId", DEFAULT_TENANT)
  const deployed = await calls.deploy<{
    readonly deployments: readonly {
      readonly processDefinition: { readonly processDefinitionKey: string }
    }[]
  }>(form)
  const { processInstanceKey } = await calls.post<{ readonly processInstanceKey: string }>(
    "/process-instances",
    {
      processDefinitionKey: deployed.deployments[0]?.processDefinition.processDefinitionKey,
      tenantId: DEFAULT_TENANT,
      variables: { lines: Array.from({ length: LINES }, (_, line) => `line-${String(line)}`) },
    },
  )
  return processInstanceKey
}

function clientOf(cluster: RunningCluster): CamundaClient {
  const transports = new CamundaTransports(fetch, () => Date.now())
  return new RestCamundaClient(
    transports.of({ endpoint: cluster.url, credentials: cluster.reader }),
  )
}

export function registerScopeWalk(clusterOf: ClusterOf): void {
  test("walks an instance's element instances in key order, a page past the last key it seeks", async () => {
    const cluster = clusterOf()
    const instanceKey = await startLines(cluster)
    const client = clientOf(cluster)
    const history = await until(`the ${String(STEPS)} steps of the lines`, async () => {
      const read = await client.elementHistory(instanceKey)
      return read.items.length === STEPS ? read.items : undefined
    })
    const keys = history.map((step) => step.key)
    const greatest = keys.reduce((most, key) => (BigInt(key) > BigInt(most) ? key : most))

    const whole = await client.elementsUpTo(instanceKey, greatest)
    const walked = whole.items.map((step) => step.key)
    expect(whole.cut).toBe(false)
    expect(walked).toHaveLength(STEPS)
    expect(inKeyOrder(walked)).toBe(true)
    expect(walked.toSorted()).toEqual(keys.toSorted())

    const first = await client.elementsUpTo(instanceKey, walked[10] ?? "")
    expect(first.items.map((step) => step.key)).toEqual(walked.slice(0, PAGE))

    const line = whole.items.find((step) => step.type === "SERVICE_TASK")
    expect(await client.elementInstance(line?.key ?? "")).toEqual(line)
  })
}
