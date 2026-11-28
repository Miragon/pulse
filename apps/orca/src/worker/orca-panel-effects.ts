import type {
  BpmnProcessId,
  DefinitionId,
  IncidentDetails,
  InstanceId,
  TenantId,
} from "@miragon/pulse-engine-core"
import type { EngineWebUi, SourceLocation } from "@miragon/pulse-runtime-view/ports"
import type {
  AskingPanel,
  BulkAnswer,
  BulkOutcomeReport,
  BulkRequest,
  InstanceChoice,
  MigrationTarget,
  OpenOptions,
  PanelEffects,
  WebUiTarget,
  WriteRequest,
} from "@miragon/pulse-runtime-view/core"
import type { Environment, Problem } from "@miragon/pulse-runtime-view/protocol"
import {
  type Connection,
  type WriteAudit,
  NotificationText,
} from "@miragon/pulse-runtime-view/host-kit"
import type { EffectsHost } from "./effects-host.js"

export class OrcaPanelEffects implements PanelEffects {
  constructor(
    private readonly connection: Connection,
    private readonly key: string,
    private readonly host: EffectsHost,
    private readonly audit: WriteAudit,
  ) {}

  openInstance(instanceId: InstanceId): void {
    this.host.navigation.open(this.engine, { view: "instance", instanceId }, this.key)
  }

  openDefinition(bpmnProcessId: BpmnProcessId, definitionId: DefinitionId): void {
    this.host.navigation.open(
      this.engine,
      { view: "definition", bpmnProcessId, definitionId },
      this.key,
    )
  }

  openLatestDefinition(
    bpmnProcessId: BpmnProcessId,
    _options: OpenOptions,
    tenantId?: TenantId | null,
  ): void {
    const spec = tenantId
      ? { view: "definition" as const, bpmnProcessId, tenantId }
      : { view: "definition" as const, bpmnProcessId }
    this.host.navigation.open(this.engine, spec, this.key)
  }

  openMigration(target: MigrationTarget): void {
    this.host.navigation.openMigration(this.engine, target, this.key)
  }

  async pickInstance(
    title: string,
    choices: readonly InstanceChoice[],
  ): Promise<InstanceId | undefined> {
    const key = await this.host.services.pick(title, choices)
    return choices.find((choice) => choice.instanceId === key)?.instanceId
  }

  openWebUi(target: WebUiTarget): void {
    const webUi = this.connection.webUi
    if (webUi !== undefined) {
      this.host.navigation.frameAction(this.key, {
        kind: "openExternal",
        url: OrcaPanelEffects.webUiUrl(webUi, target),
      })
    }
  }

  goBack(): void {
    this.host.navigation.goBack(this.key)
  }

  showIncidentDetails(title: string, details: IncidentDetails): void {
    this.host.services.showIncident(this.engine, title, details)
  }

  copyToClipboard(text: string, label: string): void {
    this.host.navigation.frameAction(this.key, { kind: "copy", text, label })
  }

  editConnection(): void {
    this.host.services.editConnection(this.connection)
  }

  setCredentials(): void {
    this.host.services.askForLogin(this.connection)
  }

  reportProblem(problem: Problem): void {
    this.host.services.notice({
      tone: "danger",
      text: NotificationText.printable(`${problem.title} ${problem.detail}`),
    })
  }

  confirmWrite(request: WriteRequest, panel: AskingPanel): Promise<boolean> {
    return this.host.services.confirmation.confirm(this.connection, request, panel)
  }

  confirmBulk(request: BulkRequest, panel: AskingPanel): Promise<BulkAnswer | undefined> {
    return this.host.services.confirmation.confirmBulk(this.connection, request, panel)
  }

  reportBulkOutcome(report: BulkOutcomeReport): void {
    this.audit.recordOutcome(
      { target: this.connection.target, environment: this.connection.badge.environment },
      report,
    )
  }

  reportWritten(message: string): void {
    this.host.services.noteWrite()
    this.host.services.notice({ tone: "success", text: NotificationText.printable(message) })
  }

  openModel(location: SourceLocation): void {
    this.host.services.openLocation(location)
  }

  openSource(location: SourceLocation): void {
    this.host.services.openLocation(location)
  }

  turnOnLiveUpdates(environment: Environment): void {
    this.host.services.turnOnLiveUpdates(environment)
  }

  private get engine(): string {
    return this.connection.target.name
  }

  private static webUiUrl(webUi: EngineWebUi, target: WebUiTarget): string {
    switch (target.kind) {
      case "engine":
        return webUi.overviewUrl()
      case "instance":
        return webUi.instanceUrl(target.instance)
      case "definition":
        return webUi.definitionUrl(target.definition)
    }
  }
}
