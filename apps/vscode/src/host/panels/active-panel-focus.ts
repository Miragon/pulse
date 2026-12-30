import type { BpmnProcessId, DefinitionId, TenantId } from "@miragon/pulse-engine-core"
import type { DefinitionTarget } from "@miragon/pulse-runtime-view/core"
import type { Connection } from "@miragon/pulse-runtime-view/host-kit"
import * as vscode from "vscode"

export interface PanelFocus {
  readonly engineName: string
  readonly bpmnProcessId?: BpmnProcessId
  readonly tenantId?: TenantId | null | undefined
  readonly definitionId?: DefinitionId | undefined
}

type FocusedProcess = Pick<DefinitionTarget, "bpmnProcessId" | "tenantId" | "definitionId">

export class ActivePanelFocus implements vscode.Disposable {
  private readonly activated = new vscode.EventEmitter<PanelFocus>()
  readonly onDidActivate = this.activated.event
  private readonly focuses = new Map<vscode.WebviewPanel, PanelFocus>()
  private reported: vscode.WebviewPanel | undefined

  static onProcess(connection: Connection, process: FocusedProcess): PanelFocus {
    const { bpmnProcessId, tenantId, definitionId } = process
    return { engineName: connection.target.name, bpmnProcessId, tenantId, definitionId }
  }

  track(panel: vscode.WebviewPanel, focus: PanelFocus | undefined): vscode.Disposable {
    if (focus === undefined) {
      return vscode.Disposable.from()
    }
    this.focuses.set(panel, focus)
    this.report(panel)
    const listener = panel.onDidChangeViewState((event) => {
      this.changed(event.webviewPanel)
    })
    return vscode.Disposable.from(listener, {
      dispose: () => {
        this.forget(panel)
      },
    })
  }

  dispose(): void {
    this.activated.dispose()
    this.focuses.clear()
  }

  private changed(panel: vscode.WebviewPanel): void {
    if (panel.active) {
      this.report(panel)
      return
    }
    if (panel !== this.reported) {
      return
    }
    const other = [...this.focuses.keys()].find(
      (candidate) => candidate !== panel && candidate.active,
    )
    if (other !== undefined) {
      this.report(other)
    }
  }

  private report(panel: vscode.WebviewPanel): void {
    const focus = this.focuses.get(panel)
    if (focus !== undefined) {
      this.reported = panel
      this.activated.fire(focus)
    }
  }

  private forget(panel: vscode.WebviewPanel): void {
    this.focuses.delete(panel)
    if (this.reported === panel) {
      this.reported = undefined
    }
  }
}
