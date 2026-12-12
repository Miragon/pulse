import { useMemo, type ReactNode } from "react"
import {
  Alert,
  AlertDescription,
  type Count,
  TableEmptyState,
  formatNumber,
} from "@miragon/pulse-ui"
import type { DiagramDecoration } from "@miragon/pulse-ui/bpmn"
import { HostModelContext } from "@miragon/pulse-widget-shell/widgets"
import { useT } from "../../messages/use-t.js"
import type {
  ProcessElementCounts,
  ProcessElementRow,
  ProcessIncidentsData,
} from "../../view-models.js"
import { BpmnDiagram } from "../bpmn-diagram.js"
import { useClusterCancelRuns, useRetryRuns } from "../lib/engine-action.js"
import { useHandOff, type ViewContext } from "../lib/hand-off.js"
import { ActivityValues, type ValueColumn } from "./activity-values.js"

/**
 * The process flow of a Camunda 8 cluster (#767, slice C4): its counts per element
 * (`ProcessIncidentsData.elements`, `engine_activity_counts`' answer for the process) on the
 * diagram they were summed onto, in the one badge scheme. "Incidents" draws each element's open
 * root incidents and an undivided container's incidents together as one quiet badge; "Running"
 * every count with the values per activity, each element's jobs without retries among them as on
 * Camunda 7 (#841 J6) and its open user tasks (U3, on Camunda 7 too since #941), a lower bound
 * shown as one; "Throughput" says why a cluster has none.
 */

/** How many elements the model context names: the ones with the most running. */
const MODEL_CONTEXT_TOP = 3

/**
 * What the model hears of the cluster: read-only, or one that takes the contract's writes, the
 * retry (#842 S6) and the variable change (S9), under admin the cancel of a root instance too
 * (S8), as the cockpit's and an instance's contexts say them.
 */
const RUNNING_READ_ONLY =
  "The operator is viewing what runs at each activity of a process on a Camunda 8 cluster, which Pulse reads and never changes, summed over the versions that run something."
const RUNNING_RETRIES =
  "The operator is viewing what runs at each activity of a process on a Camunda 8 cluster, where Pulse retries an incident of a job without retries or sets an instance's own variable, and changes nothing else, summed over the versions that run something."
const RUNNING_CANCELS =
  "The operator is viewing what runs at each activity of a process on a Camunda 8 cluster, where Pulse retries an incident of a job without retries, sets an instance's own variable or cancels a root instance, and changes nothing else, summed over the versions that run something."

/** Which of the contract's writes run on the cluster here: the retry, and with it the variable change, and the cancel. */
interface ClusterWrites {
  writable: boolean
  cancels: boolean
}

/** The badges "Incidents" draws: an element's root incidents, a container's undivided ones. */
function incidentDecorations(elements: ProcessElementCounts): DiagramDecoration[] {
  return elements.decorations
    .map(({ elementId, counts, incident }) => ({
      elementId,
      counts: counts.filter(({ kind, undivided }) => kind === "incidents" || undivided === true),
      incident,
    }))
    .filter(({ counts }) => counts.length > 0)
}

/**
 * A row's jobs without retries or open user tasks: exact, a lower bound where the cluster's is
 * one, else unread.
 */
const boundOf = (count: number | null, atLeast: true | undefined): Count =>
  count !== null && atLeast === true ? { atLeast: count } : count

/** A row's root incidents: exact, an undivided one's known own as a lower bound, else unknown. */
function ownIncidentsOf(row: ProcessElementRow): Count {
  if (row.undivided === undefined) return row.incidents
  return row.ownIncidentsAtLeast === undefined ? null : { atLeast: row.ownIncidentsAtLeast }
}

/**
 * What the model reads off the cluster's running view: typed counts and ids, names fenced; the
 * cluster read-only unless the retry runs on it here (`writes.writable`, the retry's gate), with
 * every write that runs there, as the cockpit's own context says it.
 */
function describeClusterRunning(
  data: ProcessIncidentsData,
  elements: ProcessElementCounts,
  writes: ClusterWrites,
): ViewContext {
  const top = elements.activities.filter((row) => row.running > 0).slice(0, MODEL_CONTEXT_TOP)
  const topFacts: Record<string, string | number> = {}
  top.forEach((row, index) => {
    topFacts[`top${index + 1}ActivityId`] = row.activityId
    topFacts[`top${index + 1}Running`] = row.running
  })
  return {
    summary: writes.writable
      ? writes.cancels
        ? RUNNING_CANCELS
        : RUNNING_RETRIES
      : RUNNING_READ_ONLY,
    ids: {
      engine: data.engineId,
      processDefinitionKey: data.processDefinitionKey,
      tenantId: data.tenantId,
      diagramDefinitionId: elements.definitionId,
    },
    facts: {
      versions: elements.versionsCounted,
      diagramVersion: elements.version,
      activitiesRunning: elements.activities.filter((row) => row.running > 0).length,
      activitiesUndivided: elements.activities.filter((row) => row.undivided === true).length,
      ...topFacts,
    },
    untrusted: top.map((row, index) => ({ label: `top${index + 1}Name`, text: row.activityName })),
  }
}

/**
 * What the counts say beside the diagram: none read for the process alone, or read on another
 * version's diagram than the process's latest (a version deployed between the two reads).
 */
