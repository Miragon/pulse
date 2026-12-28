import { MessageGuards, type WebviewIntent } from "../../core/protocol/index.js"

export type PageIntent = Exclude<WebviewIntent, { readonly type: "activity" }>

export class PageIntents {
  static admit(
    message: unknown,
    noteActivity: () => void = () => undefined,
  ): PageIntent | undefined {
    if (!MessageGuards.isWebviewIntent(message)) {
      return undefined
    }
    if (message.type === "activity") {
      noteActivity()
      return undefined
    }
    return message
  }
}
