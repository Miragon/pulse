import { compareText } from "@miragon/pulse-c7-core"
import { C7Runtime } from "@miragon/pulse-c7-core/runtime"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  type InstanceId,
  type JobFilter,
  type JobSummary,
  type PageCursor,
} from "@miragon/pulse-engine-core"
import { WORLD_ELEMENT, WORLD_PROCESS, type SeededWorld } from "@miragon/pulse-engine-core/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { C7Adapter } from "../src/index.js"
import {
  ENGINE_IMAGE,
  RUNS_ON_CAMUNDA_7,
  startEngine,
  type RunningEngine,
} from "./support/engine-container.js"
import { seedWorld } from "./support/world.js"

const NIGHTLY = "pulse-nightly"
const NIGHTLY_START = "StartEvent_Nightly"

function timerStartedProcess(process: string, start: string, date: string): string {
  return `<bpmn:process id="${process}" isExecutable="true" camunda:historyTimeToLive="180">
    <bpmn:startEvent id="${start}"><bpmn:timerEventDefinition><bpmn:timeDate>${date}</bpmn:timeDate></bpmn:timerEventDefinition></bpmn:startEvent>
    <bpmn:endEvent id="End_${start}" />
    <bpmn:sequenceFlow id="Flow_${start}" sourceRef="${start}" targetRef="End_${start}" />
  </bpmn:process>`
}

const TWO_TIMER_STARTS_WITHOUT_INSTANCES = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" id="Definitions_Nightly" targetNamespace="http://miragon.io/pulse">
  ${timerStartedProcess(NIGHTLY, NIGHTLY_START, "2099-01-01T00:00:00Z")}
  ${timerStartedProcess("pulse-yearly", "StartEvent_Yearly", "2098-01-01T00:00:00Z")}
</bpmn:definitions>`

const SIGNALLED = "pulse-signalled"
const SIGNALLING = "pulse-signalling"
const JSON_HEADERS = { "Content-Type": "application/json" }

const SIGNAL_START_AND_ASYNC_THROW = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" id="Definitions_Signalled" targetNamespace="http://miragon.io/pulse">
  <bpmn:signal id="Signal_Pulse" name="pulse-signal" />
  <bpmn:process id="${SIGNALLED}" isExecutable="true" camunda:historyTimeToLive="180">
    <bpmn:startEvent id="StartEvent_Signalled"><bpmn:signalEventDefinition signalRef="Signal_Pulse" /></bpmn:startEvent>
    <bpmn:serviceTask id="Activity_Fail" camunda:expression="\${missingBean.call()}" />
    <bpmn:endEvent id="End_Signalled" />
    <bpmn:sequenceFlow id="Flow_Signalled" sourceRef="StartEvent_Signalled" targetRef="Activity_Fail" />
    <bpmn:sequenceFlow id="Flow_Failed" sourceRef="Activity_Fail" targetRef="End_Signalled" />
  </bpmn:process>
  <bpmn:process id="${SIGNALLING}" isExecutable="true" camunda:historyTimeToLive="180">
    <bpmn:startEvent id="StartEvent_Signalling" />
    <bpmn:intermediateThrowEvent id="Throw_Signal"><bpmn:signalEventDefinition signalRef="Signal_Pulse" camunda:async="true" /></bpmn:intermediateThrowEvent>
    <bpmn:endEvent id="End_Signalling" />
    <bpmn:sequenceFlow id="Flow_Throw" sourceRef="StartEvent_Signalling" targetRef="Throw_Signal" />
    <bpmn:sequenceFlow id="Flow_Thrown" sourceRef="Throw_Signal" targetRef="End_Signalling" />
  </bpmn:process>
</bpmn:definitions>`

