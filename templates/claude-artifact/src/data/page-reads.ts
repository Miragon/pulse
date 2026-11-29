import type { PageReader } from "@miragon/pulse-widget-shell/widgets"
import { VARIANT, type ToolName, type Variant } from "../page.config.ts"
import { DASHBOARD_READS } from "./process-dashboard.ts"
import { SCREEN_READS } from "./process-screen.ts"

/** One read of a page: what it shows of a process, through the page's reader. */
export type PageRead = (reader: PageReader<ToolName>, key: string) => Promise<unknown>

/**
 * Every read of each variant's page (VARIANT of src/page.config.ts), by the section that shows
 * it: the recorder runs the variant's all at once (`scripts/record.ts`), the tests each recording's
 * by the variant it names.
 */
export const VARIANT_READS: Readonly<Record<Variant, Readonly<Record<string, PageRead>>>> = {
  camunda7: DASHBOARD_READS,
  camunda8: SCREEN_READS,
}

/** The reads of this page's variant. */
export const PAGE_READS = VARIANT_READS[VARIANT]
