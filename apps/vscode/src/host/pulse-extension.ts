import * as vscode from "vscode"
import { AddEngineCommand } from "./commands/add-engine-command.js"
import type { Command } from "./commands/command.js"
import { CommandRegistrar } from "./commands/command-registrar.js"
import { ConnectionEditor } from "./commands/connection-editor.js"
import { ConnectionPicker } from "./commands/connection-picker.js"
import { EditMigrationPlanCommand } from "./commands/edit-migration-plan-command.js"
import { GoToInstanceCommand } from "./commands/go-to-instance-command.js"
import { OpenDefinitionCommand } from "./commands/open-definition-command.js"
import { OpenEngineOverviewCommand } from "./commands/open-engine-overview-command.js"
import { OpenInstanceCommand } from "./commands/open-instance-command.js"
import { OpenTargetsFileCommand } from "./commands/open-targets-file-command.js"
import { RefreshCommand } from "./commands/refresh-command.js"
import { SetCredentialsCommand } from "./commands/set-credentials-command.js"
import { SignInCommand } from "./commands/sign-in-command.js"
import { SignOutCommand } from "./commands/sign-out-command.js"
import { ShowRuntimeDataCommand } from "./commands/show-runtime-data-command.js"
import { SwitchEngineCommand } from "./commands/switch-engine-command.js"
import { VsCodePrompts } from "./commands/vscode-prompts.js"
import { BoardPanels } from "./boards/board-panels.js"
import { BoardWatcher } from "./boards/board-watcher.js"
import { BoardsTree } from "./boards/boards-tree.js"
import { NewBoardCommand } from "./commands/new-board-command.js"
import { OpenBoardCommand } from "./commands/open-board-command.js"
import { CompositionRoot } from "./composition-root.js"
import {
  ConnectionBuilder,
  CredentialStore,
  EngineSignIn,
  LiveContexts,
  SignInEntries,
  SignIns,
  WriteAudit,
  WriteConfirmations,
} from "@miragon/pulse-runtime-view/host-kit"
import { ConnectionRegistry } from "./connections/connection-registry.js"
import { PulseSettings } from "./connections/pulse-settings.js"
import { ConnectionWatcher } from "./connections/connection-watcher.js"
import { TargetDiscovery } from "./connections/target-discovery.js"
import { VSCODE_WRITES_WORDING } from "./connections/writes-wording.js"
import { EngineStatusBar } from "./engine-status-bar.js"
import { EnginesTree } from "./explorer/engines-tree.js"
import { EnginesTreeLive } from "./explorer/engines-tree-live.js"
import { IncidentDecorations } from "./explorer/incident-decorations.js"
import { LiveTriggers } from "./live/live-triggers.js"
import type { LiveWiring } from "./live/live-wiring.js"
import { WindowAttention } from "./live/window-attention.js"
import { INCIDENT_SCHEME, IncidentDocuments } from "./panels/incident-documents.js"
import { PanelManager } from "./panels/panel-manager.js"
import { SourceNavigation } from "./panels/source-navigation.js"
import { StackFrameLinks } from "./panels/stack-frame-links.js"
import { WriteDialog } from "./panels/write-dialog.js"
import { MigrationPlanEditors } from "./plans/migration-plan-editors.js"
import { PlanEngines } from "./plans/plan-engines.js"
import { VsCodeWorkspaceFiles } from "./workspace/vscode-workspace-files.js"

interface Logins {
  readonly credentials: CredentialStore
  readonly signIn: EngineSignIn
  readonly signIns: SignIns
}

export class PulseExtension {
  constructor(private readonly context: vscode.ExtensionContext) {}

