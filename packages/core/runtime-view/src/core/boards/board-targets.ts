import type {
  BoardTarget,
  BoardTile,
  BoardView,
  InstanceListFilter,
  ProcessDiagramTile,
} from "../protocol/index.js"

const DIAGRAM_SCOPES: readonly string[] = ["running", "withIncident"]

export class BoardTargets {
  private readonly tiles: readonly BoardTile[]

  constructor(private readonly view: BoardView) {
    this.tiles = view.rows.flat()
  }

  showsInstance(engine: string, instanceId: string): boolean {
    return this.tiles.some((tile) => {
      if (tile.kind === "instanceList") {
        return tile.groups.some(
          (group) =>
            group.engine === engine &&
            (group.instances ?? []).some((instance) => instance.id === instanceId),
        )
      }
      return (
        tile.kind === "incidentList" &&
        tile.groups.some(
          (group) =>
            group.engine === engine &&
            (group.incidents ?? []).some((incident) => incident.instanceId === instanceId),
        )
      )
    })
  }

  showsProcess(
    engine: string,
    process: Pick<BoardTarget, "bpmnProcessId" | "tenantId">,
    filter: InstanceListFilter,
  ): boolean {
    if (filter.variables !== undefined) {
      return false
    }
    const { bpmnProcessId, tenantId } = process
    const listed = this.targets().some(
      (target) =>
        target.engine === engine &&
        target.bpmnProcessId === bpmnProcessId &&
        target.tenantId === tenantId &&
        BoardTargets.sameFilter(target.filter, filter),
    )
    return (
      listed ||
      (bpmnProcessId !== undefined &&
        this.diagrams(engine, bpmnProcessId, tenantId).some((tile) => this.draws(tile, filter)))
    )
  }

  reaches(engine: string): boolean {
    return this.view.engines.some(
      (status) => status.name === engine && status.state !== "notConfigured",
    )
  }

  configures(engine: string): boolean {
    return this.view.engines.some(
      (status) => status.name === engine && status.problem?.needsCredentials === true,
    )
  }

  private static sameFilter(offered: InstanceListFilter, asked: InstanceListFilter): boolean {
    return (
      offered.scope === asked.scope &&
      offered.elementId === asked.elementId &&
      offered.businessKey === asked.businessKey
    )
  }

  private diagrams(
    engine: string,
    bpmnProcessId: string,
    tenantId: string | undefined,
  ): readonly ProcessDiagramTile[] {
    return this.tiles.filter(
      (tile): tile is ProcessDiagramTile =>
        tile.kind === "processDiagram" &&
        tile.engine === engine &&
        tile.widget.process === bpmnProcessId &&
        tile.latest?.tenantId === tenantId &&
        tile.diagramXml !== undefined,
    )
  }

  private draws(tile: ProcessDiagramTile, filter: InstanceListFilter): boolean {
    if (!DIAGRAM_SCOPES.includes(filter.scope) || filter.businessKey !== undefined) {
      return false
    }
    const elementId = filter.elementId
    return (
      elementId === undefined ||
      (tile.badges?.some((badge) => badge.elementId === elementId) ?? false)
    )
  }

  private targets(): readonly BoardTarget[] {
    return this.tiles.flatMap((tile) =>
      tile.kind === "counter" || tile.kind === "incidentSummary" ? tile.targets : [],
    )
  }
}
