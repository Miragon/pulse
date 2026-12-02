import { SectionStateGroup } from "@miragon/pulse-ui"
import { PageGate } from "@miragon/pulse-widget-shell/widgets"
import { ConnectorHeaderSection } from "./connector-sections/header.tsx"
import { ConnectorKpiSection } from "./connector-sections/kpis.tsx"
import { ConnectorPerDaySection } from "./connector-sections/per-day.tsx"
import { CONNECTOR_NAME, PAGE_KEY } from "./page.config.ts"

/**
 * The page of a server of your own, the `connector` variant (VARIANT of src/page.config.ts): its
 * bar, then the sections behind the page's gate, each reading on its own through widget-shell's
 * `useSectionRead`, so one failing section never blanks the page; sections that fail alike say it
 * once (`SectionStateGroup`), and a refusal of the viewer's connector as a whole is the gate's one
 * state (`PageGate`), the page's own connector's alone, so a connector beside it fails only the
 * sections behind its own gate. One call a load: the example support desk's tickets now and per
 * day, which the key figures and the chart each check with a schema of their own.
 * `mountClaudeArtifact` mounts it (src/page.tsx).
 */
export function ConnectorApp({ pageKey = PAGE_KEY }: { readonly pageKey?: string }) {
  return (
    <div className="bg-background text-foreground text-dense font-sans">
      <ConnectorHeaderSection pageKey={pageKey} />
      <main className="gap-section p-gutter flex flex-col">
        <PageGate connector={CONNECTOR_NAME}>
          <SectionStateGroup>
            <ConnectorKpiSection pageKey={pageKey} />
            <ConnectorPerDaySection pageKey={pageKey} />
          </SectionStateGroup>
        </PageGate>
      </main>
    </div>
  )
}
