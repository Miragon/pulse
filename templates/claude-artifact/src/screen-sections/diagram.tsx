import { Panel, SectionState, Skeleton } from "@miragon/pulse-ui"
import {
  BpmnDiagram,
  DiagramLegend,
  parseBpmnNames,
  type DiagramCountKind,
} from "@miragon/pulse-ui/bpmn"
import { useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { countsPerElementRead, decorationsOf, readScreenDiagram } from "../data/process-screen.ts"
import { useT } from "../messages.ts"
import { goTo, rowAnchor } from "../sections/anchors.ts"

/** The diagram's room while its first read runs: about the height it draws in. */
const SKELETON_HEIGHT = 320

/**
 * Where a count on the diagram leads on this page, the first of these the page holds: an element's
 * root incidents to its row of Open incidents by element, the incidents in the instances it called
 * to its line under them, its running instances to its row of Running instances by element, each
 * else to its table.
 */
export function screenCountTargets(elementId: string, kind: DiagramCountKind): readonly string[] {
  switch (kind) {
    case "incidents":
      return [rowAnchor("incidents", elementId), "incidents"]
    case "incidentsInCalledInstances":
      return [rowAnchor("calledIncidents", elementId), "incidents"]
    case "running":
      return [rowAnchor("running", elementId), "running"]
  }
}

/**
 * The shown version's diagram with its counts as the web app's process screen draws them (the
 * screen's badges, decorated as the shared screens decorate a diagram): the root incidents at each
 * element (its outline marked), apart the incidents in the instances a call activity called, and
 * the running instances. Where the server could not read the counts per element, the diagram draws
 * none and says so under it, with no scope and no legend of badges it does not draw. Its XML is
 * the second call of a load, `engine_get_process_definition_xml` of the version the screen shows.
 */
export function ScreenDiagramSection({ processKey }: { readonly processKey: string }) {
  const t = useT()
  const section = useSectionRead(["diagram", processKey], (reader) =>
    readScreenDiagram(reader, processKey),
  )
  // The version the badges count: none while nothing is read, or where no count was.
  const read = section.data
  const counted =
    read && countsPerElementRead(read.screen) ? read.screen.selected?.version : undefined
  return (
    <Panel
      title={t("diagram.title")}
      hint={counted === undefined ? undefined : t("screen.diagram.scope", { version: counted })}
      trailing={
        counted === undefined ? undefined : (
          <DiagramLegend scope={t("screen.legend.scope", { version: counted })} />
        )
      }
    >
      <SectionState
        state={section.state}
        onRetry={section.retry}
        skeleton={<Skeleton className="w-full" style={{ height: SKELETON_HEIGHT }} />}
      >
        {({ screen, xml }) => {
          if (screen.selected === null) {
            return <p className="text-muted-foreground m-0">{t("screen.diagram.noVersion")}</p>
          }
          if (xml === null) {
            return <p className="text-muted-foreground m-0">{t("diagram.noXml")}</p>
          }
          const name = parseBpmnNames(xml, screen.bpmnProcessId).name
          return (
            <div className="flex flex-col gap-3">
              <BpmnDiagram
                xml={xml}
                decorations={decorationsOf(screen)}
                ariaLabel={t("diagram.label", {
                  process: name ?? processKey,
                  version: screen.selected.version,
                })}
                selectable={() => true}
                onSelect={(element, count) => {
                  goTo(screenCountTargets(element.id, count.kind))
                }}
              />
              {!countsPerElementRead(screen) && (
                <p className="text-muted-foreground m-0">{t("screen.elements.unread")}</p>
              )}
            </div>
          )
        }}
      </SectionState>
    </Panel>
  )
}
