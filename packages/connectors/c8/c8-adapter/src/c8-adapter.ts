import {
  C8Commands,
  C8Runtime,
  type C8RuntimeOptions,
  type CamundaTransport,
  IncidentTypes,
} from "@miragon/pulse-c8-core"
import type { ProcessRuntime } from "@miragon/pulse-engine-core"
import type {
  BpmnDialect,
  EngineAdapter,
  EngineCli,
  EngineCommands,
  EngineConnection,
  EngineWebUi,
} from "@miragon/pulse-runtime-view/ports"
import { C8BpmnDialect } from "./c8-bpmn-dialect.js"
import { CamundaTransports } from "./camunda-transports.js"
import { OperationReferences } from "./commands/operation-references.js"
import { ErrorTranslation } from "./errors/error-translation.js"
import { OperateWebUi } from "./web-ui/operate-web-ui.js"

export class C8Adapter implements EngineAdapter {
  readonly bpmn: BpmnDialect = new C8BpmnDialect()
  private readonly transports: CamundaTransports
  private readonly options: C8RuntimeOptions = {
    wordsOf: (error) => ErrorTranslation.wordsOf(error),
  }

  constructor(
    send: typeof fetch = fetch,
    now: () => number = () => Date.now(),
    private readonly references = new OperationReferences(),
  ) {
    this.transports = new CamundaTransports(send, now)
  }

  runtime(connection: EngineConnection): ProcessRuntime {
    return C8Runtime.over(this.transports.of(connection), this.options)
  }

  commands(connection: EngineConnection): EngineCommands | undefined {
    if (connection.readOnly !== false) {
      return undefined
    }
    return this.commandsOver(this.transports.writing(connection), () => this.references.mint())
  }

  webUi(webUiUrl: string): EngineWebUi | undefined {
    return OperateWebUi.at(webUiUrl)
  }

  cli(): EngineCli | undefined {
    return undefined
  }

  private commandsOver(
    transport: CamundaTransport,
    operationReference: () => number,
  ): EngineCommands {
    const commands = C8Commands.over(transport, { ...this.options, operationReference })
    return {
      retryIncident: (incidentId) => commands.retryIncident(incidentId),
      retriesIncidentType: (incidentType) => IncidentTypes.retried(incidentType),
      setVariable: (instanceId, change) => commands.setVariable(instanceId, change),
      cancelInstance: (instanceId, reason) => commands.cancelInstance(instanceId, reason),
      withOperationReference: (reference) => this.commandsOver(transport, () => reference),
    }
  }
}
