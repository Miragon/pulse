import type { CauseListsData } from "@miragon/pulse-screens"
import { Button } from "@miragon/pulse-ui"
import { PageLink, type Navigate } from "../../router/page-link.js"
import { incidentsUrlOf, type IncidentsFilter } from "../../router/incidents-address.js"
import { useT } from "../../messages/index.js"
import { targetUrl } from "../slots.js"

/**
 * The process screen of a cause that lies in one process on one engine, at its latest version;
 * none where it spans more, since a process screen shows one engine's process.
 */
function processUrlOf({ processes, groups }: CauseListsData): string | undefined {
  const engines = [...new Set(groups.flatMap((group) => group.engines))]
  if (processes.length !== 1 || engines.length !== 1) return undefined
  const [process] = processes
  const [engine] = engines
  return targetUrl({
    kind: "process",
    engine,
    bpmnProcessId: process.bpmnProcessId,
    tenantId: process.tenantId,
  })
}

/**
 * A cause's ways on (2.4), links of the page in a new entry of its history: View process, where it
 * lies in one process on one engine, and Where else this message fails, every engine and process
 * where its message fails (the screen narrowed to the message's signature alone). No way leads to
 * the instances with incident at its element: that list opens one version, the cause's rows span
 * every version.
 */
export function CauseActions({
  filter,
  causes,
  navigate,
}: {
  readonly filter: IncidentsFilter
  readonly causes: CauseListsData
  readonly navigate: Navigate
}) {
  const t = useT()
  const process = processUrlOf(causes)
  return (
    <>
      {process !== undefined && (
        <Button asChild variant="link" size="xs">
          <PageLink href={process} navigate={navigate} data-part="view-process">
            {t("screen.incidents.viewProcess")}
          </PageLink>
        </Button>
      )}
      {filter.signature !== undefined && (
        <Button asChild variant="link" size="xs">
          <PageLink
            href={incidentsUrlOf({ signature: filter.signature })}
            navigate={navigate}
            data-part="elsewhere"
          >
            {t("screen.incidents.elsewhere")}
          </PageLink>
        </Button>
      )}
    </>
  )
}
