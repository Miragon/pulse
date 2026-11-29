import type {
  IncidentDetails,
  IncidentId,
  InstanceDetail,
  InstanceId,
  InstanceSummary,
} from "@miragon/pulse-engine-core"
import type { InstanceListCode, InstanceReadCode } from "../format/instance-screen-data.js"
import { CalledProcesses } from "./called-processes.js"
import { CallLinks } from "./call-links.js"
import { Headline } from "./headline.js"
import { IncidentCards } from "./incident-cards.js"
import { InstanceMarkers } from "./instance-markers.js"
import type {
  CallerModel,
  InstanceFacts,
  InstanceScreenModel,
  InstanceScreenReads,
} from "./instance-screen-model.js"
import { InstanceTree } from "./instance-tree.js"
import { PathRows } from "./path-rows.js"
import { WaitRows } from "./wait-rows.js"

const NO_DETAILS: ReadonlyMap<IncidentId, IncidentDetails> = new Map()

export class InstanceScreen {
  static async read(
    engine: string,
    instanceId: InstanceId,
    reads: InstanceScreenReads,
    now: () => Date,
  ): Promise<InstanceScreenModel | undefined> {
    const asOf = now()
    const detail = await reads.getInstanceDetail(instanceId)
    if (detail === undefined) {
      return undefined
    }
    const { definition, parentInstanceId } = detail.instance
    const diagram = reads.getDiagramXml(definition.id).catch(() => undefined)
    const [diagramXml, calledProcesses, caller] = await Promise.all([
      diagram,
      CalledProcesses.read(reads, definition, diagram),
      InstanceScreen.callerOf(reads, parentInstanceId),
    ])
    return InstanceScreen.of({ engine, asOf, detail, diagramXml, calledProcesses, caller })
  }

  static of(facts: InstanceFacts): InstanceScreenModel {
    const { detail } = facts
    const tree = new InstanceTree(detail)
    const incidents = new IncidentCards(detail, tree, facts.fullDetails ?? NO_DETAILS).cards()
    const caller = InstanceScreen.callerModel(detail.instance, facts.caller)
    return {
      engine: facts.engine,
      asOf: facts.asOf,
      instance: detail.instance,
      caller,
      headline: Headline.of(detail.instance, incidents, tree, detail.truncated.incidents),
      markers: InstanceMarkers.of(detail, tree, facts.diagramXml),
      calls: CallLinks.of(facts.calledProcesses ?? [], detail).links(),
      incidents,
      waits: WaitRows.of(detail, tree, facts.diagramXml),
      path: PathRows.of(detail),
      variables: detail.variables,
      cut: InstanceScreen.cut(detail.truncated),
      unread: InstanceScreen.unread(facts, caller),
    }
  }

  private static cut(truncated: InstanceDetail["truncated"]): InstanceListCode[] {
    const { path, incidents, waitStates, variables } = truncated
    return [
      ...(path ? (["path"] as const) : []),
      ...(incidents ? (["incidents"] as const) : []),
      ...(waitStates ? (["waits"] as const) : []),
      ...(variables ? (["variables"] as const) : []),
    ]
  }

  private static async callerOf(
    reads: InstanceScreenReads,
    parentId: InstanceId | undefined,
  ): Promise<InstanceSummary | null | undefined> {
    if (parentId === undefined) {
      return undefined
    }
    const page = await reads
      .searchInstances({ instanceIds: [parentId] }, { limit: 1 })
      .catch(() => undefined)
    return page?.items[0] ?? null
  }

  private static callerModel(
    instance: InstanceSummary,
    caller: InstanceSummary | null | undefined,
  ): CallerModel | undefined {
    const instanceId = instance.parentInstanceId
    if (instanceId === undefined) {
      return undefined
    }
    const read = caller !== undefined
    return { instanceId, read, found: caller?.id === instanceId ? caller : undefined }
  }

  private static unread(facts: InstanceFacts, caller: CallerModel | undefined): InstanceReadCode[] {
    const callerUnread = caller?.read === true && caller.found === undefined
    return [
      ...(facts.diagramXml === undefined ? (["diagram"] as const) : []),
      ...(facts.calledProcesses === undefined ? (["calledProcesses"] as const) : []),
      ...(callerUnread ? (["caller"] as const) : []),
    ]
  }
}
