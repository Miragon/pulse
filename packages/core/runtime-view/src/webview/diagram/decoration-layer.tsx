import type { ReactNode } from "react"
import { BadgeCluster, CallButton } from "@miragon/pulse-blocks"
import type { ElementBadge, MarkerKind } from "../../core/protocol/index.js"
import { DiagramBadge } from "../components/count-badge.js"
import { CodeButton, type ElementCode } from "./code-button.js"
import type {
  BadgeFilter,
  DecorationServices,
  Decorations,
  MappingDecoration,
  MoveDecoration,
} from "./decorations.js"
import { MappingHandles } from "./mapping-handles.js"
import { MoveBadge, type MoveBadgeKind } from "./move-badge.js"
import { MoveEntry, type MoveEntryDecoration } from "./move-entry.js"
import { OverlayFocus, type HeldOverlayFocus } from "./overlay-focus.js"
import type { OverlayKind, OverlaySlot } from "./overlay-slots.js"

const BADGE_OVERLAY_TYPE = "pulse-badges"

const MARKER_CLASSES: Readonly<Record<MarkerKind, string>> = {
  waiting: "pulse-waiting",
  incident: "pulse-incident",
  incidentInCalledInstance: "pulse-incident-called",
  completed: "pulse-completed",
  taken: "pulse-taken",
}

const BADGE_POSITION = { top: -10, right: -6 } as const
const MOVE_POSITION = { top: -12, left: -6 } as const
const CALL_POSITION = { bottom: -7, right: -8 } as const
const CODE_POSITION = { bottom: -14, left: -8 } as const
const MAPPING_POSITION = { bottom: 10, right: -10 } as const
const BADGE_SCALE = { min: 0.7, max: 1 } as const
const CALL_SCALE = { min: 0.7 } as const

const PLACEMENTS: Readonly<
  Record<OverlayKind, { readonly position: object; readonly scale: object }>
> = {
  badges: { position: BADGE_POSITION, scale: BADGE_SCALE },
  call: { position: CALL_POSITION, scale: CALL_SCALE },
  actions: { position: CODE_POSITION, scale: CALL_SCALE },
  move: { position: MOVE_POSITION, scale: BADGE_SCALE },
  mapping: { position: MAPPING_POSITION, scale: CALL_SCALE },
}

export class DecorationLayer {
  private readonly anchors = new Map<string, HTMLElement>()
  private slots: readonly OverlaySlot[] = []
  private drawing: OverlaySlot[] = []
  private markers: (readonly [string, string])[] = []
  private applied: string | undefined
  private held: HeldOverlayFocus | undefined

  constructor(
    private readonly services: DecorationServices,
    private readonly onSelect: BadgeFilter,
    private readonly onOpenCall: (elementId: string, toSide: boolean) => void,
    private readonly onOpenCode: (elementId: string) => void,
  ) {}

  apply(decorations: Decorations): readonly OverlaySlot[] {
    const wanted = JSON.stringify(decorations)
    if (wanted === this.applied) {
      return this.slots
    }
    this.held ??= OverlayFocus.held(this.shownAnchors())
    this.removeDrawn()
    this.applied = wanted
    this.drawing = []
    this.draw(decorations)
    this.slots = this.drawing
    this.forgetAnchorsNotIn(this.slots)
    return this.slots
  }

  hover(elementId: string | undefined): void {
    for (const [key, anchor] of this.anchors) {
      anchor.toggleAttribute("data-hot", key === `${elementId ?? ""}#mapping`)
    }
  }

  restoreFocus(): void {
    const held = this.held
    this.held = undefined
    OverlayFocus.restore(this.shownAnchors(), held)
  }

  clear(): void {
    this.removeDrawn()
    this.applied = undefined
    this.held = undefined
    this.slots = []
    this.anchors.clear()
  }

  private shownAnchors(): HTMLElement[] {
    return this.slots.map((slot) => slot.anchor)
  }

  private removeDrawn(): void {
    this.services.overlays.remove({ type: BADGE_OVERLAY_TYPE })
    for (const [elementId, marker] of this.markers) {
      if (this.services.registry.get(elementId) !== undefined) {
        this.services.canvas.removeMarker(elementId, marker)
      }
    }
    this.markers = []
  }

  private forgetAnchorsNotIn(slots: readonly OverlaySlot[]): void {
    const kept = new Set(slots.map((slot) => slot.key))
    for (const key of [...this.anchors.keys()].filter((candidate) => !kept.has(candidate))) {
      this.anchors.delete(key)
    }
  }