  async activate(): Promise<void> {
    const log = vscode.window.createOutputChannel("Pulse", { log: true })
    const audit = new WriteAudit(log)
    const logins = this.logins()
    const { credentials } = logins
    const root = CompositionRoot.create()
    const registry = this.registry(root, credentials, audit, log)
    const picker = new ConnectionPicker(registry)
    const openTargetsFile = new OpenTargetsFileCommand(registry)
    const setCredentials = new SetCredentialsCommand(registry, credentials, picker, openTargetsFile)
    const documents = new IncidentDocuments()
    const sources = root.localSources(new VsCodeWorkspaceFiles())
    const attention = new WindowAttention()
    const contexts = new LiveContexts((line) => {
      log.info(line)
    })
    const live = { attention, contexts }
    const panels = new PanelManager(
      this.context.extensionUri,
      {
        registry,
        documents,
        editor: new ConnectionEditor(setCredentials, openTargetsFile),
        confirmation: this.confirmations(audit),
        audit,
        navigation: new SourceNavigation(),
        sources,
      },
      live,
    )
    this.context.subscriptions.push(
      log,
      attention,
      registry,
      panels,
      ...this.views(registry, documents, panels, live),
      ...this.boards(registry, panels),
      vscode.languages.registerDocumentLinkProvider(
        { scheme: INCIDENT_SCHEME },
        new StackFrameLinks(sources.code),
      ),
      new ConnectionWatcher(registry),
      CommandRegistrar.register([
        new RefreshCommand(registry),
        new SwitchEngineCommand(registry, picker),
        setCredentials,
        new SignInCommand(registry, logins.signIn, picker),
        new SignOutCommand(registry, logins.signIns, picker),
        openTargetsFile,
        new AddEngineCommand(registry, credentials, openTargetsFile, new VsCodePrompts()),
        new OpenEngineOverviewCommand(registry, picker, panels),
        ...this.navigation(registry, panels),
      ]),
    )
    await registry.reload()
    this.context.subscriptions.push(
      ...this.plans(new PlanEngines(registry, picker, root.engines), panels),
    )
  }

  private logins(): Logins {
    const secrets = this.context.secrets
    const entries = new SignInEntries(secrets)
    const platform = {
      fetch: (...request: Parameters<typeof fetch>) => fetch(...request),
      now: () => Date.now(),
    }
    const signIns = new SignIns(entries, platform)
    const browser = {
      open: async (url: string) => vscode.env.openExternal(vscode.Uri.parse(url)),
    }
    return {
      credentials: new CredentialStore(secrets, signIns),
      signIn: new EngineSignIn(entries, platform, browser),
      signIns,
    }
  }

  private registry(
    root: CompositionRoot,
    credentials: CredentialStore,
    audit: WriteAudit,
    log: vscode.LogOutputChannel,
  ): ConnectionRegistry {
    return new ConnectionRegistry(
      this.context.workspaceState,
      credentials,
      {
        builder: new ConnectionBuilder(root.engines, audit, VSCODE_WRITES_WORDING),
        discovery: new TargetDiscovery(root.engines.localTarget()),
      },
      log,
    )
  }

  private confirmations(audit: WriteAudit): WriteConfirmations {
    return new WriteConfirmations(new WriteDialog(), audit, () => PulseSettings.environments())
  }

  private views(
    registry: ConnectionRegistry,
    documents: IncidentDocuments,
    panels: PanelManager,
    live: LiveWiring,
  ): vscode.ExtensionContext["subscriptions"] {
    const engines = new EnginesTree(registry)
    const enginesLive = new EnginesTreeLive(registry, engines, live)
    return [
      engines,
      enginesLive,
      new LiveTriggers(registry, [panels, enginesLive]),
      panels.onDidActivate((focus) => {
        void engines.reveal(focus).catch(() => undefined)
      }),
      new EngineStatusBar(registry),
      vscode.window.registerFileDecorationProvider(new IncidentDecorations()),
      vscode.workspace.registerTextDocumentContentProvider(INCIDENT_SCHEME, documents),
    ]
  }

  private boards(
    registry: ConnectionRegistry,
    panels: PanelManager,
  ): vscode.ExtensionContext["subscriptions"] {
    const tree = new BoardsTree()
    const boards = new BoardPanels(registry, panels)
    return [
      tree,
      boards,
      new BoardWatcher(tree, boards),
      CommandRegistrar.register([
        new OpenBoardCommand(boards),
        new NewBoardCommand(registry, boards),
      ]),
    ]
  }

  private navigation(registry: ConnectionRegistry, panels: PanelManager): Command[] {
    return [
      new OpenDefinitionCommand(registry, panels),
      new OpenInstanceCommand(registry, panels),
      new GoToInstanceCommand(registry, panels),
      new ShowRuntimeDataCommand(registry, panels),
    ]
  }

  private plans(engines: PlanEngines, panels: PanelManager): vscode.Disposable[] {
    const editors = new MigrationPlanEditors(engines, panels, this.context.workspaceState)
    return [
      vscode.window.registerCustomEditorProvider(MigrationPlanEditors.VIEW_TYPE, editors, {
        supportsMultipleEditorsPerDocument: true,
      }),
      CommandRegistrar.register([new EditMigrationPlanCommand(editors)]),
    ]
  }
}
