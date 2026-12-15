import {
  NEUTRAL_DIAGRAMS,
  WORLD_CALL,
  WORLD_DEPLOYMENTS,
  WORLD_ELEMENT,
  WORLD_LOCAL_VARIABLE,
  WORLD_PROCESS,
  WORLD_SECOND_TOKEN,
  WORLD_TASK_ASSIGNEE,
  type BulkInstanceAlias,
  type CommandInstanceAlias,
  type DeploymentAlias,
  type InstanceAlias,
  type InstanceCancelAlias,
  type MigrationInstanceAlias,
  type WorldDeployment,
  type WorldInstance,
  type WorldProcess,
} from "../conformance/world/world.js"
import {
  WORLD_TENANT,
  type WorldTenantDeployment,
  type WorldTenantInstance,
} from "../conformance/world/tenant-world.js"
import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  IsoTimestamp,
  TenantId,
} from "../../model/ids.js"
import type {
  DefinitionRef,
  ElementRun,
  InstanceSummary,
  Variable,
} from "../../model/read-models.js"
import type { FakeDefinition, FakeIncident, FakeInstance } from "./fake-engine-state.js"
import { FakeFailures } from "./fake-failures.js"
import { FakeWorldValues } from "./fake-world-values.js"

const STARTED_AT = IsoTimestamp("2026-10-21T08:00:00Z")
const ENDED_AT = IsoTimestamp("2026-10-21T08:00:01Z")
const DISPATCH_REQUESTED = "Event_DispatchRequested"
const LABEL_REQUESTED = "Event_LabelRequested"
const PROCESS_NAMES = {
  order: "Order fulfillment",
  dispatch: "Dispatch order",
  label: "Print label",
} as const

const LOCAL_VARIABLE: Variable = {
  name: WORLD_LOCAL_VARIABLE.name,
  scope: { kind: "element", elementId: ElementId(WORLD_LOCAL_VARIABLE.elementId) },
  valueJson: JSON.stringify(WORLD_LOCAL_VARIABLE.value),
  truncated: false,
  type: "String",
  kind: "string",
}

export type ReadWorldTenantDeployment = Pick<WorldTenantDeployment, "tenant" | "version"> & {
  readonly process: WorldProcess
}

export type AnyWorldInstance = WorldInstance<
  | InstanceAlias
  | CommandInstanceAlias
  | InstanceCancelAlias
  | BulkInstanceAlias
  | MigrationInstanceAlias
>

export interface Simulated {
  readonly instances: FakeInstance[]
  readonly incidents: FakeIncident[]
}

interface LabelRun {
  readonly id: InstanceId
  readonly definition: DefinitionRef
  readonly variables: readonly Variable[]
  readonly extra: Partial<InstanceSummary>
  readonly callActivity?: ElementId
}

export class FakeWorldSimulation {
  static definitionOf(alias: DeploymentAlias): FakeDefinition {
    const deployment = WORLD_DEPLOYMENTS.find((candidate) => candidate.alias === alias)
    if (deployment === undefined) {
      throw new RangeError(`unknown deployment ${alias}`)
    }
    const bpmnProcessId = WORLD_PROCESS[deployment.process]
    return FakeWorldSimulation.deployed(deployment, `${bpmnProcessId}:${deployment.version}`, null)
  }

  static tenantDefinitionOf(deployment: ReadWorldTenantDeployment): FakeDefinition {
    const tenantId = WORLD_TENANT[deployment.tenant]
    const bpmnProcessId = WORLD_PROCESS[deployment.process]
    return FakeWorldSimulation.deployed(
      deployment,
      `${tenantId}:${bpmnProcessId}:${deployment.version}`,
      TenantId(tenantId),
    )
  }

  simulate(world: AnyWorldInstance): Simulated {
    const definition = FakeWorldSimulation.definitionOf(world.deployment).ref
    return world.deployment === "dispatch@1"
      ? this.simulateDispatch(world, definition)
      : this.simulateOrder(world, definition)
  }

  simulateTenantLabel(instance: WorldTenantInstance, definition: DefinitionRef): Simulated {
    const id = InstanceId(`fake-${instance.businessKey}`)
    const variables = this.variablesOf(instance.variables)
    return this.labelRun({
      id,
      definition,
      variables,
      extra: { businessKey: instance.businessKey },
    })
  }

  private variablesOf(values: WorldInstance["variables"]): Variable[] {
    return Object.entries(values).map(([name, value]) => ({
      name,
      scope: { kind: "instance" },
      truncated: false,
      ...FakeWorldValues.of(value),
    }))
  }

  private pathOf(ended: readonly string[], open?: string): ElementRun[] {
    const done = ended.map((elementId) => ({
      elementId: ElementId(elementId),
      startedAt: STARTED_AT,
      endedAt: ENDED_AT,
      canceled: false,
    }))
    return open === undefined
      ? done
      : [...done, { elementId: ElementId(open), startedAt: ENDED_AT, canceled: false }]
  }

  private summaryOf(
    world: AnyWorldInstance,
    definition: DefinitionRef,
    extra: Partial<InstanceSummary>,
  ): InstanceSummary {
    return {
      id: InstanceId(`fake-${world.businessKey}`),
      definition,
      state: "running",
      hasIncident: false,
      businessKey: world.businessKey,
      startedAt: STARTED_AT,
      ...extra,
    }
  }

