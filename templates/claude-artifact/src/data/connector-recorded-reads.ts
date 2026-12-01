import { recordedRead, type RecordedRead } from "@miragon/pulse-widget-shell/widgets"
import type { VARIANT_TOOLS } from "../page.config.ts"
import type { TicketsNowAnswer, TicketsPerDayAnswer } from "./connector-reads.ts"

/** A tool of the `connector` variant's, which reads a server of your own. */
type ConnectorTool = (typeof VARIANT_TOOLS)["connector"][number]

/**
 * What a recording of the `connector` page keeps of each answer (`pnpm record`, widget-shell's
 * `recordToolCalls`): the fields the page's reads check and show, the outputs of their schemas in
 * `connector-reads.ts`, and nothing else. `recordedRead` holds each to its type: a path the type
 * lacks, and a field of it no path keeps, are type errors, so a field a read starts to check joins
 * here before the next recording. A recording keeps ids, names and numbers as they came: record
 * against a test tenant, never one that holds a person's data, and name a field of free text a
 * person may have written (a ticket's subject, a customer's name) under `text`, which the recorder
 * replaces unless `pnpm record -- --keep-text`. Only the recorder and the tests import this file,
 * so the published page holds none of it.
 */
export const CONNECTOR_RECORDED_READS = {
  desk_tickets_per_day: recordedRead<TicketsNowAnswer & TicketsPerDayAnswer>()({
    paths: [
      "queueName",
      "readAt",
      "open",
      "waitingOnCustomer",
      "days[].date",
      "days[].opened",
      "days[].solved",
    ],
  }),
} satisfies Record<ConnectorTool, RecordedRead>
