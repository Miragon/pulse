import {
  CauseLists,
  type CauseCountData,
  type CauseGroupData,
  type CauseListData,
  type CauseListsData,
  type CauseProcessData,
  type ScreenTarget,
} from "@miragon/pulse-screens"
import { DataTableRow, GroupedDataTable, NamedId, TableEmptyState, Td } from "@miragon/pulse-ui"
import { editorSlots, pageSlots, type ScreenAsked } from "../slots.test-support.js"
import type { ScreenCopy, ScreenOpenHow } from "../slots.js"
import type { InboxGroupedTableProps, InboxSlots } from "./inbox-slots.js"

/** The clock the fixtures' times are raised before. */
export const NOW = "2026-12-08T10:42:05.000Z"

/** An instant `seconds` before `NOW`. */
export const ago = (seconds: number) => new Date(Date.parse(NOW) - seconds * 1000).toISOString()

/** A process head of one engine's list: none of its incidents in the last hour, no more causes. */
export function head(
  bpmnProcessId: string,
  over: Partial<CauseProcessData> = {},
): CauseProcessData {
  return { bpmnProcessId, incidents: 1, read: 1, lastHour: 0, moreCauses: 0, ...over }
}

/** A cause of one engine's list: a failed job at `elementId`, its newest raised a minute ago. */
export function cause(
  bpmnProcessId: string,
  elementId: string,
  over: Partial<CauseGroupData> = {},
): CauseGroupData {
  const type = over.type ?? "failedJob"
  const signature = over.signature ?? `${elementId} failed`
  return {
    bpmnProcessId,
    elementId,
    type,
    signature,
    key: JSON.stringify([elementId, type, signature]),
    message: `${elementId} failed`,
    count: 1,
    lastHour: 0,
    newest: {
      incidentId: `${elementId}-incident`,
      instanceId: `${elementId}-instance`,
      definitionId: `${bpmnProcessId}:3`,
      version: 3,
      createdAt: ago(60),
    },
    ...over,
  }
}

/** One engine's first page: its heads and causes, its read complete unless `read` says otherwise. */
export function list(
  engine: string,
  processes: readonly CauseProcessData[],
  groups: readonly CauseGroupData[],
  over: Partial<CauseListData> = {},
): CauseListData {
  const sum = (count: (process: CauseProcessData) => number) =>
    processes.reduce((total, process) => total + count(process), 0)
  const bound = (key: "incidentsAtLeast" | "lastHourAtLeast") =>
    processes.some((process) => process[key] === true) ? { [key]: true as const } : {}
  return {
    engine,
    asOf: NOW,
    filter: {},
    read: {
      limit: 2000,
      incidents: sum((process) => process.read),
      complete: true,
      olderBefore: null,
    },
    totals: {
      processes: processes.length,
      incidents: sum((process) => process.incidents),
      lastHour: sum((process) => process.lastHour),
      ...bound("incidentsAtLeast"),
      ...bound("lastHourAtLeast"),
    },
    processes,
    groups,
    types: [...new Set(groups.map((group) => group.type))],
    ...over,
  }
}

/** A read that stopped at its limit: older incidents start before an hour ago. */
export const STOPPED = { limit: 2000, incidents: 2000, complete: false, olderBefore: ago(3600) }

/** A cluster that lists no process to Pulse: its counts unknown. */
export const UNKNOWN_CLUSTER: CauseListData = {
  ...list("c8-dark", [], []),
  totals: null,
  processes: null,
  groups: null,
  types: null,
  unread: ["noProcessListed"],
}

/**
 * prod-1, a Camunda 7 engine whose read stopped: Order (a part of it read, two causes, one in the
 * last hour), Label in tenant north (read whole, 12 causes beyond the one shown) and audit (no
 * name, none of it read), its incidents outside any process not read.
 */
export const PROD_1 = list(
  "prod-1",
  [
    head("order", { name: "Order", incidents: 1212, read: 728, lastHour: 24 }),
    head("label", { name: "Label", tenantId: "north", incidents: 96, read: 96, moreCauses: 12 }),
    head("audit", { incidents: 40, read: 0 }),
  ],
  [
    cause("order", "charge", {
      count: 640,
      countAtLeast: true,
      lastHour: 24,
      lastHourAtLeast: true,
    }),
    cause("order", "reserve", { count: 88, countAtLeast: true }),
    cause("label", "render", { tenantId: "north", count: 96 }),
  ],
  { read: STOPPED, unread: ["outsideAnyProcess"] },
)

/** prod-2, read whole: the same cause of Order as prod-1's. */
export const PROD_2 = list(
  "prod-2",
  [head("order", { name: "Order", incidents: 12, read: 12, lastHour: 3 })],
  [
    cause("order", "charge", {
      count: 12,
      lastHour: 3,
      newest: { ...cause("o", "c").newest, createdAt: ago(5) },
    }),
  ],
)

