import { ElementNames } from "@miragon/pulse-board/builder"
import { FlowNodes } from "../bpmn/flow-nodes.js"
import type { MappingCandidate } from "../protocol/index.js"

const SCOPE_MARK = "#"
const BODY_SCOPE = "multiInstanceBody"

export interface ElementPair {
  readonly sourceElementId: string
  readonly targetElementId: string
}

export type MappingRefusal =
  | "sourceMissing"
  | "targetMissing"
  | "otherKind"
  | "otherScope"
  | "otherTargetScope"
  | "targetScopeMissing"
  | "otherLoop"

interface ScopedId {
  readonly elementId: string
  readonly scope: string | undefined
}

export class MigrationElements {
  private readonly sourceNodes: FlowNodes
  private readonly targetNodes: FlowNodes | undefined
  private readonly sourceNames: ReadonlyMap<string, string>
  private readonly targetNames: ReadonlyMap<string, string>

  constructor(sourceXml: string, targetXml: string | undefined) {
    this.sourceNodes = FlowNodes.of(sourceXml)
    this.sourceNames = ElementNames.of(sourceXml)
    this.targetNodes = targetXml === undefined ? undefined : FlowNodes.of(targetXml)
    this.targetNames = targetXml === undefined ? new Map() : ElementNames.of(targetXml)
  }

  mappableSources(): string[] {
    return this.sourceNodes
      .ids()
      .flatMap((id) =>
        this.sourceNodes.hasOwnLoop(id) ? [MigrationElements.bodyOf(id), id] : [id],
      )
      .filter((id) => this.candidatesFor(id).length > 0)
  }

  candidatesFor(sourceElementId: string): MappingCandidate[] {
    const source = MigrationElements.scopedOf(sourceElementId)
    const kind = this.sourceNodes.kindOf(source.elementId)
    const target = this.targetNodes
    if (kind === undefined || target === undefined || !this.isScopeOf(source)) {
      return []
    }
    return target
      .ids()
      .filter((id) => target.kindOf(id) === kind)
      .filter(
        (id) => source.scope === undefined || this.loopRefusal(source.elementId, id) === undefined,
      )
      .map((id) => (source.scope === undefined ? id : MigrationElements.bodyOf(id)))
      .map((elementId) => ({ elementId, label: this.targetLabel(elementId) }))
  }

  maps(mapping: ElementPair): boolean {
    return this.candidatesFor(mapping.sourceElementId).some(
      (candidate) => candidate.elementId === mapping.targetElementId,
    )
  }

  refusalOf(mapping: ElementPair): MappingRefusal | undefined {
    return mapping.sourceElementId.includes(SCOPE_MARK)
      ? this.scopeRefusal(mapping)
      : this.pairRefusal(mapping)
  }

  targetRunsInSequence(targetElementId: string): boolean {
    return (
      this.targetNodes?.isSequential(MigrationElements.scopedOf(targetElementId).elementId) === true
    )
  }

  holdsTokens(elementId: string): boolean {
    const kind = this.sourceNodes.kindOf(elementId)
    return kind !== undefined && !this.sourceNodes.isSubProcess(elementId)
  }

  restartingTimerOf(sourceElementId: string): string | undefined {
    if (!this.sourceNodes.hasTimer(sourceElementId)) {
      return undefined
    }
    return this.sourceNodes.attachedTo(sourceElementId)
  }

  hasCallActivity(): boolean {
    return this.sourceNodes.ids().some((id) => this.sourceNodes.kindOf(id) === "callActivity")
  }

  hasCatchingEvents(): boolean {
    return this.sourceNodes
      .ids()
      .some((id) =>
        ["boundaryEvent", "intermediateCatchEvent"].includes(this.sourceNodes.kindOf(id) ?? ""),
      )
  }

  sourceLabel(elementId: string): string {
    return MigrationElements.labelOf(elementId, this.sourceNodes, this.sourceNames)
  }

  targetLabel(elementId: string): string {
    return this.targetNodes === undefined
      ? elementId
      : MigrationElements.labelOf(elementId, this.targetNodes, this.targetNames)
  }

  static elementPairOf(mapping: ElementPair): ElementPair {
    if (!mapping.sourceElementId.includes(SCOPE_MARK)) {
      return mapping
    }
    return {
      sourceElementId: MigrationElements.scopedOf(mapping.sourceElementId).elementId,
      targetElementId: MigrationElements.scopedOf(mapping.targetElementId).elementId,
    }
  }

  private static bodyOf(elementId: string): string {
    return `${elementId}${SCOPE_MARK}${BODY_SCOPE}`
  }

  private static labelOf(id: string, nodes: FlowNodes, names: ReadonlyMap<string, string>): string {
    const { elementId, scope } = MigrationElements.scopedOf(id)
    const name = names.get(elementId) ?? elementId
    if (scope === undefined) {
      return name
    }
    return scope === BODY_SCOPE && nodes.hasOwnLoop(elementId)
      ? `${name} (multi-instance body)`
      : id
  }

  private static scopedOf(id: string): ScopedId {
    const mark = id.indexOf(SCOPE_MARK)
    return mark < 0
      ? { elementId: id, scope: undefined }
      : { elementId: id.slice(0, mark), scope: id.slice(mark + 1) }
  }

  private isScopeOf({ elementId, scope }: ScopedId): boolean {
    return scope === undefined || (scope === BODY_SCOPE && this.sourceNodes.hasOwnLoop(elementId))
  }

  private scopeRefusal(mapping: ElementPair): MappingRefusal | undefined {
    const source = MigrationElements.scopedOf(mapping.sourceElementId)
    const target = MigrationElements.scopedOf(mapping.targetElementId)
    if (this.sourceNodes.kindOf(source.elementId) === undefined) {
      return "sourceMissing"
    }
    if (!this.sourceNodes.hasOwnLoop(source.elementId)) {
      return "otherScope"
    }
    if (target.scope !== source.scope) {
      return "otherTargetScope"
    }
    return (
      this.pairRefusal(MigrationElements.elementPairOf(mapping)) ??
      this.loopRefusal(source.elementId, target.elementId)
    )
  }

  private loopRefusal(
    sourceElementId: string,
    targetElementId: string,
  ): MappingRefusal | undefined {
    const target = this.targetNodes
    if (target?.hasOwnLoop(targetElementId) !== true) {
      return "targetScopeMissing"
    }
    return target.isSequential(targetElementId) === this.sourceNodes.isSequential(sourceElementId)
      ? undefined
      : "otherLoop"
  }

  private pairRefusal(mapping: ElementPair): MappingRefusal | undefined {
    if (this.sourceNodes.kindOf(mapping.sourceElementId) === undefined) {
      return "sourceMissing"
    }
    if (this.targetNodes?.kindOf(mapping.targetElementId) === undefined) {
      return "targetMissing"
    }
    return this.maps(mapping) ? undefined : "otherKind"
  }
}