async function engineJson(url: string, path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${url}${path}`, init)
  if (!response.ok) {
    throw new Error(
      `${init?.method ?? "GET"} ${path}: HTTP ${response.status} ${await response.text()}`,
    )
  }
  return response.status === 204 ? undefined : response.json()
}

interface Deployed {
  readonly deployedProcessDefinitions: Readonly<Record<string, { readonly key: string }>>
}

async function deployTimerStartsWithNightlyOutOfRetries(url: string): Promise<DefinitionId> {
  const form = new FormData()
  form.append("deployment-name", NIGHTLY)
  form.append(
    "data",
    new Blob([TWO_TIMER_STARTS_WITHOUT_INSTANCES], { type: "text/xml" }),
    `${NIGHTLY}.bpmn`,
  )
  const deployed = await engineJson(url, "/deployment/create", { method: "POST", body: form })
  const definitions = Object.entries((deployed as Deployed).deployedProcessDefinitions)
  const nightly = definitions.find(([, { key }]) => key === NIGHTLY)?.[0]
  const [job] = (await engineJson(url, `/job?activityId=${NIGHTLY_START}`)) as { id: string }[]
  if (nightly === undefined || job === undefined) {
    throw new Error(`deploying ${NIGHTLY} created no timer start job`)
  }
  await engineJson(url, `/job/${job.id}/retries`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ retries: 0 }),
  })
  return DefinitionId(nightly)
}

async function scheduleSuspensionIn2099(url: string, definitionId: DefinitionId): Promise<void> {
  await engineJson(url, `/process-definition/${definitionId}/suspended`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({
      suspended: true,
      includeProcessInstances: false,
      executionDate: "2099-06-01T00:00:00.000+0000",
    }),
  })
}

async function signalStartOutOfRetries(url: string): Promise<DefinitionId> {
  const form = new FormData()
  form.append("deployment-name", SIGNALLED)
  form.append(
    "data",
    new Blob([SIGNAL_START_AND_ASYNC_THROW], { type: "text/xml" }),
    `${SIGNALLED}.bpmn`,
  )
  const deployed = await engineJson(url, "/deployment/create", { method: "POST", body: form })
  const definitions = Object.entries((deployed as Deployed).deployedProcessDefinitions)
  const signalled = definitions.find(([, { key }]) => key === SIGNALLED)?.[0]
  if (signalled === undefined) throw new Error(`deploying ${SIGNALLED} deployed no version`)
  await engineJson(url, `/process-definition/key/${SIGNALLING}/start`, {
    method: "POST",
    headers: JSON_HEADERS,
    body: "{}",
  })
  const outOfRetries = `/job?processDefinitionKey=${SIGNALLED}&noRetriesLeft=true`
  for (let waited = 0; waited < 60_000; waited += 500) {
    if (((await engineJson(url, outOfRetries)) as unknown[]).length === 1) {
      return DefinitionId(signalled)
    }
    await new Promise((resolve) => setTimeout(resolve, 500))
  }
  throw new Error(`the job of ${SIGNALLED}'s signal start event kept its retries for 60 s`)
}

function ord1002OrCalledOrNone(
  instanceId: InstanceId | undefined,
  world: SeededWorld,
): string | undefined {
  if (instanceId === undefined) return undefined
  return instanceId === world.instanceIds["ORD-1002"] ? "ORD-1002" : "called"
}

async function walkPagesOfOne(runtime: C7Runtime, filter: JobFilter): Promise<JobSummary[]> {
  const items: JobSummary[] = []
  let after: PageCursor | undefined
  do {
    const page = await runtime.searchJobs(
      filter,
      after === undefined ? { limit: 1 } : { limit: 1, after },
    )
    items.push(...page.items)
    after = page.next
  } while (after !== undefined)
  return items
}

