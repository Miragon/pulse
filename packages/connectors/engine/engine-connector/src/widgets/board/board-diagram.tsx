import { useMemo } from "react"
import type { BoardDiagramProps } from "@miragon/pulse-blocks"
import type { DiagramDecoration } from "@miragon/pulse-ui/bpmn"
import { BpmnDiagram } from "../bpmn-diagram.js"

/** The tile's frame is 320 px (`h-80`) inside its 1 px border. */
const DIAGRAM_HEIGHT = 318

type Badge = BoardDiagramProps["badges"][number]

/**
 * As the process flow's "Running" draws it, in the one badge scheme: an element's open root
 * incidents in red (its outline too), apart and quiet the incidents of the instances it called,
 * never part of the incident count (owner decision D2, amended on 2026-11-19), what runs there in
 * blue. The board names what runs `active`, the diagram `running`. Where the engine left an
 * element's incidents undivided (engine-core's rule for such a row), they are one count of
 * incidents together in the quiet badge, never its own and those of called instances apart, what
 * runs there a lower bound shown while it holds incidents, and an outline only where root
 * incidents are known to be raised in it (`ownIncidentsAtLeast`).
 */
export function boardDecorations(badges: readonly Badge[]): DiagramDecoration[] {
  return badges.map((badge) =>
    badge.undivided === undefined ? dividedDecoration(badge) : undividedDecoration(badge),
  )
}

function dividedDecoration(badge: Badge): DiagramDecoration {
  const called = badge.incidentsInCalledInstances
  return {
    elementId: badge.elementId,
    counts: [
      { kind: "incidents", count: badge.incidents },
      ...(called === null ? [] : [{ kind: "incidentsInCalledInstances" as const, count: called }]),
      { kind: "running", count: badge.active },
    ],
    incident: badge.incidents > 0,
  }
}

function undividedDecoration(badge: Badge): DiagramDecoration {
  const held = badge.incidents > 0
  return {
    elementId: badge.elementId,
    counts: [
      ...(held
        ? [
            {
              kind: "incidentsInCalledInstances" as const,
              count: badge.incidents,
              undivided: true as const,
            },
          ]
        : []),
      ...(held || badge.active > 0
        ? [{ kind: "running" as const, count: badge.active, atLeast: true as const }]
        : []),
    ],
    incident: (badge.ownIncidentsAtLeast ?? 0) > 0,
  }
}

/**
 * The cockpit's diagram of a tile: the version the board drew, its XML read by id on its engine
 * (`engine_bpmn_xml_data`, kept for good), with the tile's counts on its elements. The tile's
 * button opens the process; the canvas itself opens nothing.
 */
export function BoardDiagram({ engine, definition, badges }: BoardDiagramProps) {
  const decorations = useMemo(() => boardDecorations(badges), [badges])
  return (
    <BpmnDiagram
      definitionId={definition.id}
      engineId={engine}
      height={DIAGRAM_HEIGHT}
      decorations={decorations}
    />
  )
}
