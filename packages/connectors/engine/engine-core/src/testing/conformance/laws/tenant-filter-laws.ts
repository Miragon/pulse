import { BpmnProcessId, ElementId, TenantId, type InstanceId } from "../../../model/ids.js"
import type {
  IncidentFilter,
  InstanceFilter,
  JobFilter,
  TaskFilter,
} from "../../../model/queries.js"
import type { DefinitionRef } from "../../../model/read-models.js"
import { Ensure } from "../ensure.js"
import { TENANT_CASE, type TenantConformanceCase, type TenantHarness } from "../tenant-harness.js"
import {
  WORLD_TENANT,
  WORLD_TENANT_CLAIM,
  type TenantInstanceAlias,
} from "../world/tenant-world.js"
import { WORLD_ELEMENT, WORLD_PROCESS } from "../world/world.js"
import { WindowInstants } from "./window-instants.js"

const PAGE = { limit: 50 } as const
const LABEL = BpmnProcessId(WORLD_PROCESS.label)
const DISPATCH = BpmnProcessId(WORLD_PROCESS.dispatch)
const ORDER = BpmnProcessId(WORLD_PROCESS.order)
const CLAIM = BpmnProcessId(WORLD_TENANT_CLAIM.process)
const NORTH = TenantId(WORLD_TENANT.north)
const SOUTH = TenantId(WORLD_TENANT.south)
const SOUTH_FIRST: TenantInstanceAlias = "LBL-S-1"
const RENDER = ElementId(WORLD_ELEMENT.renderLabel)
const CHECK = ElementId(WORLD_TENANT_CLAIM.elementId)

type Expectation<Filter> = readonly [Filter, readonly InstanceId[]]

interface Runs {
  readonly north: InstanceId
  readonly south: readonly [InstanceId, InstanceId]
  readonly label: readonly InstanceId[]
  readonly claim: InstanceId
}

interface WindowsAroundTheLabelInEveryTenant {
  readonly started: Pick<InstanceFilter, "startedAfter" | "startedBefore">
  readonly raised: Pick<IncidentFilter, "createdAfter" | "createdBefore">
}

class TenantFilters {
  static async runs(harness: TenantHarness, law: string): Promise<Runs> {
    const { runtime, world, tenantWorld } = harness
    const filter = { definitionId: world.definitionIds["label@1"] }
    const label = (await runtime.searchInstances(filter, PAGE)).items.map(({ id }) => id)
    Ensure.that(label.length === 1, law, `label@1 runs ${String(label.length)} instances, not 1`)
    const { instanceIds } = tenantWorld
    return {
      north: instanceIds["LBL-N-1"],
      south: [instanceIds["LBL-S-1"], instanceIds["LBL-S-2"]],
      label,
      claim: instanceIds["CLM-N-1"],
    }
  }

  static async windows(
    harness: TenantHarness,
    law: string,
  ): Promise<WindowsAroundTheLabelInEveryTenant> {
    const { runtime } = harness
    const [instances, incidents] = await Promise.all([
      runtime.searchInstances({ bpmnProcessId: LABEL }, PAGE),
      runtime.searchIncidents({ bpmnProcessId: LABEL }, PAGE),
    ])
    const starts = instances.items.map(({ startedAt }) => startedAt)
    const raises = incidents.items.map(({ createdAt }) => createdAt)
    const started = WindowInstants.of(starts, law, "run of the label")
    const raised = WindowInstants.of(raises, law, "incident of the label")
    return {
      started: {
        startedAfter: WindowInstants.earlier(started.first),
        startedBefore: WindowInstants.later(started.last),
      },
      raised: {
        createdAfter: WindowInstants.earlier(raised.first),
        createdBefore: WindowInstants.later(raised.last),
      },
    }
  }

