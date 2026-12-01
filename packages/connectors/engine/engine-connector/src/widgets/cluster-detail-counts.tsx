import { formatCount, formatNumber, KpiGrid } from "@miragon/pulse-ui"
import type { ClusterDetailData, EngineDialect } from "../view-models.js"
import { AlarmCount } from "./lib/alarm-count.js"
import { clusterCountOf } from "./remediation.js"
import { useT } from "../messages/use-t.js"

/**
 * A count a capped scan cannot vouch for renders as a lower bound ("≥ 2,000") or "—", and so does a
 * count a Camunda 8 cluster stopped at ("≥ 10,000"). The affected count alarms while there are any,
 * as every open incident count does: a cluster whose incidents are all gone shows a plain 0.
 */
export function ClusterKpis({ data }: { data: ClusterDetailData }) {
  const t = useT()
  const affected = data.incidentCount ?? data.scannedIncidentCount
  const lastHour =
    data.lastHourCount !== null && data.lastHourCountAtLeast === true
      ? { atLeast: data.lastHourCount }
      : data.lastHourCount
  return (
    <KpiGrid
      boxed
      cells={[
        {
          label: t("clusterDetail.kpiAffected"),
          value: (
            <AlarmCount alarm={affected > 0 && "openIncidents"}>
              {formatCount(clusterCountOf(data))}
            </AlarmCount>
          ),
        },
        // How fast it grows is a count, not a second state (#322 U14).
        { label: t("clusterDetail.kpiNewLastHour"), value: formatCount(lastHour) },
      ]}
    />
  )
}

/**
 * Why a cause filtered by its message counts no more than its scan holds: no engine counts by a
 * message signature (Pulse's mask of a message), so where the scan does not hold the whole cause
 * its count is unknown on either dialect, the newest scanned ones a lower bound. Nothing where the cause has no message filter or its count
 * is known.
 */
export function CountedByMessage({ data }: { data: ClusterDetailData }) {
  const t = useT()
  if (data.messageSignature === null || data.incidentCount !== null) return null
  return (
    <p className="text-muted-foreground text-small">
      {t("clusterDetail.countedByMessage", { count: formatNumber(data.scannedIncidentCount) })}
    </p>
  )
}

/**
 * Whether the list's search finds a row by its business key: on Camunda 7, whose engine matches a
 * part of one; a Camunda 8 cluster's list is searched by its ids alone (`idMatcher` of the server).
 */
export function searchesKeys(dialect: EngineDialect | undefined): boolean {
  return (dialect ?? "c7") === "c7"
}
