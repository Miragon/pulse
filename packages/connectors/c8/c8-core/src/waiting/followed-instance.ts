import { InstanceId } from "@miragon/pulse-engine-core"
import {
  type InstanceSelected,
  InstanceSelection,
  type InstanceSelectionAsk,
} from "../selection/instance-selection.js"
import type { SearchesInstances } from "../selection/uncalled-matches.js"
import { ExportLag } from "./export-lag.js"

export type FollowedAsk = { readonly id: string } | InstanceSelectionAsk

export interface Followed {
  readonly instance: InstanceSelected
  readonly sure: boolean
}

export class FollowedInstance {
  private id: InstanceId | undefined

  private readonly lag: ExportLag

  constructor(
    private readonly runtime: SearchesInstances,
    private readonly asked: FollowedAsk,
    now: () => number,
  ) {
    this.lag = new ExportLag(now)
  }

  async find(): Promise<Followed> {
    if (this.id !== undefined) {
      return { instance: { kind: "selected", id: this.id }, sure: true }
    }
    const instance = await this.selected()
    const sure = this.isSure(instance)
    if (sure && instance.kind === "selected") {
      this.id = instance.id
    }
    return { instance, sure }
  }

  private async selected(): Promise<InstanceSelected> {
    const { asked } = this
    return "id" in asked
      ? { kind: "selected", id: InstanceId(asked.id) }
      : InstanceSelection.of(this.runtime, asked)
  }

  private isSure(instance: InstanceSelected): boolean {
    if ("callerUnknown" in instance) {
      return this.lag.isOutlastedBy("caller-unknown")
    }
    this.lag.clear()
    return true
  }
}
