import { InstanceId, RuntimeError } from "@miragon/pulse-engine-core"
import { CASE, ConformanceKit, type ConformanceHarness } from "@miragon/pulse-engine-core/testing"
import { afterAll, beforeAll, describe, expect, test } from "vitest"
import { C7Adapter } from "../src/index.js"
import {
  ENGINE_IMAGE,
  RUNS_ON_CAMUNDA_7,
  startEngine,
  type RunningEngine,
} from "./support/engine-container.js"
import { seedWorld } from "./support/world.js"

const UNREACHABLE_URL = "http://127.0.0.1:9/engine-rest"
const SCOPED = "pulse-scoped"
const JSON_HEADERS = { "Content-Type": "application/json" }
const ENDED = "ORD-1003"

const LAWS_OF_RUNNING_AND_UNKNOWN_INSTANCES: readonly string[] = [
  CASE.variablesOwnScope,
  CASE.variablesOneByName,
  CASE.variablesOfUnknownInstance,
]

const A_SUBPROCESS_WITH_A_TASK = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" id="Definitions_OwnVariables" targetNamespace="http://miragon.io/pulse">
  <bpmn:process id="${SCOPED}" isExecutable="true" camunda:historyTimeToLive="180">
    <bpmn:startEvent id="Start_Scoped" />
    <bpmn:subProcess id="SubProcess_Review">
      <bpmn:startEvent id="Start_Review" />
      <bpmn:userTask id="Activity_Review" />
      <bpmn:sequenceFlow id="Flow_Review" sourceRef="Start_Review" targetRef="Activity_Review" />
    </bpmn:subProcess>
    <bpmn:endEvent id="End_Scoped" />
    <bpmn:sequenceFlow id="Flow_Sub" sourceRef="Start_Scoped" targetRef="SubProcess_Review" />
    <bpmn:sequenceFlow id="Flow_Ended" sourceRef="SubProcess_Review" targetRef="End_Scoped" />
  </bpmn:process>
</bpmn:definitions>`

interface Seeded {
  readonly harness: ConformanceHarness
  readonly scoped: InstanceId
  readonly subprocess: InstanceId
}

async function engineJson(url: string, path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(`${url}${path}`, init)
  if (!response.ok) {
    throw new Error(
      `${init?.method ?? "GET"} ${path}: HTTP ${response.status} ${await response.text()}`,
    )
  }
  return response.status === 204 ? undefined : response.json()
}

async function startedScoped(url: string): Promise<string> {
  const form = new FormData()
  form.append("deployment-name", SCOPED)
  form.append("data", new Blob([A_SUBPROCESS_WITH_A_TASK], { type: "text/xml" }), `${SCOPED}.bpmn`)
  await engineJson(url, "/deployment/create", { method: "POST", body: form })
  const body = JSON.stringify({ variables: { route: { value: "review", type: "String" } } })
  const path = `/process-definition/key/${SCOPED}/start`
  const { id } = (await engineJson(url, path, { method: "POST", headers: JSON_HEADERS, body })) as {
    readonly id: string
  }
  return id
}

async function subprocessWithLocalNote(url: string, instanceId: string): Promise<string> {
  const executions = (await engineJson(url, `/execution?processInstanceId=${instanceId}`)) as {
    readonly id: string
  }[]
  const subprocess = executions.find(({ id }) => id !== instanceId)?.id
  if (subprocess === undefined) throw new Error(`${instanceId} runs no execution of its own`)
  await engineJson(url, `/execution/${subprocess}/localVariables/subNote`, {
    method: "PUT",
    headers: JSON_HEADERS,
    body: JSON.stringify({ value: "inner", type: "String" }),
  })
  return subprocess
}

async function count(url: string, path: string): Promise<number> {
  return ((await engineJson(url, path)) as { readonly count: number }).count
}

async function ensureNoVariableHistory(url: string, ended: string): Promise<void> {
  const [running, recorded] = await Promise.all([
    count(url, "/variable-instance/count"),
    count(url, "/history/variable-instance/count"),
    engineJson(url, `/history/process-instance/${ended}`),
  ])
  if (running === 0 || recorded > 0) {
    throw new Error(
      `the engine records ${recorded} of its variables in its history (${running} running): it does not run at history level ACTIVITY`,
    )
  }
}

describe.skipIf(!RUNS_ON_CAMUNDA_7)(
  `an instance's own variables on ${ENGINE_IMAGE} at history level ACTIVITY`,
  () => {
    const adapter = new C7Adapter()
    let engine: RunningEngine | undefined
    let seeded: Seeded | undefined

    beforeAll(async () => {
      engine = await startEngine(ENGINE_IMAGE, "activity")
      const { url } = engine
      const world = await seedWorld(url)
      const scoped = await startedScoped(url)
      const subprocess = await subprocessWithLocalNote(url, scoped)
      await ensureNoVariableHistory(url, world.instanceIds[ENDED])
      seeded = {
        harness: {
          runtime: adapter.runtime({ endpoint: url, credentials: { kind: "none" } }),
          unreachableRuntime: adapter.runtime({
            endpoint: UNREACHABLE_URL,
            credentials: { kind: "none" },
          }),
          world,
        },
        scoped: InstanceId(scoped),
        subprocess: InstanceId(subprocess),
      }
    })

    afterAll(async () => {
      await engine?.stop()
    })

    function started(): Seeded {
      return seeded ?? expect.fail("the engine did not start")
    }

    new ConformanceKit(test).registerRuntimeLaws(
      () => Promise.resolve(started().harness),
      ConformanceKit.runtimeLaws().filter(({ name }) =>
        LAWS_OF_RUNNING_AND_UNKNOWN_INSTANCES.includes(name),
      ),
    )

    test("variables: an execution that is no instance has none to read, and its instance's own leave the variable local to it out", async () => {
      const { harness, scoped, subprocess } = started()
      const { runtime } = harness

      const [own, ofExecution, namedOfExecution, detailOfExecution] = await Promise.all([
        runtime.getInstanceVariables(scoped),
        runtime.getInstanceVariables(subprocess),
        runtime.getInstanceVariables(subprocess, "subNote"),
        runtime.getInstanceDetail(subprocess),
      ])

      expect(own).toStrictEqual([
        {
          name: "route",
          scope: { kind: "instance" },
          valueJson: '"review"',
          truncated: false,
          kind: "string",
          type: "String",
        },
      ])
      expect(ofExecution).toBeUndefined()
      expect(namedOfExecution).toBeUndefined()
      expect(detailOfExecution).toBeUndefined()
    })

    test("variables: an ended instance's own, which this history does not record, fail as unsupported, never as none", async () => {
      const { harness } = started()
      const ended = harness.world.instanceIds[ENDED]

      const failures = await Promise.all(
        [undefined, "route"].map((name) =>
          harness.runtime.getInstanceVariables(ended, name).then(
            (answer) => answer,
            (error: unknown) => error,
          ),
        ),
      )

      expect(
        failures.map((failure) => (RuntimeError.is(failure) ? failure.failure : failure)),
      ).toStrictEqual(["unsupported", "unsupported"])
    })
  },
)
