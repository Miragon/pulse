import type { CallLinkData } from "./instance-screen-data.js"
import type { InstanceScopeCode } from "./instance-list-data.js"
import type { ElementBadgeData, ProcessScreenData } from "./process-screen-data.js"

export type BadgeCountKind = "incidents" | "incidentsInCalledInstances" | "running"

export interface BadgeCountData {
  readonly kind: BadgeCountKind
  readonly count: number
  readonly scope: Extract<InstanceScopeCode, "running" | "withIncident">
  readonly atLeast?: true
  readonly undivided?: true
}

export interface ElementDecorationData {
  readonly elementId: string
  readonly counts: readonly BadgeCountData[]
  readonly incident: boolean
  readonly call: CallLinkData | null
}

const COUNTS: readonly (readonly [BadgeCountKind, BadgeCountData["scope"]])[] = [
  ["incidents", "withIncident"],
  ["incidentsInCalledInstances", "withIncident"],
  ["running", "running"],
]

export class DiagramDecorations {
  static of({
    badges,
    calls,
  }: Pick<ProcessScreenData, "badges" | "calls">): ElementDecorationData[] {
    const badged = new Set(badges.map((badge) => badge.elementId))
    return [
      ...badges.map((badge) => DiagramDecorations.badged(badge, calls)),
      ...calls
        .filter((call) => !badged.has(call.elementId))
        .map((call) => ({ elementId: call.elementId, counts: [], incident: false, call })),
    ]
  }

  private static badged(
    badge: ElementBadgeData,
    calls: readonly CallLinkData[],
  ): ElementDecorationData {
    const call = calls.find((link) => link.elementId === badge.elementId) ?? null
    if (badge.undivided !== undefined) {
      return DiagramDecorations.undivided(badge, call)
    }
    return {
      elementId: badge.elementId,
      counts: COUNTS.flatMap(([kind, scope]) => {
        const count = badge[kind]
        return count !== null && count > 0 ? [{ kind, count, scope }] : []
      }),
      incident: badge.incidents > 0,
      call,
    }
  }

  private static undivided(
    badge: ElementBadgeData,
    call: CallLinkData | null,
  ): ElementDecorationData {
    const together: BadgeCountData = {
      kind: "incidentsInCalledInstances",
      count: badge.incidents,
      scope: "withIncident",
      undivided: true,
    }
    const running: BadgeCountData = {
      kind: "running",
      count: badge.running,
      scope: "running",
      atLeast: true,
    }
    const held = badge.incidents > 0
    return {
      elementId: badge.elementId,
      counts: [...(held ? [together] : []), ...(held || badge.running > 0 ? [running] : [])],
      incident: (badge.ownIncidentsAtLeast ?? 0) > 0,
      call,
    }
  }
}
