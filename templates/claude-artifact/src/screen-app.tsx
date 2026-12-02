import { PanelGrid, SectionStateGroup } from "@miragon/pulse-ui"
import { PageGate } from "@miragon/pulse-widget-shell/widgets"
import { CONNECTOR_NAME, PAGE_KEY } from "./page.config.ts"
import { ScreenDiagramSection } from "./screen-sections/diagram.tsx"
import { ScreenIncidentsSection, ScreenRunningSection } from "./screen-sections/elements.tsx"
import { ScreenHeaderSection } from "./screen-sections/header.tsx"
import { ScreenKpiSection } from "./screen-sections/kpis.tsx"
import { ScreenNotices, ScreenVersionsSection } from "./screen-sections/versions.tsx"

/**
 * The process screen, the `camunda8` variant (VARIANT of src/page.config.ts): its bar, then the
 * sections behind the page's gate, each reading on its own through widget-shell's `useSectionRead`,
 * so one failing section never blanks the page; sections that fail alike say it once
 * (`SectionStateGroup`), and a refusal of the viewer's connector as a whole is the gate's one state
 * (`PageGate`), the page's own connector's alone, so a connector beside it fails only the sections
 * behind its own gate. Two calls a load, each shared by the sections that show it: the web app's
 * process screen as JSON and its version's diagram, so every number is the screen's. The panels
 * stand two side by side where their grid has 600 px. `mountClaudeArtifact` mounts it
 * (src/page.tsx).
 */
export function ScreenApp({ processKey = PAGE_KEY }: { readonly processKey?: string }) {
  return (
    <div className="bg-background text-foreground text-dense font-sans">
      <ScreenHeaderSection processKey={processKey} />
      <main className="gap-section p-gutter flex flex-col">
        <PageGate connector={CONNECTOR_NAME}>
          <SectionStateGroup>
            <ScreenNotices processKey={processKey} />
            <ScreenKpiSection processKey={processKey} />
            <ScreenDiagramSection processKey={processKey} />
            <PanelGrid>
              <ScreenIncidentsSection processKey={processKey} />
              <ScreenRunningSection processKey={processKey} />
            </PanelGrid>
            <ScreenVersionsSection processKey={processKey} />
          </SectionStateGroup>
        </PageGate>
      </main>
    </div>
  )
}
