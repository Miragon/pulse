import type { AskingPanel } from "@miragon/pulse-runtime-view/core"
import * as vscode from "vscode"
import {
  type AskedEngine,
  type BulkAsk,
  type BulkReply,
  type ConfirmationDialogs,
  MAX_REASON_LENGTH,
  type WriteAsk,
  WriteConfirmations,
  type WriteReply,
} from "@miragon/pulse-runtime-view/host-kit"

const ENVIRONMENT_LABELS: Readonly<Record<AskedEngine["environment"], string>> = {
  local: "LOCAL",
  test: "TEST",
  production: "PRODUCTION",
  unclassified: "unclassified",
}

const REASON_PROBLEMS = {
  required: "Give a reason to go ahead",
  "too-long": `At most ${MAX_REASON_LENGTH} characters`,
} as const

type InputBox = (token: vscode.CancellationToken) => Thenable<string | undefined>

export class WriteDialog implements ConfirmationDialogs {
  async confirm(ask: WriteAsk, panel: AskingPanel): Promise<WriteReply | undefined> {
    if (!(await this.confirmedInModal(ask))) {
      return { confirmed: false }
    }
    if (ask.typeHost === undefined) {
      return { confirmed: true }
    }
    const typedHost = await this.whileOpen(panel, this.hostTyped(ask.engine, ask.typeHost))
    return { confirmed: true, typedHost }
  }

  async confirmBulk(ask: BulkAsk, panel: AskingPanel): Promise<BulkReply | undefined> {
    if (!(await this.confirmedInModal(ask))) {
      return undefined
    }
    const typedCount = await this.whileOpen(panel, this.countTyped(ask))
    if (typedCount !== String(ask.count)) {
      return undefined
    }
    const typedHost =
      ask.typeHost === undefined
        ? undefined
        : await this.whileOpen(panel, this.hostTyped(ask.engine, ask.typeHost))
    if (ask.typeHost !== undefined && typedHost !== ask.typeHost) {
      return undefined
    }
    if (ask.reason === undefined) {
      return { confirmed: true, typedCount, typedHost }
    }
    const reason = await this.whileOpen(panel, this.reasonTyped(ask.reason))
    return reason === undefined ? undefined : { confirmed: true, typedCount, typedHost, reason }
  }

  private async whileOpen(panel: AskingPanel, box: InputBox): Promise<string | undefined> {
    if (panel.end !== undefined) {
      return undefined
    }
    const withdrawal = new vscode.CancellationTokenSource()
    const stop = panel.onEnd(() => {
      withdrawal.cancel()
    })
    try {
      return await box(withdrawal.token)
    } finally {
      stop()
      withdrawal.dispose()
    }
  }

  private async confirmedInModal(ask: WriteAsk): Promise<boolean> {
    const choice = await vscode.window.showWarningMessage(
      ask.title,
      { modal: true, detail: ask.facts.join("\n") },
      ask.confirmLabel,
    )
    return choice === ask.confirmLabel
  }

  private hostTyped(engine: AskedEngine, host: string): InputBox {
    return (token) =>
      vscode.window.showInputBox(
        {
          title: `Type ${host} to confirm`,
          prompt: `${engine.name} (${ENVIRONMENT_LABELS[engine.environment]}) is not on this machine. Type its host to go ahead.`,
          ignoreFocusOut: true,
          validateInput: (value) => (value === host ? undefined : `Type ${host}`),
        },
        token,
      )
  }

  private countTyped(ask: BulkAsk): InputBox {
    const count = String(ask.count)
    const engine = ask.engine
    return (token) =>
      vscode.window.showInputBox(
        {
          title: ask.countPrompt,
          prompt: `${engine.name} (${ENVIRONMENT_LABELS[engine.environment]}) · ${engine.host}. ${ask.warning}`,
          ignoreFocusOut: true,
          validateInput: (value) => (value === "" || value === count ? undefined : `Type ${count}`),
        },
        token,
      )
  }

  private reasonTyped(reason: NonNullable<BulkAsk["reason"]>): InputBox {
    return (token) =>
      vscode.window.showInputBox(
        {
          title: reason.required ? "Reason (required on this engine)" : "Reason (optional)",
          prompt: reason.prompt,
          ignoreFocusOut: true,
          validateInput: (value) => {
            const problem = WriteConfirmations.reasonProblem(value, reason.required)
            return problem === undefined ? undefined : REASON_PROBLEMS[problem]
          },
        },
        token,
      )
  }
}
