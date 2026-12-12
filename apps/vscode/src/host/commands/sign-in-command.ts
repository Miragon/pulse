import * as vscode from "vscode"
import type {
  Connection,
  EngineSignIn,
  EngineTarget,
  SignInOutcome,
} from "@miragon/pulse-runtime-view/host-kit"
import type { ConnectionRegistry } from "../connections/connection-registry.js"
import type { Command } from "./command.js"
import { COMMAND } from "./command-ids.js"
import type { ConnectionPicker } from "./connection-picker.js"

export class SignInCommand implements Command {
  readonly id = COMMAND.signIn

  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly signIn: EngineSignIn,
    private readonly picker: ConnectionPicker,
  ) {}

  async run(node?: { readonly connection?: Connection }): Promise<void> {
    const signingIn = this.registry.all().filter((connection) => SignInCommand.signsIn(connection))
    const chosen = node?.connection ?? (await this.picker.pick("Sign In", signingIn))
    if (chosen === undefined) {
      return
    }
    const outcome = await this.signedIn(chosen.target)
    if ("signedIn" in outcome) {
      await this.registry.reload()
      void vscode.window.showInformationMessage(outcome.signedIn)
    } else if ("failed" in outcome) {
      void vscode.window.showErrorMessage(outcome.failed)
    }
  }

  private signedIn(target: EngineTarget): Thenable<SignInOutcome> {
    return vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Signing in to ${target.name} in your browser`,
        cancellable: true,
      },
      (_progress, cancel) => {
        const controller = new AbortController()
        cancel.onCancellationRequested(() => {
          controller.abort()
        })
        return this.signIn.signIn(target, controller.signal)
      },
    )
  }

  private static signsIn(connection: Connection): boolean {
    return connection.target.auth.kind === "oauth2"
  }
}