  static instances(
    harness: TenantHarness,
    runs: Runs,
    windows: WindowsAroundTheLabelInEveryTenant,
  ): Expectation<InstanceFilter>[] {
    const { definitionIds } = harness.tenantWorld
    const { north, south, label, claim } = runs
    const running = { lifecycle: "running" } as const
    return [
      [{ bpmnProcessId: LABEL, tenantId: NORTH }, [north]],
      [{ bpmnProcessId: LABEL, tenantId: SOUTH }, south],
      [{ bpmnProcessId: LABEL, tenantId: null }, label],
      [{ tenantId: NORTH }, [north, claim]],
      [{ tenantId: SOUTH }, south],
      [{ bpmnProcessId: LABEL, tenantId: SOUTH, ...running, withIncident: true }, south],
      [{ bpmnProcessId: LABEL, tenantId: SOUTH, ...running, withIncident: false }, []],
      [{ tenantId: SOUTH, withIncident: false }, []],
      [{ tenantId: SOUTH, businessKey: SOUTH_FIRST }, [south[0]]],
      [{ tenantId: null, businessKey: SOUTH_FIRST }, []],
      [{ tenantId: null, businessKey: "ORD-1003" }, [harness.world.instanceIds["ORD-1003"]]],
      [{ bpmnProcessId: LABEL, tenantId: SOUTH, ...windows.started }, south],
      [{ definitionId: definitionIds["south/label@2"], tenantId: SOUTH }, [south[1]]],
      [{ definitionId: definitionIds["south/label@2"], tenantId: NORTH }, []],
      [{ bpmnProcessId: DISPATCH, tenantId: null }, [harness.world.instanceIds["DSP-3001"]]],
      [{ bpmnProcessId: DISPATCH, tenantId: NORTH }, []],
    ]
  }

  static incidents(
    harness: TenantHarness,
    runs: Runs,
    windows: WindowsAroundTheLabelInEveryTenant,
  ): Expectation<IncidentFilter>[] {
    const { definitionIds } = harness.tenantWorld
    const { north, south, label } = runs
    const failing = harness.world.instanceIds["ORD-1002"]
    return [
      [{ bpmnProcessId: LABEL, tenantId: NORTH }, [north]],
      [{ bpmnProcessId: LABEL, tenantId: SOUTH }, south],
      [{ bpmnProcessId: LABEL, tenantId: null }, label],
      [{ bpmnProcessId: LABEL, tenantId: SOUTH, ...windows.raised }, south],
      [{ tenantId: NORTH }, [north]],
      [{ tenantId: SOUTH }, south],
      [{ definitionId: definitionIds["south/label@1"], tenantId: SOUTH }, [south[0]]],
      [{ definitionId: definitionIds["south/label@1"], tenantId: NORTH }, []],
      [{ instanceId: north, tenantId: SOUTH }, []],
      [{ instanceId: north, tenantId: null }, []],
      [{ instanceId: failing, tenantId: null }, [failing]],
      [{ bpmnProcessId: DISPATCH, tenantId: NORTH }, []],
    ]
  }

  static jobs(harness: TenantHarness, runs: Runs): Expectation<JobFilter>[] {
    const { definitionIds } = harness.tenantWorld
    const { north, south, label } = runs
    return [
      [{ bpmnProcessId: LABEL, tenantId: NORTH }, [north]],
      [{ bpmnProcessId: LABEL, tenantId: SOUTH }, south],
      [{ bpmnProcessId: LABEL, tenantId: SOUTH, withoutRetries: true }, south],
      [{ bpmnProcessId: LABEL, tenantId: null }, label],
      [{ tenantId: NORTH }, [north]],
      [{ tenantId: SOUTH }, south],
      [{ definitionId: definitionIds["south/label@2"], tenantId: SOUTH }, [south[1]]],
      [{ definitionId: definitionIds["south/label@2"], tenantId: NORTH }, []],
      [{ elementId: RENDER, tenantId: SOUTH }, south],
      [{ instanceId: north, tenantId: NORTH }, [north]],
      [{ instanceId: north, tenantId: SOUTH }, []],
      [{ bpmnProcessId: DISPATCH, tenantId: NORTH }, []],
    ]
  }

  static tasks(harness: TenantHarness, runs: Runs): Expectation<TaskFilter>[] {
    const { definitionIds } = harness.tenantWorld
    const { claim } = runs
    const review = harness.world.instanceIds["ORD-1001"]
    return [
      [{ bpmnProcessId: CLAIM, tenantId: NORTH }, [claim]],
      [{ bpmnProcessId: CLAIM, tenantId: SOUTH }, []],
      [{ bpmnProcessId: CLAIM, tenantId: null }, []],
      [{ bpmnProcessId: ORDER, tenantId: NORTH }, []],
      [{ tenantId: NORTH }, [claim]],
      [{ tenantId: SOUTH }, []],
      [{ definitionId: definitionIds["north/claim@1"], tenantId: NORTH }, [claim]],
      [{ definitionId: definitionIds["north/claim@1"], tenantId: SOUTH }, []],
      [{ elementId: CHECK, tenantId: NORTH }, [claim]],
      [{ elementId: CHECK, tenantId: null }, []],
      [{ instanceId: claim, tenantId: NORTH }, [claim]],
      [{ instanceId: claim, tenantId: null }, []],
      [{ instanceId: review, tenantId: null }, [review]],
      [{ instanceId: review, tenantId: NORTH }, []],
    ]
  }

