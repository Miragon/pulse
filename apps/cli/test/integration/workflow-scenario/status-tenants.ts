/**
 * A key in two tenants on the real engine (W2-6 of #689): the key is deployed without a tenant and
 * once in each of two tenants, an instance of each at an incident of its own. `pulse status` lists
 * a group per process, each step's retry narrowed to it (`--tenant-id`, `--without-tenant-id`), and
 * `pulse retry` by key retries exactly that process: one tenant's incident, then the one without a
 * tenant, while the other tenant's stays open.
 */

import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { expect, it } from "vitest"
import { argv } from "../support/catalog.js"
import { expectError, expectSuccess, required } from "../support/expect.js"
import type { DeployOutput, WorkflowScenario } from "./suite.js"

const KEY = "tenant-retry"
const NORTH = "pulse-north"
const SOUTH = "pulse-south"

const BPMN = `<?xml version="1.0" encoding="UTF-8"?>
<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:camunda="http://camunda.org/schema/1.0/bpmn" id="tenants" targetNamespace="https://example.com/tenants">
  <bpmn:process id="${KEY}" isExecutable="true" camunda:historyTimeToLive="1">
    <bpmn:startEvent id="tr-start" /><bpmn:sequenceFlow id="tr1" sourceRef="tr-start" targetRef="print" />
    <bpmn:serviceTask id="print" camunda:asyncBefore="true" camunda:expression="\${fail ? missingBean.run() : true}">
      <bpmn:extensionElements><camunda:failedJobRetryTimeCycle>R1/PT1S</camunda:failedJobRetryTimeCycle></bpmn:extensionElements>
    </bpmn:serviceTask>
    <bpmn:sequenceFlow id="tr2" sourceRef="print" targetRef="tr-hold" />
    <bpmn:userTask id="tr-hold" /><bpmn:sequenceFlow id="tr3" sourceRef="tr-hold" targetRef="tr-end" />
    <bpmn:endEvent id="tr-end" />
  </bpmn:process>
</bpmn:definitions>
`

interface Group {
  readonly tenantId?: string
  readonly next: string
  readonly nextNote?: string
}

interface Retried {
  readonly incidents: readonly { readonly processInstanceId: string; readonly result: string }[]
}

export function registerStatusTenants(scenario: WorkflowScenario): void {
  const { cli } = scenario
  /** The instance of each process: none for the key's without a tenant. */
  const instances = new Map<string | undefined, string>()

  async function openIncidents(): Promise<string[]> {
    const listed = expectSuccess(
      await cli(argv("incident list", [], { processDefinitionKeyIn: KEY })),
    ).json<{ processInstanceId: string }[]>()
    return listed.map(({ processInstanceId }) => processInstanceId).sort()
  }

  async function fixed(tenant: string | undefined): Promise<string> {
    const id = required(instances.get(tenant), `the instance in ${tenant ?? "no tenant"}`)
    expectSuccess(
      await cli(argv("process-instance set-variable", [id, "fail"], { value: "false" })),
    )
    return id
  }

  it("deploys a key without a tenant, then in two tenants, an instance of each at an incident", async () => {
    const dir = join(scenario.workdir(), "tenants")
    await mkdir(dir)
    await writeFile(join(dir, `${KEY}.bpmn`), BPMN)
    for (const tenant of [undefined, NORTH, SOUTH]) {
      const deployed = expectSuccess(
        await cli([
          "deploy",
          dir,
          "--name",
          `tenants-${tenant ?? "none"}`,
          ...(tenant === undefined ? [] : ["--tenant-id", tenant]),
          "--start",
          "--var",
          "fail=true",
        ]),
      ).json<DeployOutput>()
      const id = required(deployed.instance?.id, "the started instance")
      instances.set(tenant, id)
      expectError(await cli(["wait", id, "--wait-timeout", "30s"]), "INCIDENT", 9)
    }
    expect(await openIncidents()).toEqual([...instances.values()].sort())
  })

  it("lists a group per process in status, each retry narrowed to its process", async () => {
    const status = expectSuccess(await cli(["status", "--process-definition-key", KEY])).json<{
      incidents: readonly Group[]
    }>()
    const retry = `pulse retry --process-definition-key ${KEY} --activity-id print`
    const groups = status.incidents.map(({ tenantId, next, nextNote }) => ({
      tenantId,
      next,
      nextNote,
    }))
    expect(groups.toSorted((left, right) => left.next.localeCompare(right.next))).toEqual([
      { tenantId: NORTH, next: `${retry} --tenant-id ${NORTH} --dry-run`, nextNote: undefined },
      { tenantId: SOUTH, next: `${retry} --tenant-id ${SOUTH} --dry-run`, nextNote: undefined },
      { tenantId: undefined, next: `${retry} --without-tenant-id --dry-run`, nextNote: undefined },
    ])
  })

  it("retries one tenant's incident by key, the other tenant's and the one without stay open", async () => {
    const north = await fixed(NORTH)
    const byKey = ["retry", "--process-definition-key", KEY, "--activity-id", "print"]
    const preview = expectSuccess(await cli([...byKey, "--tenant-id", NORTH, "--dry-run"])).json<{
      plan: unknown
    }>()
    expect(preview.plan).toMatchObject({ mode: "definition", tenantId: NORTH, incidents: 1 })

    const retried = expectSuccess(
      await cli([...byKey, "--tenant-id", NORTH, "--now", "--yes"]),
    ).json<Retried>()

    expect(retried.incidents).toEqual([
      expect.objectContaining({ processInstanceId: north, result: "succeeded" }),
    ])
    const rest = [instances.get(undefined), instances.get(SOUTH)].map(String).sort()
    expect(await openIncidents()).toEqual(rest)
  })

  it("retries the key's incident without a tenant alone, never a tenant's", async () => {
    const none = await fixed(undefined)

    const retried = expectSuccess(
      await cli([
        "retry",
        "--process-definition-key",
        KEY,
        "--without-tenant-id",
        "--now",
        "--yes",
      ]),
    ).json<Retried>()

    expect(retried.incidents).toEqual([
      expect.objectContaining({ processInstanceId: none, result: "succeeded" }),
    ])
    expect(await openIncidents()).toEqual([String(instances.get(SOUTH))])
    expectError(
      await cli(["retry", "--process-definition-key", KEY, "--tenant-id", "pulse-east", "--yes"]),
      "NOT_FOUND",
      5,
    )
  })
}
