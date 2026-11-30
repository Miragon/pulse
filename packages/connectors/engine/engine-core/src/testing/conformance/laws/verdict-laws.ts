import {
  Verdicts,
  type EngineVerdict,
  type VerdictInput,
  type VerdictThresholds,
} from "../../../model/verdicts.js"
import { Ensure } from "../ensure.js"
import { CASE, type ConformanceCase } from "../conformance-case.js"
import type { ConformanceHarness } from "../harness.js"
import { PageWalk } from "./page-walk.js"

const PAGE_LIMIT = 50

const WORLD_COUNTS = { openRootIncidents: 2, largestCluster: 1 } as const

class VerdictReads {
  static async inputOf(harness: ConformanceHarness): Promise<VerdictInput> {
    const definitions = await harness.runtime.listDefinitions()
    const pages = await PageWalk.pages(
      (page) => harness.runtime.searchIncidents({}, page),
      PAGE_LIMIT,
    )
    return {
      openRootIncidents: definitions.reduce((sum, summary) => sum + summary.incidents, 0),
      largestCluster: Verdicts.largestCause(pages.flat())?.count ?? 0,
    }
  }

  static ensureJudged(
    input: VerdictInput,
    thresholds: VerdictThresholds,
    expected: EngineVerdict,
    law: string,
  ): void {
    const verdict = Verdicts.of(input, thresholds)
    Ensure.that(
      verdict === expected,
      law,
      `${Ensure.describe(input)} by ${Ensure.describe(thresholds)}: expected ${expected}, got ${verdict}`,
    )
  }
}

const verdictOfTheWorld: ConformanceCase = {
  name: CASE.verdictOfTheWorld,
  async run(harness) {
    const input = await VerdictReads.inputOf(harness)
    VerdictReads.ensureJudged(input, Verdicts.DEFAULT_THRESHOLDS, "warning", this.name)
  },
}

const verdictAtTheWorldsCounts: ConformanceCase = {
  name: CASE.verdictAtTheWorldsCounts,
  async run(harness) {
    const input = await VerdictReads.inputOf(harness)
    const { openRootIncidents, largestCluster } = WORLD_COUNTS
    const judged: readonly (readonly [VerdictThresholds, EngineVerdict])[] = [
      [
        { criticalIncidents: openRootIncidents, criticalClusterSize: largestCluster + 1 },
        "critical",
      ],
      [
        { criticalIncidents: openRootIncidents + 1, criticalClusterSize: largestCluster },
        "critical",
      ],
      [
        { criticalIncidents: openRootIncidents + 1, criticalClusterSize: largestCluster + 1 },
        "warning",
      ],
    ]
    for (const [thresholds, expected] of judged) {
      VerdictReads.ensureJudged(input, thresholds, expected, this.name)
    }
  },
}

export const VERDICT_LAWS: readonly ConformanceCase[] = [
  verdictOfTheWorld,
  verdictAtTheWorldsCounts,
]
