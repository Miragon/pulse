import type { AskingPanel, BulkAnswer, BulkRequest, WriteRequest } from "../../core/index.js"
import type { Environment } from "../../core/protocol/index.js"
import { NotificationText } from "../notification-text.js"
import { type Confirmation, ConfirmationPolicy } from "./confirmation-policy.js"
import type { Connection } from "./connection.js"
import type { EnvironmentSettings } from "./environment-settings.js"
import type { AuditedEngine, ConfirmationAnswer, WriteAudit } from "./write-audit.js"

export const MAX_REASON_LENGTH = 500

const NO_LOGIN: Readonly<Record<string, string>> = {
  moveToken: "No login: the engine records neither who nor why.",
  migrateInstances: "No login: the engine doesn't record who migrated.",
}

export interface AskedEngine {
  readonly name: string
  readonly environment: Environment
  readonly host: string
}

export interface WriteAsk {
  readonly title: string
  readonly facts: readonly string[]
  readonly confirmLabel: string
  readonly engine: AskedEngine
  readonly typeHost?: string
}

export interface BulkAsk extends WriteAsk {
  readonly countPrompt: string
  readonly count: number
  readonly warning: string
  readonly reason?: { readonly prompt: string; readonly required: boolean }
}

export interface WriteReply {
  readonly confirmed: boolean
  readonly typedHost?: string | undefined
}

export interface BulkReply extends WriteReply {
  readonly typedCount?: string | undefined
  readonly reason?: string | undefined
}

export interface ConfirmationDialogs {
  confirm(ask: WriteAsk, panel: AskingPanel): Promise<WriteReply | undefined>
  confirmBulk(ask: BulkAsk, panel: AskingPanel): Promise<BulkReply | undefined>
}

export type ReasonProblem = "required" | "too-long"

type ReasonRule = "none" | "optional" | "required"

type Asked = Pick<Connection, "target" | "badge" | "identity">

export class WriteConfirmations {
  constructor(
    private readonly dialogs: ConfirmationDialogs,
    private readonly audit: WriteAudit,
    private readonly environments: () => EnvironmentSettings,
  ) {}

  async confirm(connection: Asked, request: WriteRequest, panel: AskingPanel): Promise<boolean> {
    const confirmation = this.confirmationOf(connection, request.action)
    const ask = WriteConfirmations.askOf(connection, request, confirmation)
    const confirmed =
      confirmation === "none" ||
      WriteConfirmations.accepts(await this.dialogs.confirm(ask, panel), ask.typeHost)
    return this.recorded(connection, panel, {
      action: request.action,
      confirmation,
      confirmed,
    })
  }

  async confirmBulk(
    connection: Asked,
    request: BulkRequest,
    panel: AskingPanel,
  ): Promise<BulkAnswer | undefined> {
    const confirmation = this.confirmationOf(connection, request.action)
    const rule = WriteConfirmations.reasonRuleOf(request, confirmation)
    const ask: BulkAsk = {
      ...WriteConfirmations.askOf(connection, request, confirmation),
      countPrompt: request.countPrompt,
      count: request.count,
      warning: request.warning,
      ...(rule === "none"
        ? {}
        : { reason: { prompt: request.reasonPrompt, required: rule === "required" } }),
    }
    const reply = await this.dialogs.confirmBulk(ask, panel)
    const answer = WriteConfirmations.bulkAnswerOf(reply, ask, rule)
    const confirmed = this.recorded(connection, panel, {
      action: request.action,
      confirmation: ConfirmationPolicy.bulkConfirmationOf(confirmation),
      confirmed: answer !== undefined,
      fields: WriteConfirmations.bulkFields(request),
    })
    return confirmed ? answer : undefined
  }

  static reasonProblem(typed: string, required: boolean): ReasonProblem | undefined {
    const reason = WriteConfirmations.cleaned(typed)
    if (required && reason === "") {
      return "required"
    }
    return reason.length > MAX_REASON_LENGTH ? "too-long" : undefined
  }

  private recorded(connection: Asked, panel: AskingPanel, answer: ConfirmationAnswer): boolean {
    const dropped = panel.end
    this.audit.recordConfirmation(
      WriteConfirmations.engineOf(connection),
      dropped === undefined ? answer : { ...answer, dropped },
    )
    return answer.confirmed && dropped === undefined
  }

  private confirmationOf(
    connection: Asked,
    action: WriteRequest["action"] | BulkRequest["action"],
  ): Confirmation {
    return ConfirmationPolicy.confirmationFor(connection.target, this.environments(), action)
  }

  private static askOf(
    connection: Asked,
    request: Pick<WriteRequest, "title" | "facts" | "confirmLabel"> & { readonly action: string },
    confirmation: Confirmation,
  ): WriteAsk {
    const host = connection.badge.host
    return {
      title: NotificationText.printable(request.title),
      facts: WriteConfirmations.factsOf(connection, request),
      confirmLabel: request.confirmLabel,
      engine: {
        name: NotificationText.printable(connection.target.name),
        environment: connection.badge.environment,
        host,
      },
      ...(confirmation === "typeHost" ? { typeHost: host } : {}),
    }
  }

  private static factsOf(
    connection: Asked,
    request: Pick<WriteRequest, "facts"> & { readonly action: string },
  ): readonly string[] {
    const who = connection.identity === undefined ? "" : ` · as ${connection.identity}`
    const noLogin = Object.hasOwn(NO_LOGIN, request.action) ? NO_LOGIN[request.action] : undefined
    const unrecorded = noLogin !== undefined && connection.identity === undefined ? [noLogin] : []
    return [
      ...request.facts,
      ...unrecorded,
      `Engine ${connection.target.name} · ${connection.badge.host}${who}`,
    ].map((line) => NotificationText.printable(line))
  }

  private static accepts(reply: WriteReply | undefined, typeHost: string | undefined): boolean {
    return reply?.confirmed === true && (typeHost === undefined || reply.typedHost === typeHost)
  }

  private static reasonRuleOf(request: BulkRequest, confirmation: Confirmation): ReasonRule {
    if (!request.takesReason || confirmation === "none") {
      return "none"
    }
    return confirmation === "typeHost" ? "required" : "optional"
  }

  private static bulkAnswerOf(
    reply: BulkReply | undefined,
    ask: BulkAsk,
    rule: ReasonRule,
  ): BulkAnswer | undefined {
    if (
      !WriteConfirmations.accepts(reply, ask.typeHost) ||
      reply?.typedCount !== String(ask.count)
    ) {
      return undefined
    }
    if (rule === "none") {
      return {}
    }
    const typed = reply.reason ?? ""
    if (WriteConfirmations.reasonProblem(typed, rule === "required") !== undefined) {
      return undefined
    }
    const reason = WriteConfirmations.cleaned(typed)
    return reason === "" ? {} : { reason }
  }

  private static cleaned(typed: string): string {
    return NotificationText.printable(typed).trim()
  }

  private static bulkFields(request: BulkRequest): string {
    const extra = Object.entries(request.auditFields ?? {}).map(([key, value]) => `${key}=${value}`)
    return [
      ...extra,
      `selected=${request.selected}`,
      `skipped=${request.selected - request.count}`,
      `count=${request.count}`,
    ].join(" ")
  }

  private static engineOf(connection: Asked): AuditedEngine {
    return { target: connection.target, environment: connection.badge.environment }
  }
}
