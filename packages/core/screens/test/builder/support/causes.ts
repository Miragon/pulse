import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  IncidentId,
  InstanceId,
  IsoTimestamp,
  TenantId,
  type DefinitionSummary,
  type Incident,
  type IncidentCount,
  type IncidentFilter,
} from "@miragon/pulse-engine-core"
import {
  CauseList,
  ScreenJson,
  type CauseIncident,
  type CauseListFacts,
  type CauseListReads,
  type CauseListRequest,
  type IncidentScan,
} from "../../../src/builder/index.js"
import type { CauseListData } from "../../../src/index.js"

export interface IncidentShape {
  readonly process?: string
  readonly tenantId?: string
  readonly elementId?: string
  readonly type?: string
  readonly message?: string
  readonly minutesAgo?: number
  readonly version?: number
  readonly name?: string
}

export interface SummaryShape {
  readonly tenantId?: string
  readonly atLeast?: true
  readonly name?: string
  readonly running?: number
  readonly withIncident?: number
}

export interface CauseWorld {
  readonly definitions?: readonly DefinitionSummary[]
  readonly items?: readonly CauseIncident[]
  readonly truncated?: boolean
  readonly count?: IncidentCount | Error
}

export interface CountedCauseReads {
  readonly reads: CauseListReads
  readonly calls: string[]
  readonly scans: (readonly [IncidentFilter, number])[]
  readonly counts: IncidentFilter[]
}

export class Causes {
  static readonly AS_OF = new Date("2026-12-08T10:00:00.000Z")
  static readonly LIMIT = 2_000
  static readonly DECLINED = "Card declined for order 17"

  static at(minutesAgo: number): IsoTimestamp {
    return IsoTimestamp(new Date(Causes.AS_OF.getTime() - minutesAgo * 60_000).toISOString())
  }

  static through(minutesAgo: number): IsoTimestamp {
    return IsoTimestamp(new Date(Date.parse(Causes.at(minutesAgo)) + 1).toISOString())
  }

  static incident(n: number, shape: IncidentShape = {}): Incident {
    const { process = "order", tenantId, version = 3, name } = shape
    return {
      id: IncidentId(`inc-${String(n).padStart(4, "0")}`),
      instanceId: InstanceId(`pi-${String(n).padStart(4, "0")}`),
      definition: {
        id: DefinitionId(`${process}:${version}`),
        bpmnProcessId: BpmnProcessId(process),
        tenantId: tenantId === undefined ? null : TenantId(tenantId),
        version,
        ...(name === undefined ? {} : { name }),
      },
      elementId: ElementId(shape.elementId ?? "charge"),
      type: shape.type ?? "failedJob",
      message: shape.message ?? Causes.DECLINED,
      createdAt: Causes.at(shape.minutesAgo ?? 120),
    }
  }

  static many(from: number, count: number, shape: IncidentShape = {}): Incident[] {
    return Array.from({ length: count }, (_, index) => Causes.incident(from + index, shape))
  }

  static summary(process: string, incidents: number, more: SummaryShape = {}): DefinitionSummary {
    return {
      latest: {
        id: DefinitionId(`${process}:4`),
        bpmnProcessId: BpmnProcessId(process),
        tenantId: more.tenantId === undefined ? null : TenantId(more.tenantId),
        version: 4,
        ...(more.name === undefined ? {} : { name: more.name }),
      },
      running: more.running ?? incidents + 10,
      withIncident: more.withIncident ?? incidents,
      incidents,
      ...(more.atLeast === undefined ? {} : { incidentsAtLeast: more.atLeast }),
    }
  }

  static scan(items: readonly CauseIncident[], truncated = false): IncidentScan {
    return { items, truncated }
  }

  static request(changes: Partial<CauseListRequest> = {}): CauseListRequest {
    return { limit: Causes.LIMIT, ...changes }
  }

  static facts(
    world: CauseWorld,
    request: CauseListRequest = Causes.request(),
    engine = "prod-a",
  ): CauseListFacts {
    return {
      engine,
      asOf: Causes.AS_OF,
      request,
      scan: Causes.scan(world.items ?? [], world.truncated),
      definitions: world.definitions ?? [],
    }
  }

  static data(world: CauseWorld, request?: CauseListRequest, engine?: string): CauseListData {
    return ScreenJson.causeList(CauseList.of(Causes.facts(world, request, engine)))
  }

  static reads(world: CauseWorld): CountedCauseReads {
    const calls: string[] = []
    const scans: (readonly [IncidentFilter, number])[] = []
    const counts: IncidentFilter[] = []
    const { count = { count: 0 } } = world
    return {
      calls,
      scans,
      counts,
      reads: {
        listDefinitions: () => {
          calls.push("listDefinitions")
          return Promise.resolve(world.definitions ?? [])
        },
        newestIncidents: (filter, limit) => {
          calls.push("newestIncidents")
          scans.push([filter, limit])
          return Promise.resolve(Causes.scan(world.items ?? [], world.truncated))
        },
        countIncidents: (filter) => {
          calls.push("countIncidents")
          counts.push(filter)
          return count instanceof Error ? Promise.reject(count) : Promise.resolve(count)
        },
      },
    }
  }
}