function ClusterCountsNote({
  data,
}: {
  data: Pick<ProcessIncidentsData, "elements" | "diagramVersion">
}) {
  const t = useT()
  const { elements } = data
  if (elements !== null && elements !== undefined && elements.version === data.diagramVersion) {
    return null
  }
  return (
    <Alert className="mb-2">
      <AlertDescription>
        {elements
          ? t("procIncFlow.countsOtherVersion", { version: elements.version })
          : t("procIncFlow.countsUnread")}
      </AlertDescription>
    </Alert>
  )
}

/**
 * Whether the counts sit on another version's diagram than the process's latest (a version
 * deployed between the two reads, either way): their captions then name it without "latest".
 */
function onOtherVersion(
  data: Pick<ProcessIncidentsData, "diagramVersion">,
  elements: ProcessElementCounts | null,
): elements is ProcessElementCounts {
  return elements !== null && elements.version !== data.diagramVersion
}

/** "Incidents" on a cluster: each element's root incidents on the diagram they were summed onto. */
export function ClusterIncidentsFlow({
  data,
  engine,
  definitionId,
  toolbar,
}: {
  data: ProcessIncidentsData
  engine: string
  definitionId: string
  toolbar: (caption: string) => ReactNode
}) {
  const t = useT()
  const { elements = null } = data
  const decorations = useMemo(
    () => (elements === null ? [] : incidentDecorations(elements)),
    [elements],
  )
  return (
    <>
      {toolbar(
        onOtherVersion(data, elements)
          ? t("procIncFlow.countsDiagramVersion", { version: elements.version })
          : t("procIncFlow.diagramVersion", { version: data.diagramVersion }),
      )}
      <ClusterCountsNote data={data} />
      <BpmnDiagram
        definitionId={elements?.definitionId ?? definitionId}
        engineId={engine}
        decorations={decorations}
      />
    </>
  )
}

/** The values per activity of the cluster's running view, a container's undivided incidents named. */
function ClusterValues({ rows }: { rows: readonly ProcessElementRow[] }) {
  const t = useT()
  const columns: ValueColumn<ProcessElementRow>[] = [
    {
      label: t("procIncFlow.valuesColRunning"),
      value: (row) => (row.undivided ? { atLeast: row.running } : row.running),
    },
    { label: t("procIncFlow.valuesColIncidents"), value: ownIncidentsOf },
    ...(rows.some((row) => row.undivided || (row.incidentsInCalledInstances ?? 0) > 0)
      ? [
          {
            label: t("procIncFlow.valuesColCalledIncidents"),
            value: (row: ProcessElementRow) => row.incidentsInCalledInstances,
          },
        ]
      : []),
    {
      label: t("procIncFlow.valuesColFailedJobs"),
      value: (row) => boundOf(row.failedJobs, row.failedJobsAtLeast),
      hideBelow: "sm",
    },
    {
      label: t("procIncFlow.valuesColOpenTasks"),
      value: (row) => boundOf(row.openTasks, row.openTasksAtLeast),
      hideBelow: "sm",
    },
  ]
  return (
    <ActivityValues<ProcessElementRow>
      activities={rows}
      columns={columns}
      details={(row) =>
        row.undivided
          ? [t("procIncFlow.undividedTogether", { count: formatNumber(row.incidents) })]
          : []
      }
    />
  )
}

/** "Running" on a cluster: every count on the diagram it was summed onto, and its values. */
export function ClusterRunningFlow({
  data,
  engine,
  toolbar,
}: {
  data: ProcessIncidentsData
  engine: string
  toolbar: (caption: string) => ReactNode
}) {
  const t = useT()
  const { context } = useHandOff()
  const writes = {
    writable: useRetryRuns(engine, "c8"),
    cancels: useClusterCancelRuns(engine, "c8"),
  }
  const { elements = null } = data
  if (elements === null) {
    return (
      <>
        {toolbar(t("procIncFlow.diagramVersion", { version: data.diagramVersion }))}
        <ClusterCountsNote data={data} />
      </>
    )
  }
  return (
    <>
      <HostModelContext content={context(describeClusterRunning(data, elements, writes))}>
        {null}
      </HostModelContext>
      {toolbar(
        t(
          onOtherVersion(data, elements)
            ? "procIncFlow.countsRunningCaption"
            : "procIncFlow.runningCaption",
          {
            version: elements.version,
            count: formatNumber(elements.versionsCounted),
          },
        ),
      )}
      <ClusterCountsNote data={data} />
      <BpmnDiagram
        definitionId={elements.definitionId}
        engineId={engine}
        decorations={elements.decorations}
      />
      {elements.activities.length === 0 ? (
        <TableEmptyState>{t("procIncFlow.noneRunning")}</TableEmptyState>
      ) : (
        <ClusterValues rows={elements.activities} />
      )}
    </>
  )
}

/** "Throughput" on a cluster: none, and why. */
export function ClusterThroughputNote({
  data,
  toolbar,
}: {
  data: ProcessIncidentsData
  toolbar: (caption: string) => ReactNode
}) {
  const t = useT()
  return (
    <>
      {toolbar(t("procIncFlow.diagramVersion", { version: data.diagramVersion }))}
      <Alert>
        <AlertDescription>{t("procIncFlow.throughputCluster")}</AlertDescription>
      </Alert>
    </>
  )
}
