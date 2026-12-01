import { Button, FreshnessStamp, Icon, WidgetHeader } from "@miragon/pulse-ui"
import { usePageReads, useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { RefreshCw } from "lucide-react"
import { useConnectorT } from "../connector-messages.ts"
import { readNow } from "../data/connector-reads.ts"
import { CONNECTOR_NAME } from "../page.config.ts"

/**
 * The page's bar: the queue's name (else its key), the key and the connector as facts, the
 * Refresh (it waits while a read of the page runs), and when the numbers on the page were read,
 * by your server's own `readAt`. It shares the key figures' read and says no failure of its own:
 * the sections below say theirs. A plain wrapper, since the bar is the page's one banner.
 */
export function ConnectorHeaderSection({ pageKey }: { readonly pageKey: string }) {
  const t = useConnectorT()
  const { readAt, refresh, reading } = usePageReads()
  const section = useSectionRead(["tickets-now", pageKey], (reader) => readNow(reader, pageKey))
  return (
    <div className="bg-card">
      <WidgetHeader
        title={section.data?.queueName ?? pageKey}
        sub={
          <>
            <span className="font-mono">{pageKey}</span>
            <span className="text-muted-foreground">·</span>
            <span>
              {t("page.connector")} {CONNECTOR_NAME}
            </span>
          </>
        }
        actions={
          <Button
            type="button"
            variant="toolbar"
            size="sm"
            aria-disabled={reading || undefined}
            onClick={reading ? undefined : refresh}
          >
            <Icon icon={RefreshCw} className={reading ? "motion-safe:animate-spin" : undefined} />
            {t("page.refresh")}
          </Button>
        }
        freshness={readAt && <FreshnessStamp at={readAt} />}
      />
    </div>
  )
}
