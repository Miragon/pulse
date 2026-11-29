import type { InstanceId } from "@miragon/pulse-engine-core"
import type { BackLink } from "@miragon/pulse-runtime-view/protocol"
import {
  DefinitionPanel,
  EnginePanel,
  InstancePanel,
  Labels,
  MigrationPanel,
  MigrationPlanPanel,
  type DefinitionTarget,
  type LocalModel,
  type BoundPanel,
  type MigrationTarget,
  type Rebinding,
} from "@miragon/pulse-runtime-view/core"
import * as vscode from "vscode"
import { type Connection, PanelOrigins, PanelTitle } from "@miragon/pulse-runtime-view/host-kit"
import { EngineBulkRuns } from "../connections/engine-bulk-runs.js"
import type { LiveWiring } from "../live/live-wiring.js"
import { PlanFiles } from "../plans/plan-files.js"
import { ActivePanelFocus, type PanelFocus } from "./active-panel-focus.js"
import { OpenPanel, type SessionFactory } from "./open-panel.js"
import { VsCodePanelEffects, type PanelHost, type PanelNavigator } from "./vscode-panel-effects.js"
import { WebviewPages } from "./webview-pages.js"

const VIEW_TYPE = "pulse.panel"

interface Placement {
  readonly key: string
  readonly connection: Connection
  readonly title: string
  readonly column: vscode.ViewColumn
  readonly focus?: PanelFocus
  readonly origin?: string | undefined
}

type OpenPanels<Session extends BoundPanel & Rebinding<Session>> = Map<string, OpenPanel<Session>>

export class PanelManager implements vscode.Disposable {
  private readonly panels: OpenPanels<BoundPanel> = new Map()
  private readonly models: OpenPanels<DefinitionPanel> = new Map()
  private readonly migrations: OpenPanels<MigrationPanel> = new Map()
  private readonly plans: OpenPanels<MigrationPlanPanel> = new Map()
  private planCount = 0
  private readonly origins = new PanelOrigins((key) => this.openPanel(key) !== undefined)
  private readonly focus = new ActivePanelFocus()
  private readonly bulkRuns = new EngineBulkRuns()
  private readonly pages: WebviewPages
  readonly onDidActivate = this.focus.onDidActivate
  private readonly subscription: vscode.Disposable

  constructor(
    extensionUri: vscode.Uri,
    private readonly host: PanelHost,
    private readonly live: LiveWiring,
  ) {
    this.pages = new WebviewPages(extensionUri)
    this.subscription = host.registry.onDidChange(() => {
      this.rebindAll()
    })
  }

  openDefinition(
    connection: Connection,
    target: DefinitionTarget,
    column = vscode.ViewColumn.Active,
    origin?: string,
  ): void {
    const filter = target.filter
    const version = target.definitionId ?? `latest${target.tenantId ? `@${target.tenantId}` : ""}`
    const variant = `${version}|${filter?.elementId ?? ""}|${filter?.scope ?? ""}|${filter?.businessKey ?? ""}`
    const key = `${connection.target.name}|definition|${target.bpmnProcessId}|${variant}`
    const focus = { engineName: connection.target.name, bpmnProcessId: target.bpmnProcessId }
    this.open(
      this.panels,
      { key, connection, title: target.bpmnProcessId, column, focus, origin },
      (context) => new DefinitionPanel(context, target),
    )
  }

  openEngine(connection: Connection, column = vscode.ViewColumn.Active): void {
    const name = connection.target.name
    this.open(
      this.panels,
      {
        key: `${name}|engine`,
        connection,
        title: PanelTitle.ofEngine(name),
        column,
        focus: { engineName: name },
      },
      (context) => new EnginePanel(context),
    )
  }

  openModel(
    connection: Connection,
    target: DefinitionTarget & { readonly localModel: LocalModel },
    modelUri: vscode.Uri,
  ): void {
    const key = `${connection.target.name}|model|${modelUri.toString()}`
    const existing = this.models.get(key)
    if (existing !== undefined) {
      existing.panel.reveal()
      void existing.session.compareWith(target.localModel)
      return
    }
    const placement = {
      key,
      connection,
      title: target.bpmnProcessId,
      column: vscode.ViewColumn.Active,
      focus: { engineName: connection.target.name, bpmnProcessId: target.bpmnProcessId },
    }
    this.open(this.models, placement, (context) => new DefinitionPanel(context, target))
  }

  openInstance(
    connection: Connection,
    instanceId: InstanceId,
    column = vscode.ViewColumn.Active,
    origin?: string,
  ): void {
    const key = `${connection.target.name}|instance|${instanceId}`
    this.open(
      this.panels,
      { key, connection, title: Labels.shortId(instanceId), column, origin },
      (context) => new InstancePanel(context, instanceId),
    )
  }