  static namedTenants(
    refs: readonly DefinitionRef[],
    filter: InstanceFilter | IncidentFilter | JobFilter | TaskFilter,
    law: string,
  ): void {
    const others = refs.filter(({ tenantId }) => tenantId !== filter.tenantId)
    Ensure.that(
      others.length === 0,
      law,
      `${Ensure.describe(filter)} holds runs of ${Ensure.describe(others.map(({ id }) => id))}`,
    )
  }
}

const tenantInstances: TenantConformanceCase = {
  name: TENANT_CASE.tenantInstances,
  async run(harness) {
    const runs = await TenantFilters.runs(harness, this.name)
    const windows = await TenantFilters.windows(harness, this.name)
    for (const [filter, expected] of TenantFilters.instances(harness, runs, windows)) {
      const what = `${this.name} (${Ensure.describe(filter)})`
      const found = (await harness.runtime.searchInstances(filter, PAGE)).items
      Ensure.sameSet(
        found.map(({ id }) => id),
        expected,
        what,
      )
      TenantFilters.namedTenants(
        found.map(({ definition }) => definition),
        filter,
        this.name,
      )
      const counted = Ensure.describe(await harness.runtime.countInstances(filter))
      const exact = Ensure.describe({ count: expected.length })
      Ensure.that(counted === exact, what, `counted ${counted}, expected ${exact}`)
    }
  },
}

const tenantIncidents: TenantConformanceCase = {
  name: TENANT_CASE.tenantIncidents,
  async run(harness) {
    const runs = await TenantFilters.runs(harness, this.name)
    const windows = await TenantFilters.windows(harness, this.name)
    for (const [filter, expected] of TenantFilters.incidents(harness, runs, windows)) {
      const found = (await harness.runtime.searchIncidents(filter, PAGE)).items
      Ensure.sameSet(
        found.map(({ instanceId }) => instanceId),
        expected,
        `${this.name} (${Ensure.describe(filter)})`,
      )
      TenantFilters.namedTenants(
        found.map(({ definition }) => definition),
        filter,
        this.name,
      )
    }
  },
}

const tenantJobs: TenantConformanceCase = {
  name: TENANT_CASE.tenantJobs,
  async run(harness) {
    const runs = await TenantFilters.runs(harness, this.name)
    for (const [filter, expected] of TenantFilters.jobs(harness, runs)) {
      const what = `${this.name} (${Ensure.describe(filter)})`
      const found = (await harness.runtime.searchJobs(filter, PAGE)).items
      Ensure.sameSet(
        found.map(({ instanceId }) => instanceId ?? "no instance"),
        expected,
        what,
      )
      TenantFilters.namedTenants(
        found.flatMap(({ definition }) => (definition === undefined ? [] : [definition])),
        filter,
        this.name,
      )
      const counted = Ensure.describe(await harness.runtime.countJobs(filter))
      const exact = Ensure.describe({ count: expected.length })
      Ensure.that(counted === exact, what, `counted ${counted}, expected ${exact}`)
    }
  },
}

const tenantTasks: TenantConformanceCase = {
  name: TENANT_CASE.tenantTasks,
  async run(harness) {
    const runs = await TenantFilters.runs(harness, this.name)
    for (const [filter, expected] of TenantFilters.tasks(harness, runs)) {
      const what = `${this.name} (${Ensure.describe(filter)})`
      const found = (await harness.runtime.searchOpenTasks(filter, PAGE)).items
      Ensure.sameSet(
        found.map(({ instanceId }) => instanceId ?? "no instance"),
        expected,
        what,
      )
      TenantFilters.namedTenants(
        found.flatMap(({ definition }) => (definition === undefined ? [] : [definition])),
        filter,
        this.name,
      )
      const counted = Ensure.describe(await harness.runtime.countOpenTasks(filter))
      const exact = Ensure.describe({ count: expected.length })
      Ensure.that(counted === exact, what, `counted ${counted}, expected ${exact}`)
    }
  },
}

export const TENANT_FILTER_LAWS: readonly TenantConformanceCase[] = [
  tenantInstances,
  tenantIncidents,
  tenantJobs,
  tenantTasks,
]
