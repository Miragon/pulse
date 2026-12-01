import type { ReactNode } from "react"
import {
  type Count,
  NamedId,
  TableEmptyState,
  Td,
  VersionChip,
  formatCount,
  formatNumber,
} from "@miragon/pulse-ui"
import { ListRow, ListTable, type ListTableColumn } from "@miragon/pulse-widget-shell/widgets"
import { useT, type T } from "../messages/use-t.js"
import { AlarmCount } from "./lib/alarm-count.js"

// One row per deployed process, a key in one tenant: its counts span every version of it.
export interface ProcessDefinitionsTableRow {
  id: string
  key: string
  /** Its tenant, where it has one. */
  tenantId?: string
  /** Where its key is deployed in other tenants too: its lists open in its tenant. */
  sharesKey?: true
  name: string | null
  version: number
  /**
   * Its counts: failed jobs null where the engine has none to read (a Camunda 8 cluster), shown
   * as "—"; its incidents a lower bound (`≥ n`) where the cluster stopped counting.
   */
  counts: { instances: number; failedJobs: number | null; totalIncidents: Count }
}

/** Whether a count holds any: an exact one above 0, or a lower bound above 0. */
const holdsAny = (count: Count) =>
  (typeof count === "object" && count !== null ? count.atLeast : (count ?? 0)) > 0

/** A row's name: its process, in its tenant where it has one, so a key in two tenants is two names. */
export function definitionRowLabel(t: T, row: ProcessDefinitionsTableRow): string {
  const name = row.name ?? row.key
  return row.tenantId === undefined
    ? t("cockpitDefs.rowLabel", { name })
    : t("cockpitDefs.rowLabelInTenant", { name, tenant: row.tenantId })
}

/**
 * The overview's process definitions table: with `onOpen` a row opens its process on a click or
 * Enter and copies its key on Ctrl or Cmd with C (one row convention, as the webview's process
 * list); the actions column, at the row's end, is there when a renderer is. A key in two tenants is
 * two rows: the tenant column, there where a row has a tenant (as the shared screens' process
 * table), names each row's, and so does its label.
 */
export function ProcessDefinitionsTableView({
  rows,
  ariaLabel,
  emptyText,
  onOpen,
  renderActions,
}: {
  rows: ProcessDefinitionsTableRow[]
  ariaLabel: string
  emptyText: string
  onOpen?: (row: ProcessDefinitionsTableRow) => void
  renderActions?: (row: ProcessDefinitionsTableRow) => ReactNode
}) {
  const t = useT()

  if (rows.length === 0) {
    return <TableEmptyState>{emptyText}</TableEmptyState>
  }

  const withTenants = rows.some((row) => row.tenantId !== undefined)
  const columns: ListTableColumn[] = [
    { label: t("cockpitDefs.colProcess") },
    // The tenant tells two rows of one key apart: it stays in view, as the process does.
    ...(withTenants ? [{ label: t("cockpitDefs.colTenant") }] : []),
    // A narrow region drops by importance, never by position: the version first (the counts sum
    // every version, so the chip is not theirs, #322 U2), then the running instances, so the
    // name and the alarms (jobs without retries, incidents) stay in view.
    { label: t("cockpitDefs.colLatestVersion"), hideBelow: "md" },
    { label: t("cockpitDefs.colRunning"), align: "right", hideBelow: "sm" },
    { label: t("cockpitDefs.colFailedJobs"), align: "right" },
    { label: t("cockpitDefs.colIncidents"), align: "right" },
    // Pinned from 40rem up only: in a narrower region a pinned column would cover the process, so
    // the actions scroll with the row, their head's word for a screen reader alone, and the name
    // gives way with its ellipsis.
    ...(renderActions
      ? [{ label: t("cockpitDefs.colActions"), align: "right" as const, sticky: "sm" as const }]
      : []),
  ]

  return (
    <ListTable ariaLabel={ariaLabel} columns={columns}>
      {rows.map((row) => (
        <ListRow
          key={row.id}
          label={definitionRowLabel(t, row)}
          onOpen={onOpen && (() => onOpen(row))}
          copy={row.key}
        >
          <Td>
            {/* Name first, the key quiet beside it (#322 U13). */}
            <NamedId name={row.name} id={row.key} />
          </Td>
          {withTenants && <Td>{row.tenantId ?? ""}</Td>}
          <Td>
            <VersionChip version={row.version} className="ml-0" />
          </Td>
          {/* Every count is a neutral number; jobs without retries and open incidents alarm while
              there are any, by the tone's icon and words, never a coloured number (#322 U14). */}
          <Td align="right">
            <AlarmCount>{formatNumber(row.counts.instances)}</AlarmCount>
          </Td>
          <Td align="right">
            <AlarmCount alarm={holdsAny(row.counts.failedJobs) && "jobsWithoutRetries"}>
              {formatCount(row.counts.failedJobs)}
            </AlarmCount>
          </Td>
          <Td align="right">
            <AlarmCount alarm={holdsAny(row.counts.totalIncidents) && "openIncidents"}>
              {formatCount(row.counts.totalIncidents)}
            </AlarmCount>
          </Td>
          {renderActions && (
            <Td>
              <div className="flex items-center justify-end gap-1">{renderActions(row)}</div>
            </Td>
          )}
        </ListRow>
      ))}
    </ListTable>
  )
}
