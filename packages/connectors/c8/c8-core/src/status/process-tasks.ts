import {
  BpmnProcessId,
  DefinitionId,
  type ProcessRuntime,
  type TaskCount,
  type TaskFilter,
  type TenantId,
  type VersionSummary,
} from "@miragon/pulse-engine-core"
import { BpmnText } from "../mapping/bpmn-text.js"
import { XmlTags } from "../mapping/xml-tags.js"
import { FewAtOnce } from "../reading/few-at-once.js"
import { type CountedProcess, FailedJobs } from "./failed-jobs.js"
import type { NamedProcess } from "./status-tasks.js"
import { TextOrder } from "./text-order.js"

export type ProcessTaskCount = TaskCount | null

export interface TaskKinds {
  readonly mayHold: (elementId: string) => boolean
  readonly camunda: (elementId: string) => boolean
}

export interface CountedDiagram {
  readonly id: string
  readonly xml: string | null
}

export interface ProcessTasksAsk {
  readonly key: string
  readonly summaries: readonly VersionSummary[]
  readonly diagram?: CountedDiagram | undefined
  readonly troubled: readonly (TenantId | null)[]
  readonly tenants?: readonly (TenantId | null)[]
}

export type ReadVersions = (
  key: string,
  tenants: readonly (TenantId | null)[],
) => Promise<readonly VersionSummary[]>

export type ReadDiagram = (definitionId: string) => Promise<string | null>

export interface ProcessTaskReads {
  readonly runtime: ProcessRuntime
  readonly versions?: ReadVersions
  readonly diagram?: ReadDiagram
}

interface TenantScope {
  readonly filter: TaskFilter
  readonly held: readonly string[]
  readonly troubled: boolean
}

interface TenantRuns {
  readonly held: readonly string[]
  readonly troubled: boolean
}

interface Drawn {
  readonly task: boolean
  readonly camunda: boolean
}

interface TenantRow {
  readonly latest: { readonly tenantId: TenantId | null }
}

const NONE: TaskCount = { count: 0 }
const USER_TASK = "userTask"
const ONE_ROW = { limit: 1 }
const UNTOLD_KINDS: TaskKinds = { mayHold: () => true, camunda: () => true }
const UNTOLD_DRAWING: Drawn = { task: true, camunda: true }
const NO_RUNS: TenantRuns = { held: [], troubled: false }

export class ProcessTasks {
  static kinds(xml: string | null): TaskKinds {
    const readable = ProcessTasks.readable(xml)
    if (readable === null) {
      return UNTOLD_KINDS
    }
    const tags = BpmnText.tagsById(readable)
    const camunda = new Set(BpmnText.camundaUserTaskIds(readable))
    return {
      mayHold: (elementId) => (tags.get(elementId) ?? USER_TASK) === USER_TASK,
      camunda: (elementId) => !tags.has(elementId) || camunda.has(elementId),
    }
  }

  static troubledTenants(rows: readonly CountedProcess[]): (TenantId | null)[] {
    return ProcessTasks.tenantsIn(rows.filter((row) => FailedJobs.mayHold(row)))
  }

  static async of(runtime: ProcessRuntime, ask: ProcessTasksAsk): Promise<ProcessTaskCount> {
    const counts = await FewAtOnce.map(ProcessTasks.scopesOf(ask), (scope) =>
      ProcessTasks.ofTenant(runtime, scope, ask.diagram),
    )
    return ProcessTasks.sum(counts)
  }

  static async ofNamed(reads: ProcessTaskReads, named: NamedProcess): Promise<ProcessTaskCount> {
    const { runtime } = reads
    const tenants = ProcessTasks.tenantsIn(named.rows)
    if (tenants.length === 0) {
      const everywhere = { bpmnProcessId: BpmnProcessId(named.key) }
      return ProcessTasks.unjudged(runtime, everywhere, named.incidents)
    }
    const versions = reads.versions ?? ProcessTasks.versionsOver(runtime)
    const summaries = await versions(named.key, tenants)
    return ProcessTasks.of(runtime, {
      key: named.key,
      summaries,
      diagram: await ProcessTasks.diagramOf(reads, summaries),
      troubled: ProcessTasks.troubledTenants(named.rows),
      tenants,
    })
  }

  static sum(counts: readonly ProcessTaskCount[]): ProcessTaskCount {
    const known = counts.filter((counted): counted is TaskCount => counted !== null)
    if (known.length < counts.length) {
      return null
    }
    const count = known.reduce((total, counted) => total + counted.count, 0)
    return known.some(({ atLeast }) => atLeast === true) ? { count, atLeast: true } : { count }
  }

  static versionsOver(runtime: ProcessRuntime): ReadVersions {
    return async (key, tenants) => {
      const process = BpmnProcessId(key)
      const lists = await FewAtOnce.map(tenants, (tenant) => runtime.listVersions(process, tenant))
      return lists.flat().sort((left, right) => right.definition.version - left.definition.version)
    }
  }

