import { useMemo } from "react"
import { Section, SectionHeading } from "@miragon/pulse-ui"
import type { DiagramMarker } from "@miragon/pulse-ui/bpmn"
import type { InstanceDetailData, OpenUserTask } from "../../view-models.js"
import { BpmnDiagram } from "../bpmn-diagram.js"
import { ActivityNode } from "../instance-sections.js"
import { useT } from "../../messages/use-t.js"
import { WaitsSection } from "./waits.js"

/** The diagram under its heading, or in its place why it was not read; nothing without either. */
function DiagramPart({
  definitionId,
  unread,
  engineId,
  markers,
}: {
  definitionId: string | null
  unread: boolean
  engineId: string | undefined
  markers: DiagramMarker[]
}) {
  const t = useT()
  if (!definitionId && !unread) return null
  return (
    <>
      <SectionHeading as="h2" title={t("instanceDetail.sectionDiagram")} />
      {definitionId ? (
        <BpmnDiagram definitionId={definitionId} engineId={engineId} markers={markers} />
      ) : (
        <p className="text-muted-foreground text-dense">{t("instanceDetail.diagramUnread")}</p>
      )}
    </>
  )
}

/**
 * The instance's diagram with its markers and, beside it, where its tokens are: Camunda 7's
 * activity tree, or a Camunda 8 cluster's waits (`waits`). A version whose diagram could not be read
 * (`diagramUnread`, one the cluster no longer answers) says so in the diagram's place.
 */
export function InstanceDiagramSection({
  data,
  engineId,
  visibleTasks,
}: {
  data: Pick<
    InstanceDetailData,
    | "diagramDefinitionId"
    | "diagramUnread"
    | "activityTree"
    | "activeActivityIds"
    | "incidentActivityIds"
    | "waits"
  >
  engineId?: string
  visibleTasks: OpenUserTask[]
}) {
  const t = useT()
  const { diagramDefinitionId, activityTree, activeActivityIds, incidentActivityIds, waits } = data
  // Where the instance waits, its open user tasks and its incidents, the strongest one an element.
  const markers = useMemo<DiagramMarker[]>(
    () => [
      ...activeActivityIds.map((elementId) => ({ elementId, kind: "running" as const })),
      ...visibleTasks.map((task) => ({
        elementId: task.taskDefinitionKey,
        kind: "openTask" as const,
      })),
      ...incidentActivityIds.map((elementId) => ({ elementId, kind: "incident" as const })),
    ],
    [activeActivityIds, incidentActivityIds, visibleTasks],
  )
  const unread = data.diagramUnread === true
  if (!diagramDefinitionId && !activityTree && !unread && waits === undefined) return null
  return (
    <section>
      <DiagramPart
        definitionId={diagramDefinitionId}
        unread={unread}
        engineId={engineId}
        markers={markers}
      />
      {/* Textual token view next to the diagram: shows multi-instance
          nesting the diagram overlay can't, collapsed by default. */}
      {activityTree && (
        <Section as="h2" title={t("instanceDetail.sectionActivityTree")}>
          <ActivityNode node={activityTree} />
        </Section>
      )}
      {waits !== undefined && <WaitsSection waits={waits} />}
    </section>
  )
}
