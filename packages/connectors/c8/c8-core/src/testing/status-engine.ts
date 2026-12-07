import type { C8RecordedAnswer } from "./board-engine.js"
import recording from "./status-engine.json" with { type: "json" }

export interface C8EdgeVerdict {
  readonly criticalIncidents: number
  readonly verdict: unknown
  readonly engineStatus: string
  readonly health: string
}

export interface C8ExpectedStatus {
  readonly cliStatus: unknown
  readonly cliStatusByKey: unknown
  readonly engineStatus: unknown
  readonly engineStatusByKey: unknown
  readonly verdict: unknown
  readonly health: unknown
  readonly atEdges: readonly C8EdgeVerdict[]
  readonly processStats: Readonly<Record<string, unknown>>
  readonly processScreens: Readonly<Record<string, unknown>>
}

export interface C8StatusEngine {
  readonly about: string
  readonly engine: string
  readonly asOf: string
  readonly byKey: readonly string[]
  readonly answers: readonly C8RecordedAnswer[]
  readonly expected: C8ExpectedStatus
}

export const C8_STATUS_ENGINE: C8StatusEngine = recording
