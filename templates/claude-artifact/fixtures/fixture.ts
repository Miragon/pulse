import type { ToolCaller, ToolRecording } from "@miragon/pulse-widget-shell/widgets"
import type { Variant } from "../src/page.config.ts"

/**
 * A recording of one page load (`pnpm record`), in widget-shell's recording format
 * (`ToolRecording`): when the calls ran, the zone the days were counted in and every call the reads
 * made, in one run (ids are per engine boot, so recordings are never joined), each with its answer
 * kept as `src/data/recorded-reads.ts` says. It also names the page's variant whose reads it
 * answers, the page it records, the engine the server read and how its free text was kept.
 * `playRecording` replays it in `pnpm dev`, `pnpm shot` and the tests.
 */
export type Fixture = ToolRecording & {
  /** Absent in a recording made before the template had variants: `camunda7` (`variantOf`). */
  readonly variant?: Variant
  /**
   * The engine the server read, as an answer names it; absent where none does, a page over a
   * server without engines.
   */
  readonly engine?: string
  /**
   * True where `pnpm record -- --keep-text` kept the free text as it came (an incident's message,
   * the diagram's documentation); false or absent where it was replaced, which
   * `test/fixtures.test.ts` holds by recording the fixture again.
   */
  readonly keepText?: boolean
} & (
    | {
        /**
         * The page it records, by its key (`PAGE_KEY` of src/page.config.ts), which names its file:
         * `fixtures/<page>.json`. On the engine variants the key is the process the page shows.
         */
        readonly page: string
        readonly process?: undefined
      }
    | {
        /** A recording made before the pages had keys names its page by its process (`pageOf`). */
        readonly process: string
        readonly page?: undefined
      }
  )

/** The variant whose reads `fixture` answers: `camunda7` for one made before the variants. */
export function variantOf(fixture: Pick<Fixture, "variant">): Variant {
  return fixture.variant ?? "camunda7"
}

/** The page `fixture` records, its key: by its process in a recording made before the keys. */
export function pageOf(fixture: Fixture): string {
  return fixture.page ?? fixture.process
}

/**
 * Why a copy's `src/page.config.ts` (its module, `config`) names no page, else null: it sets
 * `PROCESS_KEY`, the name `PAGE_KEY` had before, which nothing reads any more (beside `PAGE_KEY`,
 * a page would show `PAGE_KEY`'s process while the copy meant the other), or sets no `PAGE_KEY`.
 * Vite's config says it before `pnpm dev`, `pnpm build` and `pnpm test` read the page
 * (vite.config.ts), the recorder and the screenshots before they read a recording, and the tests
 * under `vitest` alone (test/recordings.ts).
 */
export function pageKeyRefusal(config: object): string | null {
  if (Object.hasOwn(config, "PROCESS_KEY")) {
    return (
      "src/page.config.ts sets PROCESS_KEY, which the page no longer reads: rename it to " +
      "PAGE_KEY, the page's key (on the engine variants its process), which names its " +
      "recording, fixtures/<PAGE_KEY>.json."
    )
  }
  const key: unknown = (config as { PAGE_KEY?: unknown }).PAGE_KEY
  if (typeof key === "string" && key !== "") return null
  return (
    "src/page.config.ts sets no PAGE_KEY: set it to the page's key (on the engine variants its " +
    "process), which names its recording, fixtures/<PAGE_KEY>.json."
  )
}

/**
 * `callTool` for a recorder: a call that names the page's own connector (`connector`, the
 * `CONNECTOR_NAME` of src/page.config.ts), as the `connector` page's reads do, goes on as the
 * page's own, naming none, so its recording keeps no connector, as widget-shell's recording format
 * keeps none for the page's own; a copy that renames its connector replays it still. A call of
 * another connector of `CONNECTORS` (`others`, their names) goes on naming it, so its recording
 * keeps that name; a call of any other connector is refused, since the page declares none such.
 */
export function ownConnectorCaller(
  callTool: ToolCaller,
  connector: string,
  others: readonly string[] = [],
): ToolCaller {
  return async (tool, args, options) => {
    if (options?.connector === undefined) return callTool(tool, args, options)
    if (others.includes(options.connector) && options.connector !== connector) {
      return callTool(tool, args, options)
    }
    if (options.connector !== connector) {
      const read = [connector, ...others].join(", ")
      throw new Error(
        `${tool} reads ${options.connector}, and the recorder reads ${read} alone ` +
          "(CONNECTORS of src/page.config.ts): a page records the calls of the connectors it " +
          "declares.",
      )
    }
    const { connector: _own, ...own } = options
    return callTool(tool, args, own)
  }
}

/** The page's key, `PAGE_KEY` of `config`; throws {@link pageKeyRefusal}'s words where none. */
export function pageKeyOf(config: object): string {
  const refusal = pageKeyRefusal(config)
  if (refusal !== null) throw new Error(refusal)
  return (config as { PAGE_KEY: string }).PAGE_KEY
}
