import * as vscode from "vscode"
import type { Connection, SignIns } from "@miragon/pulse-runtime-view/host-kit"
import type { ConnectionRegistry } from "../connections/connection-registry.js"
import type { Command } from "./command.js"
import { COMMAND } from "./command-ids.js"
import type { ConnectionPicker } from "./connection-picker.js"

export class SignOutCommand implements Command {
  readonly id = COMMAND.signOut

  constructor(
    private readonly registry: ConnectionRegistry,
    private readonly signIns: SignIns,
    private readonly picker: ConnectionPicker,
  ) {}

  async run(node?: { readonly connection?: Connection }): Promise<void> {
    const signingIn = this.registry
      .all()
      .filter((connection) => connection.target.auth.kind === "oauth2")
    const chosen = node?.connection ?? (await this.picker.pick("Sign Out", signingIn))
    if (chosen === undefined) {
      return
    }
    const said = await this.signIns.signOut(chosen.target)
    await this.registry.reload()
    void vscode.window.showInformationMessage(said)
  }
}
