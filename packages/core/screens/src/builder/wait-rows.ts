import { ElementNames } from "@miragon/pulse-board/builder"
import type { InstanceDetail, WaitState } from "@miragon/pulse-engine-core"
import type { WaitRowModel } from "./instance-screen-model.js"
import type { InstanceTree } from "./instance-tree.js"

export class WaitRows {
  static of(
    detail: InstanceDetail,
    tree: InstanceTree,
    diagramXml: string | undefined,
  ): WaitRowModel[] {
    const names = diagramXml === undefined ? new Map<string, string>() : ElementNames.of(diagramXml)
    return detail.waitStates.map((wait) => {
      const liesIn = tree.liesIn(wait.instanceId)
      return { wait: liesIn === undefined ? WaitRows.namedOrByDiagram(wait, names) : wait, liesIn }
    })
  }

  private static namedOrByDiagram(wait: WaitState, names: ReadonlyMap<string, string>): WaitState {
    const elementName = wait.elementName ?? names.get(wait.elementId)
    return elementName === undefined ? wait : { ...wait, elementName }
  }
}
