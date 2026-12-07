import {
  formatClock,
  formatInstant,
  formatNumber,
  NamedId,
  shortId,
  Section,
  TableEmptyState,
  Td,
} from "@miragon/pulse-ui"
import { ListTable } from "@miragon/pulse-widget-shell/widgets"
import { Fragment, type ReactNode } from "react"
import type { InstanceWait } from "../../view-models.js"
import { type T, useT } from "../../messages/use-t.js"
import { CalledInstanceLink } from "../lib/called-instance-link.js"
import { NARROW_SUBJECT_FLOOR } from "../lib/identity.js"

/**
 * What a wait waits for besides its kind, in the words of the web app's waiting table: a user
 * task's assignee, its task by its short key (the whole key in its title) and its priority (only a
 * user task's wait names them), a worker task's type, a message's or a signal's name, another
 * wait's words, the retries left and a due date where the engine names them.
 */
function detailOf(t: T, wait: InstanceWait): (readonly [string, ReactNode])[] {
  const parts: (readonly [string, ReactNode])[] = [
    [
      "assignee",
      wait.kind === "userTask"
        ? wait.assignee === null
          ? t("instanceWaits.unassigned")
          : t("instanceWaits.assignedTo", { assignee: wait.assignee })
        : null,
    ],
    [
      "task",
      wait.taskId && (
        <span title={wait.taskId}>{t("instanceWaits.task", { task: shortId(wait.taskId) })}</span>
      ),
    ],
    [
      "priority",
      wait.priority === undefined
        ? null
        : t("instanceWaits.priority", { priority: formatNumber(wait.priority) }),
    ],
    [
      "detail",
      wait.detail !== null && wait.kind === "workerTask"
        ? t("instanceWaits.taskType", { taskType: wait.detail })
        : wait.detail,
    ],
    [
      "retries",
      wait.retriesLeft === null
        ? null
        : t("instanceWaits.retriesLeft", { count: formatNumber(wait.retriesLeft) }),
    ],
    ["due", wait.dueAt === null ? null : t("instanceWaits.due", { time: formatClock(wait.dueAt) })],
  ]
  return parts.filter(([, part]) => Boolean(part))
}

/** One wait: its element (and the called instance it lies in), its kind, what for, since when. */
function WaitRow({ wait }: { wait: InstanceWait }) {
  const t = useT()
  const detail = detailOf(t, wait)
  const called = wait.calledInstanceId
  return (
    <tr>
      <Td>
        <div className="flex min-w-0 items-center gap-2">
          <NamedId name={wait.elementName} id={wait.elementId} className={NARROW_SUBJECT_FLOOR} />
          {called !== null && (
            <CalledInstanceLink instanceId={called}>
              {t("instanceWaits.inCalledInstance", { id: shortId(called) })}
            </CalledInstanceLink>
          )}
        </div>
      </Td>
      <Td className="text-dense">{t(`instanceWaits.kind.${wait.kind}`)}</Td>
      <Td className="text-muted-foreground text-small">
        {detail.length === 0
          ? "—"
          : detail.map(([key, part], index) => (
              <Fragment key={key}>
                {index > 0 && " · "}
                {part}
              </Fragment>
            ))}
      </Td>
      <Td align="right" className="text-muted-foreground text-small tabular-nums">
        {wait.since === null ? (
          "—"
        ) : (
          <time dateTime={wait.since} title={formatInstant(wait.since)}>
            {formatClock(wait.since)}
          </time>
        )}
      </Td>
    </tr>
  )
}

/**
 * Where a Camunda 8 cluster's instance and the instances it called wait, under the diagram where
 * Camunda 7's activity tree shows its tokens: collapsed as that tree is, the web app's waiting
 * table in the cockpit's own table (`InstanceDetailData.waits`).
 */
export function WaitsSection({ waits }: { waits: readonly InstanceWait[] }) {
  const t = useT()
  return (
    <Section as="h2" title={t("instanceWaits.title")}>
      {waits.length === 0 ? (
        <TableEmptyState>{t("instanceWaits.empty")}</TableEmptyState>
      ) : (
        <ListTable
          ariaLabel={t("instanceWaits.tableLabel")}
          columns={[
            { label: t("instanceWaits.columnElement") },
            { label: t("instanceWaits.columnKind"), fit: true },
            { label: t("instanceWaits.columnDetail") },
            { label: t("instanceWaits.columnSince"), align: "right", fit: true, hideBelow: "sm" },
          ]}
        >
          {waits.map((wait, index) => (
            <WaitRow key={`${wait.elementId}:${String(index)}`} wait={wait} />
          ))}
        </ListTable>
      )}
    </Section>
  )
}
