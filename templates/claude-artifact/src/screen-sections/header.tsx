import { Button, FreshnessStamp, Icon, VersionChip, WidgetHeader } from "@miragon/pulse-ui"
import { parseBpmnNames } from "@miragon/pulse-ui/bpmn"
import { usePageReads, useSectionRead } from "@miragon/pulse-widget-shell/widgets"
import { RefreshCw } from "lucide-react"
import { readScreen, readScreenDiagram } from "../data/process-screen.ts"
import { useT } from "../messages.ts"

/**
 * The page's bar: the process's name as its diagram gives it (else its key) with the version the
 * screen shows, the key and the engine as facts, the Refresh (it waits while a read of the page
 * runs), and when the numbers on the page were read. It shares the sections' reads and says no
 * failure of its own: the sections below say theirs. A plain wrapper, since the bar is the page's
 * one banner.
 */
export function ScreenHeaderSection({ processKey }: { readonly processKey: string }) {
  const t = useT()
  const { readAt, refresh, reading } = usePageReads()
  const screen = useSectionRead(["screen", processKey], (reader) =>
    readScreen(reader, processKey),
  ).data
  const diagram = useSectionRead(["diagram", processKey], (reader) =>
    readScreenDiagram(reader, processKey),
  ).data
  const name = diagram?.xml ? parseBpmnNames(diagram.xml, processKey).name : null
  return (
    <div className="bg-card">
      <WidgetHeader
        title={name ?? processKey}
        titleSuffix={
          screen?.selected ? <VersionChip version={screen.selected.version} /> : undefined
        }
        sub={
          <>
            <span className="font-mono">{processKey}</span>
            {screen && (
              <>
                <span className="text-muted-foreground">·</span>
                <span>
                  {t("page.engine")} <span className="font-mono">{screen.engine}</span>
                </span>
              </>
            )}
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
