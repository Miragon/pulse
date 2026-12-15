import {
  LogText,
  NamedId,
  SectionHeading,
  StateLabel,
  Td,
  formatCount,
  formatNumber,
} from "@miragon/pulse-ui"
import {
  HandOffButton,
  ListRow,
  ListTable,
  type ListTableColumn,
} from "@miragon/pulse-widget-shell/widgets"
import type { EngineDialect, EngineHealthCluster } from "../view-models.js"
import { routeServes } from "../view-models.dialects.js"
import type { NavIntent, OnNavigate } from "./navigation.js"
import { remediationHandOff, UNKNOWN_KEY as UNKNOWN } from "./remediation.js"
import { useFixReach } from "./lib/engine-action.js"
import { useHandOff, useHandOffsShown } from "./lib/hand-off.js"
import { incidentTypeWords } from "./lib/incident-type.js"
import { useT } from "../messages/use-t.js"

/**
 * A cluster's cause on its row's one line: its type as the kit's state label (the row's one alarm
 * sign, its icon alone under 28rem), then its message as a `LogText` line, cut with an ellipsis and
 * whole in its title, as an incident's row shows it.
 */
function ClusterCause({ cluster }: { cluster: EngineHealthCluster }) {
  const t = useT()
  return (
    <div className="flex min-w-0 items-center gap-3 @max-md:gap-1.5">
      <StateLabel state="incident" iconOnlyBelow="md" className="shrink-0">
        {incidentTypeWords(cluster.incidentType, t)}
      </StateLabel>
      {cluster.representativeMessage && (
        <div data-incident-message="" className="min-w-0">
          <LogText kind="message" text={cluster.representativeMessage} line />
        </div>
      )}
    </div>
  )
}

/**
 * Where a cause lies: "N processes" over several (a process is a key in one tenant, so a key in
 * two tenants is two), else its one process by name, named with its tenant where it has one.
 */
function scopeOf(
  t: ReturnType<typeof useT>,
  cluster: EngineHealthCluster,
  primaryKey: string | undefined,
): string {
  const processes = cluster.processes ?? cluster.processDefinitionKeys
  if (processes.length > 1) {
    return t("engineHealth.scopeProcesses", { count: formatNumber(processes.length) })
  }
  const process = cluster.processDefinitionName ?? primaryKey ?? UNKNOWN
  const tenant = cluster.processes?.[0]?.tenantId
  return tenant === undefined ? process : t("cockpit.crumb.processInTenant", { process, tenant })
}

/**
 * Where a cause opens: its cause view, which keeps its scope (activity, type and message
 * signature), never a list that loses the root-cause filter, on either dialect (`ROUTE_DIALECTS`,
 * a Camunda 8 cluster's since #767 C7); where that view does not read the engine's dialect, the
 * incidents of its most affected process.
 */
function causeIntent(cluster: EngineHealthCluster, dialect: EngineDialect | undefined): NavIntent {
  const process = cluster.processes?.[0]
  if (routeServes("cluster-detail", dialect) || process === undefined) {
    return {
      type: "cluster-detail",
      activityId: cluster.activityId,
      incidentType: cluster.incidentType,
      messageSignature: cluster.messageSignature,
      label: cluster.activityName ?? undefined,
    }
  }
  return {
    type: "process-incidents",
    processDefinitionKey: process.processDefinitionKey,
    ...(process.tenantId === undefined ? {} : { tenantId: process.tenantId }),
    label: cluster.processDefinitionName ?? undefined,
  }
}

/**
 * One cross-process incident cluster (#322 U12) as a table row: the row opens the cluster on a
 * click or Enter (`causeIntent`) and copies its activity's id (one row convention); its counts are
 * neutral numbers (the type's label alarms), and the hand-off sits at the row's end where the host
 * shows one: a plan of the fix only where the host may run the retry it plans (its dialect's,
 * `useFixReach`: never on a read-only engine, a cluster that takes no write among them, nor on a
 * cluster's cause of a type its retry does not take), else the error's explanation, which says
 * what this connection can change there.
 */
function ClusterRow({
  cluster,
  engine,
  dialect,
  go,
  handOffs,
}: {
  cluster: EngineHealthCluster
  engine: string
  dialect: EngineDialect | undefined
  go: OnNavigate
  handOffs: boolean
}) {
  const t = useT()
  const { ask } = useHandOff()
  const reach = useFixReach(engine, dialect, [cluster.incidentType])
  const primaryKey = cluster.processDefinitionKeys.find((k) => k !== UNKNOWN)
  const drill = () => go(causeIntent(cluster, dialect))

  const scope = scopeOf(t, cluster, primaryKey)
  const label = t("engineHealth.clusterRowLabel", {
    activity: cluster.activityName ?? cluster.activityId,
  })

  return (
    <ListRow label={label} onOpen={drill} copy={cluster.activityId}>
      <Td>
        <NamedId name={cluster.activityName} id={cluster.activityId} />
      </Td>
      <Td>
        <ClusterCause cluster={cluster} />
      </Td>
      {/* A capped scan vouches for its scanned share only (#335): a lower bound, never its size. */}
      <Td align="right" className="tabular-nums">
        {formatCount(cluster.incidentCount ?? { atLeast: cluster.scannedIncidentCount })}
      </Td>
      <Td>
        <span className="block max-w-48 truncate" title={scope}>
          {scope}
        </span>
      </Td>
      {handOffs && (
        <Td align="right">
          <HandOffButton
            action={reach === "fix" ? "planFix" : "explainError"}
            variant="icon"
            size="xs"
            about={label}
            prompt={ask(remediationHandOff(cluster, engine, reach))}
          />
        </Td>
      )}
    </ListRow>
  )
}

/**
 * The top failures as one table, a row per cause: the activity and the cause fit their line, the
 * counts and the process beside them give way first in a narrow card, the hand-off at the row's
 * end only where the host shows one. Its region carries the section's name, so the heading names
 * one landmark, not two.
 */
export function ClustersSection({
  clusters,
  engine,
  dialect,
  go,
}: {
  clusters: EngineHealthCluster[]
  engine: string
  /** The engine's dialect, which decides where a cause opens; Camunda 7's where unknown. */
  dialect?: EngineDialect | undefined
  go: OnNavigate
}) {
  const t = useT()
  const handOffs = useHandOffsShown()
  if (clusters.length === 0) return null
  const title = t("engineHealth.clustersHeading")
  const columns: ListTableColumn[] = [
    { label: t("engineHealth.colActivity"), fit: true },
    { label: t("engineHealth.colCause") },
    { label: t("engineHealth.colIncidents"), align: "right", fit: true },
    { label: t("engineHealth.colProcess"), hideBelow: "md" },
    ...(handOffs
      ? [{ label: t("engineHealth.colActions"), align: "right" as const, fit: true }]
      : []),
  ]
  return (
    <div className="flex flex-col">
      <SectionHeading as="h2" title={title} />
      <ListTable ariaLabel={title} columns={columns}>
        {clusters.map((cluster) => (
          <ClusterRow
            key={cluster.id}
            cluster={cluster}
            engine={engine}
            dialect={dialect}
            go={go}
            handOffs={handOffs}
          />
        ))}
      </ListTable>
    </div>
  )
}
