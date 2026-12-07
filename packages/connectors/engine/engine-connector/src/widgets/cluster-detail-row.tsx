import { formatClock, formatInstant, NamedId, namesApart, shortId, Td } from "@miragon/pulse-ui"
import { ListRow } from "@miragon/pulse-widget-shell/widgets"
import type { ClusterIncidentRow, EngineDialect } from "../view-models.js"
import type { T } from "../messages/use-t.js"
import { useNav } from "./navigation.js"
import { InstanceLabel } from "./lib/identity.js"
import { incidentPlaceOf } from "./lib/incident-place.js"
import { instanceName } from "./lib/write-feedback.js"

// The rows of a cause's incidents (`ClusterDetailWidget`): each names its instance, and two of one
// instance their incident's short id too.

/**
 * The name of each row, an incident by its instance: two incidents of one instance (two failed
 * jobs of one multi-instance activity) lead with the short id of the incident each opens and
 * copies (#838); a row the engine reported without an incident id opens and copies nothing, so
 * it carries no name (`ListRow`) and has no id to add.
 */
export function rowLabels(
  t: T,
  rows: readonly ClusterIncidentRow[],
): (row: ClusterIncidentRow) => string {
  const ref = (row: ClusterIncidentRow) => instanceName(row.processInstanceId, row.businessKey)
  return namesApart(
    rows,
    (row) => t("clusterDetail.rowLabel", { ref: ref(row) }),
    (row) =>
      row.incidentId
        ? t("clusterDetail.rowLabelApart", { ref: ref(row), incident: shortId(row.incidentId) })
        : t("clusterDetail.rowLabel", { ref: ref(row) }),
  )
}

/**
 * One incident of the cause (#322 U2, U13), named by its instance (`rowLabels`): the row opens
 * the incident on a click or Enter (on a Camunda 8 cluster the instance that holds it, the
 * incident in focus: `incidentPlaceOf`) and copies its id on Ctrl or Cmd with C (one row
 * convention); its instance is a step on from the incident. A row the engine reported without an
 * incident id opens nothing.
 */
export function IncidentRow({
  row,
  label,
  activityName,
  showProcess,
  dialect,
}: {
  row: ClusterIncidentRow
  label: string
  activityName: string | null
  showProcess: boolean
  dialect: EngineDialect | undefined
}) {
  const go = useNav()
  return (
    <ListRow
      label={label}
      onOpen={
        row.incidentId
          ? () =>
              go(
                incidentPlaceOf(
                  {
                    incidentId: row.incidentId,
                    processInstanceId: row.processInstanceId,
                    activityName,
                    businessKey: row.businessKey,
                  },
                  dialect,
                ),
              )
          : undefined
      }
      copy={row.incidentId || undefined}
    >
      <Td>
        <InstanceLabel id={row.processInstanceId} businessKey={row.businessKey} />
      </Td>
      {showProcess && (
        <Td>
          <NamedId name={row.processDefinitionName} id={row.processDefinitionKey} />
        </Td>
      )}
      <Td align="right" className="text-muted-foreground text-small whitespace-nowrap tabular-nums">
        {/* The clock without seconds, its day on another day, the whole instant in its title. */}
        <span title={formatInstant(row.incidentTimestamp)}>
          {formatClock(row.incidentTimestamp, { seconds: false })}
        </span>
      </Td>
    </ListRow>
  )
}
