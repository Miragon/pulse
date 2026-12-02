// Whether a recorded load agrees with itself, which `pnpm record` holds before it writes one. The
// page shows some numbers twice: the open incidents in the tiles and per activity, the instances
// that ended in the totals, per day and under the durations. On a settled engine they agree. On an
// engine that still changes they may not, since each call reads at its own moment and
// engine_process_stats reads its totals before its days: the playground goes on seeding for a
// minute or two after it first answers, and its live traffic starts instances every few minutes.
// A recording that contradicts itself shows two numbers for one thing, which no test of the page
// notices, so the recorder refuses it. A load of a page without those calls (the process screen's,
// a page of your own server's) has nothing to compare. The answers' fields are read as the server
// may send them, typed here, so the recorder runs in a copy that deleted the dashboard's files.
import type { RecordedToolCall } from "@miragon/pulse-widget-shell/widgets"

/** What this check reads of an answer of `engine_process_stats`, each field as it may come. */
interface ProcessStats {
  readonly now?: { readonly incidents?: unknown }
  readonly totals?: { readonly ended?: unknown }
  readonly buckets?: readonly { readonly ended?: unknown }[]
  readonly durations?: { readonly ended?: unknown } | null
}

/** What this check reads of an answer of `engine_activity_counts`. */
interface ActivityCounts {
  readonly activities?: readonly { readonly incidents?: number }[]
}

/** A count that is exact: a number, not a lower bound `{ atLeast }` or unknown (null). */
const exact = (count: unknown): count is number => typeof count === "number"

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

/** The structured answers of `tool` that succeeded, with the arguments they answer. */
function answersOf<T>(calls: readonly RecordedToolCall[], tool: string) {
  return calls.flatMap((call) =>
    call.tool === tool && call.result.isError !== true && call.result.structuredContent
      ? [{ args: call.arguments, answer: call.result.structuredContent as T }]
      : [],
  )
}

/** Where one answer of engine_process_stats contradicts itself, one line each. */
function statsContradictions(key: unknown, stats: ProcessStats): string[] {
  const lines: string[] = []
  const ended = stats.totals?.ended
  const perDay = stats.buckets?.map((bucket) => bucket.ended) ?? []
  if (exact(ended) && perDay.length > 0 && perDay.every(exact) && sum(perDay) !== ended) {
    lines.push(
      `${String(key)}: ${String(ended)} instances ended in the totals, ${String(sum(perDay))} in the buckets of engine_process_stats`,
    )
  }
  const measured = stats.durations?.ended
  if (exact(ended) && exact(measured) && measured !== ended) {
    lines.push(
      `${String(key)}: ${String(ended)} instances ended in the totals, ${String(measured)} under the durations of engine_process_stats`,
    )
  }
  return lines
}

/**
 * Where the recorded load `calls` contradicts itself, one line each naming both numbers; none on
 * a settled engine. A count the engine gives as a lower bound or unknown is never compared, and a
 * check whose call the load lacks (a page without it) is left out. Each connector's calls are held
 * to each other alone, since two connectors read two engines: a line of another connector than the
 * page's own names it.
 */
export function loadContradictions(calls: readonly RecordedToolCall[]): string[] {
  const connectors = [...new Set(calls.map((call) => call.connector))]
  return connectors.flatMap((connector) => {
    const lines = engineContradictions(calls.filter((call) => call.connector === connector))
    return connector === undefined ? lines : lines.map((line) => `${connector}, ${line}`)
  })
}

/** Where the calls of one connector's engine contradict each other, one line each. */
function engineContradictions(calls: readonly RecordedToolCall[]): string[] {
  const stats = answersOf<ProcessStats>(calls, "engine_process_stats")
  const counts = answersOf<ActivityCounts>(calls, "engine_activity_counts").filter(
    ({ args }) => args.version === undefined,
  )
  const lines = stats.flatMap(({ args, answer }) =>
    statsContradictions(args.processDefinitionKey, answer),
  )
  for (const { args, answer } of stats) {
    const key = args.processDefinitionKey
    const incidents = answer.now?.incidents
    const same = (count: (typeof counts)[number]) =>
      count.args.processDefinitionKey === key && count.args.tenantId === args.tenantId
    for (const each of counts.filter(same)) {
      const perActivity = sum((each.answer.activities ?? []).map((row) => row.incidents ?? 0))
      if (exact(incidents) && perActivity !== incidents) {
        lines.push(
          `${String(key)}: ${String(incidents)} open incidents in engine_process_stats, ${String(perActivity)} at its activities in engine_activity_counts`,
        )
      }
    }
  }
  return lines
}