  private draw(decorations: Decorations): void {
    for (const badge of decorations.badges) {
      this.addBadge(badge, decorations.stale)
    }
    for (const call of decorations.calls) {
      this.addOverlay(
        call.elementId,
        "call",
        <CallButton
          elementId={call.elementId}
          label={call.label}
          missing={call.missing === true}
          onOpen={(elementId, how) => {
            this.onOpenCall(elementId, how.toSide)
          }}
        />,
      )
    }
    this.addElementActions(decorations.codes ?? [], decorations.moveEntry)
    for (const marker of decorations.markers) {
      this.addMarker(marker.elementId, MARKER_CLASSES[marker.kind])
    }
    for (const badge of decorations.badges) {
      if (DecorationLayer.outlined(badge)) {
        this.addMarker(badge.elementId, MARKER_CLASSES.incident)
      }
    }
    if (decorations.move !== undefined) {
      this.addMove(decorations.move)
    }
    this.addMapping(decorations)
    this.addMappingHandles(decorations.mapping)
    this.focus(decorations.focusElementId)
  }

  private addElementActions(
    codes: readonly ElementCode[],
    entry: MoveEntryDecoration | undefined,
  ): void {
    const elementIds = new Set([
      ...codes.map((code) => code.elementId),
      ...(entry === undefined ? [] : [entry.elementId]),
    ])
    for (const elementId of elementIds) {
      const code = codes.find((candidate) => candidate.elementId === elementId)
      const move = entry?.elementId === elementId ? entry : undefined
      this.addOverlay(
        elementId,
        "actions",
        <span className="element-actions" data-part="element-actions">
          {code !== undefined && <CodeButton code={code} onOpen={this.onOpenCode} />}
          {move !== undefined && <MoveEntry entry={move} />}
        </span>,
      )
    }
  }

  private addMove(move: MoveDecoration): void {
    for (const elementId of move.targets.filter((target) => target !== move.from)) {
      this.addMarker(elementId, "pulse-move-target")
    }
    for (const elementId of move.refused) {
      this.addMarker(elementId, "pulse-move-refused")
    }
    if (move.to === undefined) {
      return
    }
    const again = move.to === move.from
    if (!again) {
      this.addMarker(move.from, "pulse-move-from")
      this.addMoveBadge(move.from, "from")
    }
    this.addMarker(move.to, "pulse-move-to")
    this.addMoveBadge(move.to, again ? "again" : "to")
  }

  private addMapping({
    candidates = [],
    unmapped = [],
    counterparts = [],
    dropTarget,
  }: Decorations): void {
    const marked: (readonly [readonly string[], string])[] = [
      [candidates, "pulse-move-target"],
      [unmapped, "pulse-unmapped"],
      [counterparts, "pulse-counterpart"],
      [dropTarget === undefined ? [] : [dropTarget], "pulse-move-to"],
    ]
    for (const [elementIds, marker] of marked) {
      for (const elementId of elementIds) {
        this.addMarker(elementId, marker)
      }
    }
  }

  private addMappingHandles(mapping: MappingDecoration | undefined): void {
    if (mapping === undefined) {
      return
    }
    for (const handle of mapping.handles) {
      this.addOverlay(
        handle.elementId,
        "mapping",
        <MappingHandles handle={handle} mapping={mapping} />,
      )
    }
  }

  private addMoveBadge(elementId: string, kind: MoveBadgeKind): void {
    this.addOverlay(elementId, "move", <MoveBadge kind={kind} />)
  }

  private focus(elementId: string | undefined): void {
    const element = elementId === undefined ? undefined : this.services.registry.get(elementId)
    this.services.selection.select(element ?? null)
  }

  private addBadge(badge: ElementBadge, stale: boolean): void {
    this.addOverlay(
      badge.elementId,
      "badges",
      <BadgeCluster
        badge={badge}
        elementName={this.services.names.get(badge.elementId) ?? badge.elementId}
        stale={stale}
        onSelect={(elementId, scope) => {
          this.onSelect(elementId, scope)
        }}
        Badge={DiagramBadge}
      />,
    )
  }

  private addOverlay(elementId: string, kind: OverlayKind, node: ReactNode): void {
    const key = `${elementId}#${kind}`
    if (
      this.services.registry.get(elementId) === undefined ||
      this.drawing.some((slot) => slot.key === key)
    ) {
      return
    }
    const anchor = this.anchors.get(key) ?? DecorationLayer.anchorFor(elementId, kind)
    this.anchors.set(key, anchor)
    this.drawing.push({ key, anchor, node })
    this.services.overlays.add(elementId, BADGE_OVERLAY_TYPE, { ...PLACEMENTS[kind], html: anchor })
  }

  private static outlined(badge: ElementBadge): boolean {
    return badge.undivided === undefined
      ? badge.incidents > 0
      : (badge.ownIncidentsAtLeast ?? 0) > 0
  }

  private static anchorFor(elementId: string, kind: OverlayKind): HTMLElement {
    const anchor = document.createElement("div")
    anchor.className = "badge-anchor"
    anchor.dataset.overlayFor = elementId
    anchor.dataset.overlay = kind
    return anchor
  }

  private addMarker(elementId: string, marker: string): void {
    if (this.services.registry.get(elementId) === undefined) {
      return
    }
    this.services.canvas.addMarker(elementId, marker)
    this.markers.push([elementId, marker])
  }
}
