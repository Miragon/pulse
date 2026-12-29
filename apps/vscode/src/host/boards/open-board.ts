import type { HostMessage } from "@miragon/pulse-runtime-view/protocol"
import { type HostedBoard, PageIntents, PanelTitle } from "@miragon/pulse-runtime-view/host-kit"
import { connectThemeBridge } from "@miragon/modeler-shell/vscode/extension"
import * as vscode from "vscode"
import { THEMES } from "../panels/open-panel.js"

export type BoardFactory = (show: (message: HostMessage) => void) => HostedBoard

export class OpenBoard implements vscode.Disposable {
  readonly hosted: HostedBoard
  private readonly subscriptions: vscode.Disposable[]

  constructor(
    readonly panel: vscode.WebviewPanel,
    createBoard: BoardFactory,
  ) {
    const fallbackTitle = panel.title
    this.hosted = createBoard((message) => {
      panel.title = PanelTitle.of(message.state, fallbackTitle)
      void panel.webview.postMessage(message)
    })
    this.subscriptions = [
      panel.webview.onDidReceiveMessage((message: unknown) => {
        const intent = PageIntents.admit(message)
        if (intent !== undefined) {
          void this.hosted.handle(intent)
        }
      }),
      vscode.Disposable.from(connectThemeBridge(vscode, panel, THEMES)),
    ]
  }

  dispose(): void {
    this.hosted.dispose()
    for (const subscription of this.subscriptions) {
      subscription.dispose()
    }
  }
}
