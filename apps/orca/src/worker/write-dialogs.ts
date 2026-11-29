import type { AskingPanel } from "@miragon/pulse-runtime-view/core"
import type {
  BulkAsk,
  BulkReply,
  ConfirmationDialogs,
  WriteAsk,
  WriteReply,
} from "@miragon/pulse-runtime-view/host-kit"
import type { PromptAnswer } from "../protocol.js"
import type { Prompts, Withdrawal } from "./prompts.js"

type Answer<Kind extends PromptAnswer["kind"]> = Extract<PromptAnswer, { kind: Kind }>

export class WriteDialogs implements ConfirmationDialogs {
  constructor(private readonly prompts: Prompts) {}

  async confirm(ask: WriteAsk, panel: AskingPanel): Promise<WriteReply | undefined> {
    const draft = {
      kind: "confirm",
      title: ask.title,
      facts: ask.facts,
      confirmLabel: ask.confirmLabel,
      ...(ask.typeHost === undefined ? {} : { typeHost: ask.typeHost }),
    } as const
    return (await this.prompts.ask(draft, WriteDialogs.withdrawalOf(panel))) as
      Answer<"confirm"> | undefined
  }

  async confirmBulk(ask: BulkAsk, panel: AskingPanel): Promise<BulkReply | undefined> {
    const draft = {
      kind: "bulk",
      title: ask.title,
      facts: ask.facts,
      confirmLabel: ask.confirmLabel,
      countPrompt: ask.countPrompt,
      count: ask.count,
      warning: ask.warning,
      ...(ask.typeHost === undefined ? {} : { typeHost: ask.typeHost }),
      ...(ask.reason === undefined ? {} : { reason: ask.reason }),
    } as const
    return (await this.prompts.ask(draft, WriteDialogs.withdrawalOf(panel))) as
      Answer<"bulk"> | undefined
  }

  private static withdrawalOf(panel: AskingPanel): Withdrawal {
    return (withdraw) => panel.onEnd(withdraw)
  }
}