  static diagramOver(runtime: ProcessRuntime): ReadDiagram {
    return (definitionId) =>
      runtime.getDiagramXml(DefinitionId(definitionId)).then(
        (xml) => xml ?? null,
        () => null,
      )
  }

  private static async diagramOf(
    reads: ProcessTaskReads,
    summaries: readonly VersionSummary[],
  ): Promise<CountedDiagram | undefined> {
    const runs = summaries.some(({ running }) => running > 0)
    const newest = runs ? summaries[0] : undefined
    if (newest === undefined) {
      return undefined
    }
    const id = newest.definition.id
    const read = reads.diagram ?? ProcessTasks.diagramOver(reads.runtime)
    return { id, xml: await read(id) }
  }

  private static readable(xml: string | null): string | null {
    return xml !== null && XmlTags.readable(xml) ? xml : null
  }

  private static drawnOf(diagram: CountedDiagram | undefined, held: readonly string[]): Drawn {
    if (diagram === undefined) {
      return UNTOLD_DRAWING
    }
    const readable = ProcessTasks.readable(diagram.xml)
    if (readable === null || held.some((version) => version !== diagram.id)) {
      return UNTOLD_DRAWING
    }
    return {
      task: [...BpmnText.tagsById(readable).values()].includes(USER_TASK),
      camunda: BpmnText.camundaUserTaskIds(readable).length > 0,
    }
  }

  private static async ofTenant(
    runtime: ProcessRuntime,
    { filter, held, troubled }: TenantScope,
    diagram: CountedDiagram | undefined,
  ): Promise<ProcessTaskCount> {
    if (held.length === 0) {
      return ProcessTasks.unjudged(runtime, filter, troubled)
    }
    const drawn = ProcessTasks.drawnOf(diagram, held)
    if (!drawn.task) {
      return NONE
    }
    const counted = await runtime.countOpenTasks(filter)
    if (!drawn.camunda) {
      return counted
    }
    return ProcessTasks.guarded(runtime, filter, counted, () =>
      ProcessTasks.runsCamundaTask(runtime, held, diagram?.xml ?? null),
    )
  }

  private static async unjudged(
    runtime: ProcessRuntime,
    filter: TaskFilter,
    troubled: boolean,
  ): Promise<ProcessTaskCount> {
    const counted = await runtime.countOpenTasks(filter)
    return ProcessTasks.guarded(runtime, filter, counted, () =>
      Promise.resolve(troubled || counted.count > 0),
    )
  }

  private static async guarded(
    runtime: ProcessRuntime,
    filter: TaskFilter,
    counted: TaskCount,
    runs: () => Promise<boolean>,
  ): Promise<ProcessTaskCount> {
    if (await ProcessTasks.listsOne(runtime, filter, counted)) {
      return counted
    }
    return (await runs()) ? null : counted
  }

  private static async listsOne(
    runtime: ProcessRuntime,
    filter: TaskFilter,
    counted: TaskCount,
  ): Promise<boolean> {
    if (counted.count === 0) {
      return false
    }
    const { items } = await runtime.searchOpenTasks(filter, ONE_ROW)
    return items.length > 0
  }

  private static async runsCamundaTask(
    runtime: ProcessRuntime,
    held: readonly string[],
    xml: string | null,
  ): Promise<boolean> {
    const { camunda } = ProcessTasks.kinds(xml)
    const versions = await FewAtOnce.map(held, (id) =>
      runtime.getElementStatistics(DefinitionId(id)),
    )
    return versions.some((statistics) =>
      statistics.some(({ elementId, active }) => active > 0 && camunda(elementId)),
    )
  }

  private static scopesOf({ key, summaries, troubled, tenants }: ProcessTasksAsk): TenantScope[] {
    const runs = new Map<TenantId | null, TenantRuns>(
      (tenants ?? []).map((tenantId) => [tenantId, NO_RUNS]),
    )
    for (const summary of summaries) {
      const tenantId = summary.definition.tenantId
      runs.set(tenantId, ProcessTasks.folded(runs.get(tenantId) ?? NO_RUNS, summary))
    }
    const shown = new Set(troubled)
    const bpmnProcessId = BpmnProcessId(key)
    return [...runs].map(([tenantId, tenant]) => ({
      filter: { bpmnProcessId, tenantId },
      held: tenant.held,
      troubled: tenant.troubled || shown.has(tenantId),
    }))
  }

  private static folded(known: TenantRuns, summary: VersionSummary): TenantRuns {
    const { definition, running, withIncident, incidents } = summary
    return {
      held: running > 0 ? [...known.held, definition.id] : known.held,
      troubled: known.troubled || withIncident > 0 || incidents > 0,
    }
  }

  private static tenantsIn(rows: readonly TenantRow[]): (TenantId | null)[] {
    const tenants = new Set(rows.map(({ latest }) => latest.tenantId))
    return [...tenants].sort((left, right) => ProcessTasks.byTenant(left, right))
  }

  private static byTenant(left: TenantId | null, right: TenantId | null): number {
    return TextOrder.tenants(left ?? undefined, right ?? undefined)
  }
}
