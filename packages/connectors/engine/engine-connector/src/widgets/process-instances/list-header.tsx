import {
  type Count,
  FreshnessStamp,
  formatCount,
  StateLabel,
  WidgetHeader,
} from "@miragon/pulse-ui"
import { HandOffButton } from "@miragon/pulse-widget-shell/widgets"
import type { ListTenant } from "../../view-models.js"
import { useHandOff, useHandOffsShown, type HandOff } from "../lib/hand-off.js"
import { useT } from "../../messages/use-t.js"
import {
  instancesFilterFacts,
  instancesFilterTexts,
  matchingFacts,
  type InstancesListFilters,
} from "./hand-offs.js"

/** Process name, business-key filter, search and conditions are quoted. */
export function triageInstancesHandOff({
  scopedKey,
  processName,
  total,
  engine,
  filters,
}: {
  scopedKey: string | null
  processName: string | null
  total: Count
  engine: string | undefined
  filters: InstancesListFilters
}): HandOff {
  const facts = { ...matchingFacts(total), ...instancesFilterFacts(filters) }
  const operatorText = instancesFilterTexts(filters)
  return scopedKey
    ? {
        intent: "askAi.instances.triageProcess",
        ids: { engine, processDefinitionKey: scopedKey },
        facts,
        untrusted: [{ label: "processName", text: processName }, ...operatorText],
      }
    : {
        intent: "askAi.instances.triageEngine",
        ids: { engine },
        facts,
        untrusted: operatorText,
      }
}

/** A tenant in words: by its id, the runs in none as such. */
export const tenantWords = (t: ReturnType<typeof useT>, tenant: string | null) =>
  tenant === null ? t("processInstances.noTenant") : t("processInstances.tenant", { tenant })

/** The tenant a key's list reads, where its answer names one. */
function TenantFact({ tenant }: { tenant: ListTenant }) {
  const t = useT()
  return (
    <>
      <span className="text-muted-foreground">·</span>
      <span>{tenantWords(t, tenant)}</span>
    </>
  )
}

export function InstancesHeader({
  title,
  processName,
  scopedKey,
  tenant,
  total,
  engine,
  filters,
  fetchedAt,
}: {
  title: string
  processName: string | null
  scopedKey: string | null
  /**
   * The tenant the list reads, where its answer names one: the one a process opened it in, or the
   * one a cluster's list of a key in several tenants read.
   */
  tenant?: ListTenant | undefined
  /** What the list matches: a lower bound where a Camunda 8 cluster stopped counting, unread null. */
  total: Count
  engine: string
  filters: InstancesListFilters
  /** When the page on screen was read: the bar's "As of". */
  fetchedAt: string
}) {
  const t = useT()
  const { ask } = useHandOff()
  // Its one action is a hand-off: where the host hides it, the bar has no action group.
  const handOffs = useHandOffsShown()
  return (
    <WidgetHeader
      title={title}
      sub={
        <>
          {/* A count in the header is a state label, never a tinted pill (invariant 6): the
              running state's icon carries the tone, the number stays in the foreground. */}
          <StateLabel state="running">
            {t("processInstances.runningCount", { count: formatCount(total) })}
          </StateLabel>
          {scopedKey && (
            <>
              <span className="text-muted-foreground">·</span>
              <span className="font-mono">{scopedKey}</span>
              {tenant !== undefined && <TenantFact tenant={tenant} />}
              {/* A process's list spans every version of its key: the header names that scope. */}
              <span className="text-muted-foreground">·</span>
              <span>{t("processInstances.allVersions")}</span>
            </>
          )}
        </>
      }
      actions={
        handOffs && (
          <HandOffButton
            action="assess"
            variant="toolbar"
            prompt={ask(triageInstancesHandOff({ scopedKey, processName, total, engine, filters }))}
          />
        )
      }
      freshness={<FreshnessStamp at={fetchedAt} />}
    />
  )
}
