import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  IsoTimestamp,
} from "../../model/ids.js"
import type { DefinitionRef, InstanceSummary } from "../../model/read-models.js"
import type { SeededJobWorld } from "../conformance/job-harness.js"
import { INVOICE_DIAGRAM } from "../conformance/world/invoice-diagram.js"
import {
  WORLD_JOB,
  WORLD_JOB_INSTANCES,
  type JobInstanceAlias,
  type WorldJobInstance,
} from "../conformance/world/job-world.js"
import type { FakeDefinition, FakeInstance } from "./fake-engine-state.js"

const STARTED_AT = IsoTimestamp("2026-10-21T08:00:00Z")
const ENDED_AT = IsoTimestamp("2026-10-21T08:00:01Z")
const SEND = ElementId(WORLD_JOB.elementId)

export interface FakeJobWorldRun {
  readonly definition: FakeDefinition
  readonly instances: readonly FakeInstance[]
  readonly jobWorld: SeededJobWorld
}

export class FakeJobWorld {
  static simulated(): FakeJobWorldRun {
    const definition = FakeJobWorld.definition()
    const instances = WORLD_JOB_INSTANCES.map((job) => FakeJobWorld.runOf(job, definition.ref))
    const instanceIds = Object.fromEntries(
      instances.map(({ summary }) => [summary.businessKey, summary.id]),
    ) as Record<JobInstanceAlias, InstanceId>
    return { definition, instances, jobWorld: { definitionId: definition.ref.id, instanceIds } }
  }

  private static definition(): FakeDefinition {
    return {
      ref: {
        id: DefinitionId(`${WORLD_JOB.process}:1`),
        bpmnProcessId: BpmnProcessId(WORLD_JOB.process),
        tenantId: null,
        version: 1,
        name: "Send invoice",
      },
      xml: INVOICE_DIAGRAM,
      calls: [],
    }
  }

  private static runOf(job: WorldJobInstance, definition: DefinitionRef): FakeInstance {
    const summary: InstanceSummary = {
      id: InstanceId(`fake-${job.businessKey}`),
      definition,
      state: "running",
      hasIncident: false,
      businessKey: job.businessKey,
      startedAt: STARTED_AT,
    }
    if (job.outcome === "retriesLeft") {
      const retriesLeft = WORLD_JOB.retriesLeft
      const wait = { kind: "asyncContinuation", instanceId: summary.id, elementId: SEND } as const
      return {
        summary,
        activeElementIds: [SEND],
        waitStates: [{ ...wait, retriesLeft }],
        variables: [],
      }
    }
    const state = job.outcome === "completed" ? "completed" : "terminated"
    return {
      summary: { ...summary, state, endedAt: ENDED_AT },
      activeElementIds: [],
      waitStates: [],
      variables: [],
    }
  }
}
