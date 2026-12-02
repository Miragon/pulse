import type { RecordedRead } from "@miragon/pulse-widget-shell/widgets"
import type { OtherToolName } from "../page.config.ts"

/**
 * What a recording keeps of each tool the page calls on a connector of `CONNECTORS` beside its own
 * (`OtherToolName`), whatever the variant: none in the template. A connector you add takes a read
 * here for each of its tools, as the variant's recorded reads hold the page's own
 * (`recorded-reads.ts`, `connector-recorded-reads.ts`), each held to the type its schema gives,
 * say `crm_deals_per_day: recordedRead<DealsPerDay>()({ paths: ["readAt", "days[].date"] })`
 * with `recordedRead` from `@miragon/pulse-widget-shell/widgets`: a tool without one is a type
 * error, and the recorder keeps these reads of that connector's calls alone, so a tool the page's
 * own connector serves too keeps on each what the page reads there. The reads are keyed by tool,
 * so two connectors beside the page's own that serve one tool share its read here (their answers
 * stay apart, keyed by connector). Only the recorder and the tests import this file, so the
 * published page holds none of it.
 */
export const OTHER_RECORDED_READS = {} satisfies Record<OtherToolName, RecordedRead>
