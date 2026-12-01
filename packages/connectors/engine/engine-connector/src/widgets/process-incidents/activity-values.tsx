import { type Count, NamedId, Section, Td, formatCount } from "@miragon/pulse-ui"
import { ListTable, type ListTableColumn } from "@miragon/pulse-widget-shell/widgets"
import { useT } from "../../messages/use-t.js"

/**
 * A count column of the values table: its header and its count per element, a lower bound as one
 * and an unknown one "—".
 */
export interface ValueColumn<A> extends Pick<ListTableColumn, "hideBelow"> {
  label: string
  value: (activity: A) => Count
}

interface ActivityRow {
  activityId: string
  activityName: string | null
  inDiagram: boolean | null
}

/**
 * The numbers behind a flow mode's badges or heat, one row per element, and the diagram's text
 * alternative; an element only older versions have is marked, since the diagram cannot show it,
 * and `details` adds what else a row's element says (an undivided container's incidents).
 */
export function ActivityValues<A extends ActivityRow>({
  activities,
  columns,
  details,
}: {
  activities: readonly A[]
  columns: ReadonlyArray<ValueColumn<A>>
  details?: (activity: A) => readonly string[]
}) {
  const t = useT()
  const title = t("procIncFlow.valuesTitle")
  const detailOf = (activity: A) => {
    const all = [
      ...(activity.inDiagram === false ? [t("procIncFlow.olderVersionsOnly")] : []),
      ...(details?.(activity) ?? []),
    ]
    return all.length > 0 ? all : undefined
  }
  return (
    <Section as="h2" title={title}>
      <ListTable
        ariaLabel={title}
        columns={[
          { label: t("procIncFlow.valuesColActivity") },
          ...columns.map(({ label, hideBelow }) => ({ label, hideBelow, align: "right" as const })),
        ]}
      >
        {activities.map((activity) => (
          <tr key={activity.activityId}>
            <Td>
              <NamedId
                name={activity.activityName}
                id={activity.activityId}
                detail={detailOf(activity)}
              />
            </Td>
            {columns.map((column) => (
              <Td key={column.label} align="right" className="tabular-nums">
                {formatCount(column.value(activity))}
              </Td>
            ))}
          </tr>
        ))}
      </ListTable>
    </Section>
  )
}
