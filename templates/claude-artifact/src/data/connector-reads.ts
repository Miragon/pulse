import { chartPointsOf, formatDate, type ChartPoint } from "@miragon/pulse-ui/format"
import type { PageReader } from "@miragon/pulse-widget-shell/widgets"
import { z } from "zod"
import { CONNECTOR_NAME, type ToolName } from "../page.config.ts"

/**
 * Every read of the `connector` page, over widget-shell's `PageReader`: one tool of your own MCP
 * server, the example a support desk's `desk_tickets_per_day`, called once a load, which two reads
 * check each with a schema of their own. Framework-free, so the recorder (`scripts/record.ts`, in
 * Node, through `createPageReader`) runs the very same reads and the fixtures hold exactly the
 * calls the page makes. Each read names the connector it calls (`CONNECTOR_NAME`, or another of
 * `CONNECTORS` that serves the same tool, by its name), so a failure says whose answer it was and
 * a recording keeps it under that connector, and checks the answer with a zod schema, a Standard
 * Schema validator:
 * an answer the schema refuses fails the sections of that read alone, as an unexpected answer of
 * the connector, without Try again. The page shows the server's numbers as they came: it never
 * adds them up, averages them or rates one against another, and a count the server does not know
 * (`null`) stays unknown, never a 0.
 */

/** The reader of the page's calls: a call names only a tool of `PAGE_TOOLS`. */
type Reader = PageReader<ToolName>

/** The tool the page reads, by its name on your server. */
const TOOL = "desk_tickets_per_day"

/** How many days back the page charts, today the last of them. */
export const DAYS = 14

/** A count your server may not know: a number, or `null` where it does not know it. */
const Count = z.number().nullable()

/**
 * What holds now: the queue's name (`null` where it has none), when the server read its numbers,
 * and its open tickets and those waiting on the customer.
 */
export const TicketsNow = z.object({
  queueName: z.string().nullable(),
  readAt: z.string(),
  open: Count,
  waitingOnCustomer: Count,
})

/**
 * The days, the oldest first, each a date of the server's (`2026-11-30`) with its counts, at least
 * one: an answer without a day is none the chart can show, so it fails its section loud instead of
 * standing for a fortnight the server said nothing about.
 */
export const TicketsPerDay = z.object({
  readAt: z.string(),
  days: z.array(z.object({ date: z.string(), opened: Count, solved: Count })).min(1),
})

export type TicketsNowAnswer = z.output<typeof TicketsNow>
export type TicketsPerDayAnswer = z.output<typeof TicketsPerDay>

/** The tool's arguments: the page's key as the queue, and the days. */
const argumentsOf = (key: string) => ({ queue: key, days: DAYS })

/**
 * The queue now: its name, its open tickets and those waiting on the customer, dated by the
 * server's `readAt`, which the bar's freshness names. Of the page's own connector, or of
 * `connector`, another of `CONNECTORS` that serves the same tool.
 */
export function readNow(
  reader: Reader,
  key: string,
  connector: string = CONNECTOR_NAME,
): Promise<TicketsNowAnswer> {
  return reader.call(TOOL, argumentsOf(key), {
    connector,
    schema: TicketsNow,
    asOf: (answer) => answer.readAt,
  })
}

/** The tickets opened and solved on each of the last 14 days: the same call, its days checked. */
export function readPerDay(
  reader: Reader,
  key: string,
  connector: string = CONNECTOR_NAME,
): Promise<TicketsPerDayAnswer> {
  return reader.call(TOOL, argumentsOf(key), {
    connector,
    schema: TicketsPerDay,
    asOf: (answer) => answer.readAt,
  })
}

/**
 * Every read of the page: the page runs each in the sections that show it (sections sharing a
 * read share its answer, and both reads share the one call), the recorder all of them at once.
 */
export const CONNECTOR_READS = { now: readNow, perDay: readPerDay } as const

// What the sections show, from the answers: pure, so the tests hold them apart from the page.

/**
 * A date of the server's as the chart labels it: noon of that day where the page runs, which
 * `formatDate` writes as the same day in every zone less than 12 hours away (a date alone is
 * midnight UTC, the day before west of UTC).
 */
export const dayLabel = (date: string) => formatDate(`${date}T12:00`)

/**
 * The chart's points, one a day, the oldest first: each count through the kit's `chartValueOf`
 * (`chartPointsOf`), so a day the server does not know shows as unknown, never a 0.
 */
export function perDayPoints(answer: TicketsPerDayAnswer): ChartPoint[] {
  return chartPointsOf(answer.days, {
    key: (day) => day.date,
    label: (day) => dayLabel(day.date),
    values: (day) => ({ opened: day.opened, solved: day.solved }),
  })
}

/**
 * No ticket opened or solved in the last 14 days: the server sent each of them, every count a
 * known 0. A day it left out or does not know is no 0, so an answer short of a day is never quiet.
 */
export const isQuiet = (answer: TicketsPerDayAnswer) =>
  answer.days.length === DAYS && answer.days.every((day) => day.opened === 0 && day.solved === 0)
