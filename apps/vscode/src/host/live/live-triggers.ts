import { type LocalNudge, LocalNudges } from "@miragon/pulse-runtime-view/host-kit"
import * as vscode from "vscode"
import type { ConnectionRegistry } from "../connections/connection-registry.js"

export class LiveTriggers implements vscode.Disposable {
  private readonly nudges: LocalNudges
  private readonly subscription: vscode.Disposable

  constructor(registry: ConnectionRegistry, targets: readonly LocalNudge[]) {
    this.nudges = new LocalNudges(registry, targets)
    const nudge = () => {
      this.nudges.nudge()
    }
    this.subscription = vscode.Disposable.from(
      vscode.workspace.onDidSaveTextDocument((document) => {
        if (document.uri.path.endsWith(".bpmn")) {
          nudge()
        }
      }),
      vscode.debug.onDidTerminateDebugSession(nudge),
      vscode.tasks.onDidEndTaskProcess(nudge),
    )
  }

  dispose(): void {
    this.nudges.dispose()
    this.subscription.dispose()
  }
}
