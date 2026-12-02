import { useEffect } from "react"
import { Icon, shortId, WidgetHeader } from "@miragon/pulse-ui"
import { useToolQuery, ViewDataState, WidgetShell } from "@miragon/pulse-widget-shell/widgets"
import { CircleX } from "lucide-react"
import { incidentAtInstanceOf } from "../../frame/nav-sections.js"
import { useT } from "../../messages/index.js"
import { COCKPIT_VIEW, screenUrlOf } from "../../router/routes.js"
import { useEngineDialect } from "../screen-shown.js"
import {
  INCIDENT_DETAIL_FEED,
  type IncidentDetailFeed,
  type IncidentStartFeed,
} from "./instance-feed.js"

/**
 * The address of the incident `read` names, under the instance that holds its root: a copy at a
 * call activity leads to the root incident in the instance it called, a root incident to itself.
 */
export function incidentUrlOf(engine: string, incident: string, read: IncidentDetailFeed): string {
  const { rootCause } = read
  return rootCause === null
    ? screenUrlOf({ kind: "instance", engine, instance: read.processInstanceId, incident })
    : screenUrlOf({
        kind: "instance",
        engine,
        instance: rootCause.processInstanceId,
        incident: rootCause.incidentId,
      })
}

/**
 * The address of the instance the cockpit's start of an incident opened (a cluster's, which holds
 * it), the incident in focus; none where the start opened no instance.
 */
export function startUrlOf(engine: string, incident: string, read: IncidentStartFeed) {
  const view = read.start?.view
  if (view?.processInstanceId === undefined) return undefined
  const focus = view.incidentId ?? incident
  return screenUrlOf({
    kind: "instance",
    engine,
    instance: view.processInstanceId,
    incident: focus,
  })
}

/**
 * The read that finds the instance of `incident` on `engine`: the cockpit's start of its incident
 * view where that opens at the instance (a Camunda 8 cluster's, `INCIDENT_AT_INSTANCE`), else the
 * incident view's feed.
 */
function incidentReadOf(engine: string, incident: string, atInstance: boolean) {
  return atInstance
    ? { tool: COCKPIT_VIEW, args: { view: "incident-detail", engine, incidentId: incident } }
    : { tool: INCIDENT_DETAIL_FEED, args: { engine, incidentId: incident } }
}

/**
 * Finds the instance of an incident the page knows by its id alone, through the cockpit's incident
 * feed (`engine_incident_detail_data`, Camunda 7's) or, on a Camunda 8 cluster, the cockpit's start
 * of its incident view, which opens at the instance that holds it, and names the page's entry anew
 * with the incident's address under the instance that holds its root, so Back never comes here
 * again. While it reads the bar names the incident; a failed read says so with Try again unless no
 * retry changes it.
 */
export function IncidentResolve({
  engine,
  incident,
  navigate,
  ready,
}: {
  engine: string
  incident: string
  navigate: (url: string, entry?: "push" | "replace") => void
  ready: boolean
}) {
  const t = useT()
  const atInstance = incidentAtInstanceOf(useEngineDialect(engine))
  const read = incidentReadOf(engine, incident, atInstance)
  const query = useToolQuery<IncidentDetailFeed | IncidentStartFeed>(
    ["web:incident-of", engine, incident, read.tool],
    read.tool,
    read.args,
    { enabled: ready },
  )
  const { data, error } = query
  useEffect(() => {
    if (data === undefined) return
    const url = atInstance
      ? startUrlOf(engine, incident, data as IncidentStartFeed)
      : incidentUrlOf(engine, incident, data as IncidentDetailFeed)
    if (url !== undefined) navigate(url, "replace")
  }, [atInstance, data, engine, incident, navigate])
  const id = shortId(incident)
  return (
    <main data-slot="incident-resolve" className="flex min-w-0 flex-col">
      <WidgetShell
        header={
          <WidgetHeader
            title={t("incident.title", { incident: id })}
            icon={<Icon icon={CircleX} />}
          />
        }
      >
        <ViewDataState
          loading={error === null}
          error={error}
          onRetry={() => void query.refetch()}
          emptyText=""
          loadingText={t("incident.resolving", { incident: id })}
          errorTitle={t("incident.resolveFailed", { incident: id })}
          retryLabel={t("action.tryAgain")}
        />
      </WidgetShell>
    </main>
  )
}
