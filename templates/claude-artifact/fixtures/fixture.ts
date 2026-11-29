import type { ToolRecording } from "@miragon/pulse-widget-shell/widgets"
import type { Variant } from "../src/page.config.ts"

/**
 * A recording of one page load (`pnpm record`), in widget-shell's recording format
 * (`ToolRecording`): when the calls ran, the zone the days were counted in and every call the reads
 * made, in one run (ids are per engine boot, so recordings are never joined), each with its answer
 * kept as `src/data/recorded-reads.ts` says. It also names the page's variant whose reads it
 * answers, the process it is of, the engine the server read and how its free text was kept.
 * `playRecording` replays it in `pnpm dev`, `pnpm shot` and the tests.
 */
export type Fixture = ToolRecording & {
  /** Absent in a recording made before the template had variants: `camunda7` (`variantOf`). */
  readonly variant?: Variant
  readonly process: string
  readonly engine: string
  /**
   * True where `pnpm record -- --keep-text` kept the free text as it came (an incident's message,
   * the diagram's documentation); false or absent where it was replaced, which
   * `test/fixtures.test.ts` holds by recording the fixture again.
   */
  readonly keepText?: boolean
}

/** The variant whose reads `fixture` answers: `camunda7` for one made before the variants. */
export function variantOf(fixture: Pick<Fixture, "variant">): Variant {
  return fixture.variant ?? "camunda7"
}
