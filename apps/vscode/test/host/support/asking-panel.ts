import type { AskingPanel, PanelEnd } from "@miragon/pulse-runtime-view/core"

export function askingPanel() {
  let ended: PanelEnd | undefined
  const listeners = new Set<(end: PanelEnd) => void>()
  const panel: AskingPanel = {
    get end() {
      return ended
    },
    onEnd(withdraw) {
      listeners.add(withdraw)
      return () => listeners.delete(withdraw)
    },
  }
  const end = (why: PanelEnd): void => {
    ended = why
    for (const listener of listeners) listener(why)
  }
  return { panel, end, listeners }
}
