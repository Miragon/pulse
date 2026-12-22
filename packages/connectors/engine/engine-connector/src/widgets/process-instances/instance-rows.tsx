import { TableEmptyState } from "@miragon/pulse-ui"
import { ListTable } from "@miragon/pulse-widget-shell/widgets"
import type { ProcessInstanceRow, ProcessInstancesData } from "../../view-models.js"
import { useT } from "../../messages/use-t.js"
import { useNav } from "../navigation.js"
import { instanceName } from "../lib/write-feedback.js"
import { InstanceRow } from "./instance-row.js"
import { instanceColumns } from "./list-parts.js"

/** What the rows read: the paged list's rows, the page on screen, the view's title, its engine. */
interface RowsParts {
  readonly list: {
    readonly paged: { readonly items: readonly ProcessInstanceRow[] }
    /** The search matches a whole business key: a cluster's list, or one by conditions. */
    readonly wholeKey: boolean
  }
  readonly data: ProcessInstancesData
  readonly title: string
  readonly engine: string
  readonly actions: boolean
}

/** A row's drills: its instance, and its process where the row names one. */
function useRowDrills() {
  const go = useNav()
  return {
    openInstance: (instance: ProcessInstanceRow) =>
      go({
        type: "instance-detail",
        processInstanceId: instance.id,
        label: instanceName(instance.id, instance.businessKey),
      }),
    openProcess: (instance: ProcessInstanceRow) => {
      if (!instance.processDefinitionKey) return
      go({
        type: "process-detail",
        processDefinitionKey: instance.processDefinitionKey,
        ...(instance.tenantId === undefined ? {} : { tenantId: instance.tenantId }),
        label: instance.processDefinitionName ?? undefined,
      })
    },
  }
}

/**
 * What says the page holds no row: a cluster that lists no process to the server counts none
 * (`allCount` null on its first page), a search or a filter that matches nothing, or no instance
 * running; a search says what it matches, a cluster's a whole business key. Whether a filter holds
 * is the page's echo, never the reader's clicks: a list may open on conditions (#980).
 */
function NoInstances({ list, data }: Pick<RowsParts, "list" | "data">) {
  const t = useT()
  if (data.allCount === null) {
    return <TableEmptyState>{t("processInstances.unlisted")}</TableEmptyState>
  }
  const searchHint = list.wholeKey
    ? "processInstances.noMatchSearchCluster"
    : "processInstances.noMatchSearch"
  return (
    <TableEmptyState description={data.filters.search ? t(searchHint) : undefined}>
      {Object.values(data.filters).some(Boolean)
        ? t("processInstances.noMatch")
        : t("processInstances.noRunningInstances")}
    </TableEmptyState>
  )
}

/** The page's rows, each opening its instance and its process; else what says there are none. */
export function InstanceRows({ list, data, title, engine, actions }: RowsParts) {
  const t = useT()
  const drills = useRowDrills()
  const { paged } = list
  const scopedKey = data.processDefinitionKey
  if (paged.items.length === 0) return <NoInstances list={list} data={data} />
  return (
    <ListTable
      ariaLabel={
        title === t("common.runningInstances")
          ? title
          : t("processInstances.tableAriaLabel", { name: title })
      }
      columns={instanceColumns(t, !!scopedKey, actions)}
    >
      {paged.items.map((row) => (
        <InstanceRow
          key={row.id}
          row={row}
          processDefinitionKey={scopedKey}
          engine={engine}
          showProcessColumn={!scopedKey}
          actions={actions}
          onOpen={drills.openInstance}
          onOpenProcess={drills.openProcess}
        />
      ))}
    </ListTable>
  )
}