/** c8-prod, a cluster that stopped counting Payment and stopped its read. */
export const C8_PROD = list(
  "c8-prod",
  [
    head("payment", {
      name: "Payment",
      incidents: 10_000,
      incidentsAtLeast: true,
      read: 912,
      lastHour: 37,
    }),
  ],
  [
    cause("payment", "card", {
      type: "JOB_NO_RETRIES",
      count: 912,
      countAtLeast: true,
      lastHour: 37,
    }),
  ],
  { read: { limit: 1000, incidents: 1000, complete: false, olderBefore: ago(600) } },
)

/** Each engine's count at a cause's element of its type, by the engine's name. */
export const atElementOf = (counts: Readonly<Record<string, CauseCountData | null>>) =>
  new Map(Object.entries(counts))

/** The engines merged, those in `unread` failed. */
export const merged = (
  lists: readonly CauseListData[],
  unread: readonly string[] = [],
): CauseListsData => CauseLists.merged(lists, unread)

/** What the blocks asked of a surface: causes, processes and targets opened, rows copied. */
export interface InboxAsked extends ScreenAsked {
  readonly causes: { readonly key: string; readonly how: ScreenOpenHow }[]
  readonly processes: { readonly id: string; readonly how: ScreenOpenHow }[]
}

/** A grouped table as an editor's or a page's without widget-shell builds it: pulse-ui's. */
function kitGroupedTable(copied: ScreenCopy[]) {
  return function KitGroupedTable<Row>(props: InboxGroupedTableProps<Row>) {
    const { label, columns, groups, rowKey, onOpen, linkOf, rowLabel, copyOf } = props
    return (
      <GroupedDataTable
        label={label}
        copyHint={props.copyHint}
        columns={columns.map((column) => ({ key: column.key, label: column.label }))}
        groups={groups.map((group) => ({
          key: group.key,
          head: group.head,
          foot: group.foot,
          rows: group.rows.map((row) => (
            <DataTableRow
              key={rowKey(row)}
              label={rowLabel(row)}
              {...(linkOf === undefined ? {} : { href: linkOf(row) })}
              onActivate={(how) => {
                onOpen(row, how)
              }}
              onCopy={() => copied.push(copyOf(row))}
            >
              {columns.map((column) => (
                <Td key={column.key} data-hide-below={column.hideBelow}>
                  {column.cell(row)}
                </Td>
              ))}
            </DataTableRow>
          )),
        }))}
        empty={
          <TableEmptyState
            action={
              props.emptyAction && (
                <button type="button" onClick={props.emptyAction.onClick}>
                  {props.emptyAction.label}
                </button>
              )
            }
          >
            {props.empty}
          </TableEmptyState>
        }
      />
    )
  }
}

/**
 * The slots of a surface: the grouped table pulse-ui's, an editor's table without addresses, or
 * with `page` a page's table and the links of a page with addresses (each row linked as a page's
 * `GroupedListTable` links its `ListRow`s).
 */
export function inboxSlots(page = false): {
  readonly slots: InboxSlots
  readonly asked: InboxAsked
} {
  const surface = page ? pageSlots() : editorSlots()
  const asked: InboxAsked = { ...surface.asked, causes: [], processes: [] }
  const links = {
    causeLinkOf: (group: CauseGroupData) => `/causes/${group.elementId}`,
    processLinkOf: (process: CauseProcessData) => `/processes/${process.bpmnProcessId}`,
    linkOf: (target: ScreenTarget) =>
      target.kind === "instance"
        ? `/instances/${target.instanceId}/${String(target.incidentId)}`
        : "/",
  }
  return {
    asked,
    slots: {
      GroupedTable: kitGroupedTable(asked.copied),
      Table: surface.slots.Table,
      Id: ({ id, name }) => <NamedId name={name} id={id} layout="inline" />,
      onCause: (group, how) => asked.causes.push({ key: group.key, how }),
      onProcess: (process, how) => asked.processes.push({ id: process.bpmnProcessId, how }),
      onOpen: (target, how) => asked.opened.push({ target, how }),
      ...(page ? links : {}),
    },
  }
}

/** What an element shows: its text without the words only a screen reader hears. */
export function seen(element: Element): string {
  const copy = element.cloneNode(true) as Element
  copy.querySelectorAll(".sr-only").forEach((hidden) => {
    hidden.remove()
  })
  return copy.textContent ?? ""
}

/** The body's rows as they show: a head's or a foot's text, a row's cells. */
export function bodyRows(container: HTMLElement): string[] {
  return [...container.querySelectorAll<HTMLTableRowElement>("tbody > tr")].map((row) =>
    row.dataset.slot === undefined
      ? [...row.cells].map(seen).join(" | ")
      : `${row.dataset.slot.replace(/^data-table-(?:group-)?/, "")}: ${seen(row)}`,
  )
}
