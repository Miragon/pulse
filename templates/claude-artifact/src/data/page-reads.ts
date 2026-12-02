import type { PageReader, RecordedRead } from "@miragon/pulse-widget-shell/widgets"
import type { ToolName, Variant } from "../page.config.ts"
import { OTHER_RECORDED_READS } from "./other-recorded-reads.ts"

/** One read of a page: what it shows of its key (a process, your server's queue), by its reader. */
export type PageRead = (reader: PageReader<ToolName>, key: string) => Promise<unknown>

/** What the recorder and the tests run of a variant: its page's reads, and what a recording keeps. */
export interface VariantReads {
  /** Every read of the variant's page, by the section that shows it. */
  readonly reads: Readonly<Record<string, PageRead>>
  /** What a recording keeps of each tool the variant calls (`recordedRead`). */
  readonly recorded: Readonly<Record<string, RecordedRead>>
  /**
   * What a recording keeps of each tool the page calls on another connector of `CONNECTORS`,
   * whatever the variant (`other-recorded-reads.ts`).
   */
  readonly others: Readonly<Record<string, RecordedRead>>
}

/** A module of src/data/ and the name it exports a variant's part under. */
type Export = readonly [module: string, name: string]

/**
 * Where each variant's reads and what a recording keeps of them live, by module and export, read
 * when a variant is asked for: the recorder runs the page's variant's (`scripts/record.ts`), the
 * tests each recording's by the variant it names. A module is loaded by its name at run time, so a
 * copy may delete the files of the variants it does not build, and the published page holds none
 * of this.
 */
const VARIANT_MODULES: Readonly<Record<Variant, { reads: Export; recorded: Export }>> = {
  camunda7: {
    reads: ["./process-dashboard.ts", "DASHBOARD_READS"],
    recorded: ["./recorded-reads.ts", "RECORDED_READS"],
  },
  camunda8: {
    reads: ["./process-screen.ts", "SCREEN_READS"],
    recorded: ["./recorded-reads.ts", "RECORDED_READS"],
  },
  connector: {
    reads: ["./connector-reads.ts", "CONNECTOR_READS"],
    recorded: ["./connector-recorded-reads.ts", "CONNECTOR_RECORDED_READS"],
  },
}

/** The export `name` of the module `file` (by its name: TypeScript resolves no such import). */
async function exported<T>([file, name]: Export): Promise<T> {
  const module = (await import(file)) as Record<string, unknown>
  if (!Object.hasOwn(module, name)) throw new Error(`src/data/${file.slice(2)} exports no ${name}`)
  return module[name] as T
}

/**
 * The reads of `variant`'s page and what a recording keeps of each tool it calls, on its own
 * connector and on another.
 */
export async function variantReads(variant: Variant): Promise<VariantReads> {
  const { reads, recorded } = VARIANT_MODULES[variant]
  return {
    reads: await exported(reads),
    recorded: await exported(recorded),
    others: OTHER_RECORDED_READS,
  }
}
