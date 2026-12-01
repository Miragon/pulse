import type { ProcessIncidentsData } from "../../view-models.js"

export interface DiagramActivityFraction {
  affected: number
  total: number
  /** Outside X and Y. */
  olderVersionsOnly: number
}

type ActivityScope = Pick<
  ProcessIncidentsData,
  "activities" | "affectedActivityCount" | "totalActivityCount" | "affectedDiagramActivityCount"
>

/**
 * The activities with an open root incident over every version: Camunda 7's listed ones, a Camunda
 * 8 cluster's counted from its counts per element (`affectedActivityCount`); null where unknown.
 */
export function affectedActivitiesOf(data: ActivityScope): number | null {
  return data.activities?.length ?? data.affectedActivityCount ?? null
}

/**
 * #335 N60: the key-wide count over the diagram's total could read "3 of 2", so the activities
 * only older versions have are counted apart; a Camunda 8 cluster's from its counts per element,
 * none where the diagram or either count is unknown.
 */
export function diagramActivityFraction(data: ActivityScope): DiagramActivityFraction | null {
  const { totalActivityCount: total, affectedDiagramActivityCount: affected } = data
  const keyWide = affectedActivitiesOf(data)
  if (keyWide === null || total === null || affected === null) return null
  return { affected, total, olderVersionsOnly: keyWide - affected }
}
