import type { WebviewIntent } from "../protocol/index.js"
import type { PanelEffects } from "./panel-context.js"

export class ShellIntents {
  static forward(effects: PanelEffects, intent: WebviewIntent): void {
    switch (intent.type) {
      case "goBack":
        effects.goBack()
        return
      case "copy":
        effects.copyToClipboard(intent.text, intent.label)
        return
      case "editConnection":
        effects.editConnection()
        return
      case "setCredentials":
        effects.setCredentials()
        return
      default:
        return
    }
  }
}