  openMigration(connection: Connection, target: MigrationTarget, origin?: string): void {
    const key = `${connection.target.name}|migration|${target.bpmnProcessId}`
    const existing = this.migrations.get(key)
    if (existing !== undefined) {
      existing.panel.reveal()
      void existing.session.retarget(target)
      return
    }
    const placement = {
      key,
      connection,
      title: `Migrate ${target.bpmnProcessId}`,
      column: vscode.ViewColumn.Active,
      focus: { engineName: connection.target.name, bpmnProcessId: target.bpmnProcessId },
      origin,
    }
    this.open(this.migrations, placement, (context) => new MigrationPanel(context, target))
  }

  adoptMigrationPlan(
    connection: Connection,
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
  ): OpenPanel<MigrationPlanPanel> | undefined {
    this.planCount += 1
    const title = PlanFiles.nameOf(document.uri)
    this.pages.prepare(panel, title)
    const placement = {
      key: `${PlanFiles.keyOf(document.uri)}${String(this.planCount)}`,
      connection,
      title,
      column: vscode.ViewColumn.Active,
      focus: { engineName: connection.target.name },
    }
    return this.open(
      this.plans,
      placement,
      (context) => MigrationPlanPanel.over(context, PlanFiles.sourceOf(document)),
      panel,
    )
  }

  rebindMigrationPlans(file: vscode.Uri, connection: Connection): boolean {
    const shown = [...this.plans].filter(([key]) => key.startsWith(PlanFiles.keyOf(file)))
    for (const [, open] of shown) {
      open.rebind(connection)
    }
    return shown.length > 0
  }

  createWebview(title: string, column: vscode.ViewColumn): vscode.WebviewPanel {
    const panel = vscode.window.createWebviewPanel(VIEW_TYPE, title, column, this.pages.options())
    panel.webview.html = this.pages.html(panel, title)
    return panel
  }

  nudgeLocal(): void {
    for (const open of this.all()) {
      open.nudgeLocal()
    }
  }

  dispose(): void {
    this.subscription.dispose()
    this.focus.dispose()
    for (const open of this.all()) {
      open.panel.dispose()
    }
  }

  private navigatorFor(key: string): PanelNavigator {
    return {
      openInstance: (connection, instanceId, column) => {
        this.openInstance(connection, instanceId, column, key)
      },
      openDefinition: (connection, target, column) => {
        this.openDefinition(connection, target, column, key)
      },
      openMigration: (connection, target) => {
        this.openMigration(connection, target, key)
      },
      goBack: () => {
        this.goBack(key)
      },
    }
  }

  private goBack(key: string): void {
    const origin = this.openPanel(this.origins.of(key))
    if (origin === undefined) {
      void vscode.commands.executeCommand("workbench.action.navigateBack")
      return
    }
    origin.panel.reveal()
  }

  private backOf(key: string): BackLink | undefined {
    const origin = this.openPanel(this.origins.of(key))
    return origin === undefined ? undefined : { label: origin.panel.title }
  }

  private openPanel(key: string | undefined): OpenPanel<BoundPanel> | undefined {
    return key === undefined
      ? undefined
      : (this.panels.get(key) ??
          this.models.get(key) ??
          this.migrations.get(key) ??
          this.plans.get(key))
  }

  private all(): OpenPanel<BoundPanel>[] {
    return [
      ...this.panels.values(),
      ...this.models.values(),
      ...this.migrations.values(),
      ...this.plans.values(),
    ]
  }

  private rebindAll(): void {
    for (const open of this.all()) {
      const connection = this.host.registry.byName(open.engineName)
      if (connection === undefined) {
        open.lose()
      } else {
        open.rebind(connection)
      }
    }
  }

  private open<Session extends BoundPanel & Rebinding<Session>>(
    panels: OpenPanels<Session>,
    placement: Placement,
    createSession: SessionFactory<Session>,
    given?: vscode.WebviewPanel,
  ): OpenPanel<Session> | undefined {
    this.origins.remember(placement.key, placement.origin)
    const existing = panels.get(placement.key)
    if (existing !== undefined) {
      existing.panel.reveal(placement.column)
      return undefined
    }
    const panel = given ?? this.createWebview(placement.title, placement.column)
    const navigator = this.navigatorFor(placement.key)
    const open = new OpenPanel(panel, placement.connection, createSession, {
      effectsFor: (connection) => new VsCodePanelEffects(connection, navigator, this.host),
      backOf: () => this.backOf(placement.key),
      sources: this.host.sources,
      live: this.live,
      bulkRunsFor: (connection) => this.bulkRuns.of(connection.target),
    })
    const activation = this.focus.track(panel, placement.focus)
    panel.onDidDispose(() => {
      panels.delete(placement.key)
      this.origins.forget(placement.key)
      activation.dispose()
      open.dispose()
    })
    panels.set(placement.key, open)
    return open
  }
}
