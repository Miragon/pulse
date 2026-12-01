import type { ElementId, ElementStatistics } from "@miragon/pulse-engine-core"
import { CollapsedShapes } from "./collapsed-shapes.js"

export interface DiagramBadge extends ElementStatistics {
  readonly ownIncidentsAtLeast?: number
}

export class DiagramBadges {
  static of(diagramXml: string, statistics: readonly ElementStatistics[]): DiagramBadge[] {
    const shapes = CollapsedShapes.of(diagramXml)
    const rolled = new Map<string, DiagramBadge>(
      statistics.map((statistic) => [statistic.elementId, statistic]),
    )
    const undivided = new Set<string>(
      statistics.flatMap((statistic) =>
        statistic.undivided === undefined ? [] : [statistic.elementId],
      ),
    )
    for (const inner of statistics) {
      for (const around of shapes.around(inner.elementId, undivided)) {
        const shape = rolled.get(around) ?? DiagramBadges.empty(around)
        rolled.set(around, DiagramBadges.rolledUp(shape, inner))
      }
    }
    return [...rolled.values()].filter(
      (statistic) =>
        statistic.active + statistic.incidents + statistic.incidentsInCalledInstances > 0,
    )
  }

  private static rolledUp(shape: DiagramBadge, inner: ElementStatistics): DiagramBadge {
    const incidents = shape.incidents + inner.incidents
    const called = shape.incidentsInCalledInstances + inner.incidentsInCalledInstances
    if (shape.undivided === undefined && inner.undivided === undefined) {
      return { ...shape, incidents, incidentsInCalledInstances: called }
    }
    const own = DiagramBadges.ownOf(shape) + DiagramBadges.ownOf(inner)
    return {
      ...shape,
      incidents: incidents + called,
      incidentsInCalledInstances: 0,
      undivided: true,
      ...(own > 0 ? { ownIncidentsAtLeast: own } : {}),
    }
  }

  private static ownOf(badge: DiagramBadge): number {
    return badge.undivided === undefined ? badge.incidents : (badge.ownIncidentsAtLeast ?? 0)
  }

  private static empty(elementId: ElementId): DiagramBadge {
    return { elementId, active: 0, incidents: 0, incidentsInCalledInstances: 0 }
  }
}