describe.skipIf(!RUNS_ON_CAMUNDA_7)(`the jobs of ${ENGINE_IMAGE}`, () => {
  let engine: RunningEngine | undefined
  let runtime: C7Runtime | undefined
  let world: SeededWorld | undefined
  let nightly: DefinitionId | undefined
  let signalled: DefinitionId | undefined

  beforeAll(async () => {
    engine = await startEngine()
    world = await seedWorld(engine.url)
    nightly = await deployTimerStartsWithNightlyOutOfRetries(engine.url)
    await scheduleSuspensionIn2099(engine.url, nightly)
    signalled = await signalStartOutOfRetries(engine.url)
    const adapted = new C7Adapter().runtime({ endpoint: engine.url, credentials: { kind: "none" } })
    if (!(adapted instanceof C7Runtime)) throw new Error("the C7 adapter's runtime is no C7Runtime")
    runtime = adapted
  })

  afterAll(async () => {
    await engine?.stop()
  })

  const prepared = () => {
    if (engine === undefined || runtime === undefined || world === undefined) {
      throw new Error("the engine did not start")
    }
    if (nightly === undefined || signalled === undefined) {
      throw new Error("the start events were not deployed")
    }
    return { url: engine.url, runtime, world, nightly, signalled }
  }

  test("lists the jobs without retries by id, the start events' naming no instance", async () => {
    const { runtime, world } = prepared()

    const jobs = await walkPagesOfOne(runtime, { withoutRetries: true })

    expect(jobs.map(({ id }) => id)).toEqual(jobs.map(({ id }) => id).toSorted(compareText))
    expect(await runtime.countJobs({ withoutRetries: true })).toEqual({ count: 4 })
    const placed = jobs.map(({ instanceId, definition, elementId, retriesLeft }) => ({
      instance: ord1002OrCalledOrNone(instanceId, world),
      process: definition?.bpmnProcessId,
      elementId,
      retriesLeft,
    }))
    expect(placed).toEqual(
      expect.arrayContaining([
        {
          instance: "ORD-1002",
          process: WORLD_PROCESS.order,
          elementId: WORLD_ELEMENT.chargePayment,
          retriesLeft: 0,
        },
        {
          instance: "called",
          process: WORLD_PROCESS.label,
          elementId: WORLD_ELEMENT.renderLabel,
          retriesLeft: 0,
        },
        { instance: undefined, process: undefined, elementId: undefined, retriesLeft: 0 },
      ]),
    )
  })

  test("orders every job by its retries and then by id, its count the walk's", async () => {
    const { runtime } = prepared()

    const jobs = await walkPagesOfOne(runtime, {})

    expect(jobs.map(({ retriesLeft }) => retriesLeft)).toEqual([0, 0, 0, 0, 3, 3])

    const ordered = jobs.toSorted(
      (left, right) => left.retriesLeft - right.retriesLeft || compareText(left.id, right.id),
    )
    expect(jobs).toEqual(ordered)
    expect(await runtime.countJobs({})).toEqual({ count: jobs.length })
  })

  test("leaves a timer start event's job out of its process, version and element, and its version's scheduled suspension", async () => {
    const { url, runtime, nightly } = prepared()
    const scopes: readonly (readonly [JobFilter, string])[] = [
      [{ bpmnProcessId: BpmnProcessId(NIGHTLY) }, `processDefinitionKey=${NIGHTLY}`],
      [{ definitionId: nightly }, `processDefinitionId=${nightly}`],
      [{ elementId: ElementId(NIGHTLY_START) }, `activityId=${NIGHTLY_START}`],
    ]

    for (const [filter, query] of scopes) {
      expect(await engineJson(url, `/job/count?${query}`)).toEqual({ count: 1 })
      expect(await walkPagesOfOne(runtime, filter)).toEqual([])
      expect(await runtime.countJobs(filter)).toEqual({ count: 0 })
    }
  })

  test("leaves a signal start event's job, which no job definition holds, out of its process and version", async () => {
    const { url, runtime, signalled } = prepared()
    const scopes: readonly (readonly [JobFilter, string])[] = [
      [{ bpmnProcessId: BpmnProcessId(SIGNALLED) }, `processDefinitionKey=${SIGNALLED}`],
      [{ definitionId: signalled }, `processDefinitionId=${signalled}`],
    ]

    for (const [scope, query] of scopes) {
      for (const filter of [scope, { ...scope, withoutRetries: true } as const]) {
        expect(await walkPagesOfOne(runtime, filter)).toEqual([])
        expect(await runtime.countJobs(filter)).toEqual({ count: 0 })
      }
      expect(await engineJson(url, `/job/count?${query}`)).toEqual({ count: 1 })
      expect(await engineJson(url, `/job/count?${query}&messages=true`)).toEqual({ count: 1 })
    }
  })

  test("finds a scope's job without retries by its process, element and instance", async () => {
    const { runtime, world } = prepared()
    const orderJob = world.instanceIds["ORD-1002"]
    const scopes: JobFilter[] = [
      { bpmnProcessId: BpmnProcessId(WORLD_PROCESS.order), tenantId: null },
      { definitionId: world.definitionIds["order@1"] },
      { elementId: ElementId(WORLD_ELEMENT.chargePayment) },
      { instanceId: orderJob },
    ]

    for (const scope of scopes) {
      const filter = { ...scope, withoutRetries: true } as const
      const jobs = await walkPagesOfOne(runtime, filter)
      expect(jobs.map(({ instanceId }) => instanceId)).toEqual([orderJob])
      expect(await runtime.countJobs(filter)).toEqual({ count: 1 })
    }
  })
})
