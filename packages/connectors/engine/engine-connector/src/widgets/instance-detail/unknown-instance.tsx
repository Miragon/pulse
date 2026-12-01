import { EmptyState, shortId, WidgetHeader } from "@miragon/pulse-ui"
import { WidgetShell } from "@miragon/pulse-widget-shell/widgets"
import { useT } from "../../messages/use-t.js"

/**
 * The code of the refusal of an instance the engine does not know, running or ended, as a tool
 * error prints it before its text: a Camunda 8 cluster's instance and history read the web app's
 * instance screen, which refuses such an instance so (`UNKNOWN_INSTANCE`); a Camunda 7 engine's
 * read fails with the engine's own answer instead.
 */
const UNKNOWN_INSTANCE = /^\[UNKNOWN_INSTANCE\]/

/** Whether `error` is the refusal of an instance the engine does not know, running or ended. */
export function isUnknownInstance(error: unknown): boolean {
  return error instanceof Error && UNKNOWN_INSTANCE.test(error.message)
}

/**
 * What happened to an instance the engine does not know, running or ended, and what to do, with no
 * Try again, since a retry finds none either: the one state of its routes, and of its History tab
 * where the instance went between its read and the tab's.
 */
export function UnknownInstanceNote({
  instanceId,
  engine,
}: {
  instanceId: string
  engine: string
}) {
  const t = useT()
  return (
    <EmptyState
      titleAs="h2"
      title={t("instanceDetail.unknownTitle", { id: shortId(instanceId), engine })}
      description={t("instanceDetail.unknownHint")}
    />
  )
}

/** The one state of a route of an instance the engine does not know, under the route's bar. */
export function UnknownInstanceState({
  instanceId,
  engine,
  title,
}: {
  instanceId: string
  engine: string
  /** The route's title, which its bar keeps. */
  title?: string
}) {
  return (
    <WidgetShell header={title && <WidgetHeader title={title} />}>
      <UnknownInstanceNote instanceId={instanceId} engine={engine} />
    </WidgetShell>
  )
}