  private simulateExpressOrder(
    world: AnyWorldInstance,
    definition: DefinitionRef,
    variables: readonly Variable[],
  ): Simulated {
    const summary = this.summaryOf(world, definition, { state: "completed", endedAt: ENDED_AT })
    return {
      instances: [
        {
          summary,
          activeElementIds: [],
          waitStates: [],
          variables,
          path: this.pathOf([
            WORLD_ELEMENT.orderReceived,
            WORLD_ELEMENT.route,
            WORLD_ELEMENT.shippedExpress,
          ]),
        },
      ],
      incidents: [],
    }
  }

  private simulateOrder(world: AnyWorldInstance, definition: DefinitionRef): Simulated {
    const variables = this.variablesOf(world.variables)
    if (world.variables.route === "express") {
      return this.simulateExpressOrder(world, definition, variables)
    }
    if (world.variables.route === "charge") {
      const summary = this.summaryOf(world, definition, { hasIncident: true })
      const incident = FakeFailures.of(summary.id, definition, WORLD_ELEMENT.chargePayment)
      const elementId = ElementId(WORLD_ELEMENT.chargePayment)
      const waitStates = [
        {
          kind: "asyncContinuation",
          instanceId: summary.id,
          elementId,
          retriesLeft: 0,
          incidentId: incident.incident.id,
        },
      ] as const
      return {
        instances: [
          {
            summary,
            activeElementIds: [elementId],
            waitStates,
            variables,
            path: this.pathOf([WORLD_ELEMENT.orderReceived, WORLD_ELEMENT.route], elementId),
          },
        ],
        incidents: [incident],
      }
    }
    const summary = this.summaryOf(world, definition, {})
    const elementId = ElementId(WORLD_ELEMENT.reviewOrder)
    const tokens = world.businessKey === WORLD_SECOND_TOKEN.instance ? 2 : 1
    const assignee = WORLD_TASK_ASSIGNEE
    const wait = { kind: "userTask", instanceId: summary.id, elementId, assignee } as const
    const path = this.pathOf([WORLD_ELEMENT.orderReceived, WORLD_ELEMENT.route], elementId)
    const local = world.businessKey === WORLD_LOCAL_VARIABLE.instance ? [LOCAL_VARIABLE] : []
    return {
      instances: [
        {
          summary,
          activeElementIds: Array.from({ length: tokens }, () => elementId),
          waitStates: Array.from({ length: tokens }, () => wait),
          variables: [...variables, ...local],
          path: tokens === 1 ? path : [...path, ...path.slice(-1)],
        },
      ],
      incidents: [],
    }
  }

  private simulateDispatch(world: AnyWorldInstance, definition: DefinitionRef): Simulated {
    const parent = this.summaryOf(world, definition, { hasIncident: true })
    const label = FakeWorldSimulation.definitionOf("label@1").ref
    const callActivity = ElementId(WORLD_ELEMENT.printShippingLabel)
    const variables = this.variablesOf(world.variables)
    const id = InstanceId(`fake-label-of-${world.businessKey}`)
    const extra = { parentInstanceId: parent.id }
    const child = this.labelRun({ id, definition: label, variables, extra, callActivity })
    return {
      instances: [
        {
          summary: parent,
          activeElementIds: [callActivity],
          waitStates: [],
          variables,
          path: this.pathOf([DISPATCH_REQUESTED], callActivity),
        },
        ...child.instances,
      ],
      incidents: child.incidents,
    }
  }

  private labelRun({ id, definition, variables, extra, callActivity }: LabelRun): Simulated {
    const summary: InstanceSummary = {
      id,
      definition,
      state: "running",
      hasIncident: true,
      startedAt: STARTED_AT,
      ...extra,
    }
    const incident = FakeFailures.of(id, definition, WORLD_ELEMENT.renderLabel)
    const renderLabel = ElementId(WORLD_ELEMENT.renderLabel)
    const wait = { kind: "asyncContinuation", instanceId: id, elementId: renderLabel } as const
    const run = {
      summary,
      activeElementIds: [renderLabel],
      waitStates: [{ ...wait, retriesLeft: 0, incidentId: incident.incident.id }],
      variables,
      path: this.pathOf([LABEL_REQUESTED], renderLabel),
    }
    return {
      instances: [callActivity === undefined ? run : { ...run, calledFromElementId: callActivity }],
      incidents: [incident],
    }
  }

  private static deployed(
    deployment: Pick<WorldDeployment, "process" | "version">,
    id: string,
    tenantId: TenantId | null,
  ): FakeDefinition {
    return {
      ref: {
        id: DefinitionId(id),
        bpmnProcessId: BpmnProcessId(WORLD_PROCESS[deployment.process]),
        tenantId,
        version: deployment.version,
        name: PROCESS_NAMES[deployment.process],
      },
      xml: NEUTRAL_DIAGRAMS[deployment.process],
      calls:
        deployment.process === WORLD_CALL.caller
          ? [
              {
                elementId: ElementId(WORLD_CALL.elementId),
                bpmnProcessId: BpmnProcessId(WORLD_PROCESS[WORLD_CALL.called]),
              },
            ]
          : [],
    }
  }
}
