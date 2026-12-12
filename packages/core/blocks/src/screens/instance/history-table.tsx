import { StateLabel, formatDuration, type StateLabelState } from "@miragon/pulse-ui"
import type { PathRowData, PathStateCode } from "@miragon/pulse-screens"
import { useInstanceWords } from "../../messages/instance-words.js"
import type { InstanceSlots } from "../slots.js"
import { InstanceTime, NoValue } from "./instance-time.js"

const STATES: Readonly<Record<PathStateCode, StateLabelState>> = {
  active: "running",
  completed: "completed",
  canceled: "cancelled",
}

export interface HistoryTableProps {
  /** The elements the instance ran through, in their order (`InstanceScreenData.path`). */
  readonly path: readonly PathRowData[]
  /** An element's name, as the surface knows it, where a row names none. */
  readonly nameOf: (elementId: string) => string
  readonly slots: Pick<InstanceSlots, "PlainTable">
}

/** A run of the path with its row's key. */
interface KeyedRun {
  readonly run: PathRowData
  readonly key: string
}

/**
 * Each run with a key of its own from what the read says of it: its element, its start and its
 * place among the runs of that element that started at that instant, in the path's order. A
 * parallel multi-instance activity starts its runs at one instant, so the element and the start
 * alone would key them alike, and a row carries no id of its run: both dialects read one (an
 * activity instance's id on Camunda 7, an element instance's key on a cluster), but the contract's
 * run (`ElementRun`) and this row (`PathRowData`) keep none. The place keeps to its run through a
 * refresh below a cluster's cap of 10,000 rows, since both reads order the runs of one start by
 * what never changes of them (Camunda 7 by occurrence and activity instance id, a cluster by
 * element instance key).
 */
function keyedRuns(path: readonly PathRowData[]): KeyedRun[] {
  const seen = new Map<string, number>()
  return path.map((run) => {
    const at = JSON.stringify([run.elementId, run.startedAt])
    const place = seen.get(at) ?? 0
    seen.set(at, place + 1)
    return { run, key: JSON.stringify([run.elementId, run.startedAt, place]) }
  })
}

/**
 * An instance's history in the surface's table: each element it ran through with its state (in
 * the kit's words), when it started and ended to the millisecond and how long it took; an open run
 * has no end and no duration. Its rows open nothing.
 */
export function HistoryTable({ path, nameOf, slots }: HistoryTableProps) {
  const t = useInstanceWords()
  const { PlainTable } = slots
  return (
    <PlainTable<KeyedRun>
      name="history"
      label={t("history.label")}
      columns={[
        {
          key: "element",
          label: t("history.element"),
          cell: ({ run }) => run.elementName ?? nameOf(run.elementId),
        },
        {
          key: "state",
          label: t("history.state"),
          cell: ({ run }) => <StateLabel state={STATES[run.state]} />,
        },
        {
          key: "started",
          label: t("history.started"),
          cell: ({ run }) => <InstanceTime iso={run.startedAt} precise />,
        },
        {
          key: "ended",
          label: t("history.ended"),
          cell: ({ run }) => <InstanceTime iso={run.endedAt} precise />,
        },
        {
          key: "duration",
          label: t("history.duration"),
          cell: ({ run }) =>
            run.durationMs === undefined ? <NoValue /> : formatDuration(run.durationMs),
        },
      ]}
      rows={keyedRuns(path)}
      rowKey={(row) => row.key}
      empty={t("history.empty")}
    />
  )
}
