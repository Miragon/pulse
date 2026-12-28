import type { Panel, Rebinding, Resumable } from "@miragon/pulse-runtime-view/core"
import type { HostMessage } from "@miragon/pulse-runtime-view/protocol"
import {
  type Connection,
  HostedPanel,
  PageIntents,
  type PanelHosting,
  PanelTitle,
  type SessionFactory,
} from "@miragon/pulse-runtime-view/host-kit"
import { connectThemeBridge } from "@miragon/modeler-shell/vscode/extension"
import * as vscode from "vscode"
import type { WindowAttention } from "../live/window-attention.js"

export interface OpenPanelHosting extends PanelHosting {
  readonly attention: WindowAttention
}

export const THEMES = { themes: ["light", "dark"] } as const

export class OpenPanel<Session extends Panel & Resumable & Rebinding<Session>>
  implements vscode.Disposable
{
  readonly hosted: HostedPanel<Session>
  private readonly subscriptions: vscode.Disposable[]

  constructor(
    readonly panel: vscode.WebviewPanel,
    connection: Connection,
    createSession: SessionFactory<Session>,
    hosting: OpenPanelHosting,
  ) {
    const fallbackTitle = panel.title
    const { attention } = hosting
    const surface = {
      isShown: () => panel.visible,
      attention: () => attention.of(panel.visible),
      show: (message: HostMessage) => {
        panel.title = PanelTitle.of(message.state, fallbackTitle)
        void panel.webview.postMessage(message)
      },
    }
    this.hosted = new HostedPanel(surface, connection, createSession, hosting)
    const attend = () => {
      this.hosted.attend()
    }
    this.subscriptions = [
      panel.webview.onDidReceiveMessage((message: unknown) => {
        const intent = PageIntents.admit(message, () => {
          attention.noteActivity()
        })
        if (intent !== undefined) {
          void this.hosted.handle(intent)
        }
      }),
      panel.onDidChangeViewState(attend),
      attention.onDidChange(attend),
      vscode.Disposable.from(connectThemeBridge(vscode, panel, THEMES)),
    ]
    attend()
  }

  dispose(): void {
    this.hosted.dispose()
    for (const subscription of this.subscriptions) {
      subscription.dispose()
    }
  }
}
