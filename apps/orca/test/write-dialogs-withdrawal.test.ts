import { describe, expect, test } from "vitest"
import type { AskingPanel, PanelEnd, WriteRequest } from "@miragon/pulse-runtime-view/core"
import {
  type Connection,
  type EngineTarget,
  WriteAudit,
  WriteConfirmations,
} from "@miragon/pulse-runtime-view/host-kit"
import { LOCAL_TARGET } from "./local-target.js"
import { Prompts } from "../src/worker/prompts.js"
import { WriteDialogs } from "../src/worker/write-dialogs.js"

const PROD: EngineTarget = {
  ...LOCAL_TARGET,
  name: "prod-eu",
  endpoint: "https://prod-eu.shop.example/engine-rest",
}
const CONNECTION = {
  target: PROD,
  badge: { name: "prod-eu", environment: "unclassified", host: "prod-eu.shop.example" },
} as unknown as Connection

const RETRY: WriteRequest = {
  action: "retryIncident",
  title: "Retry the incident at Charge payment?",
  facts: ["Retries 0 → 1"],
  confirmLabel: "Retry",
}

function viewPanel() {
  let ended: PanelEnd | undefined
  const listeners = new Set<(end: PanelEnd) => void>()
  const panel: AskingPanel = {
    get end() {
      return ended
    },
    onEnd(withdraw) {
      if (ended !== undefined) withdraw(ended)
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

function harness() {
  const counts: number[] = []
  const lines: string[] = []
  const prompts = new Prompts((count) => counts.push(count))
  const confirmation = new WriteConfirmations(
    new WriteDialogs(prompts),
    new WriteAudit({ info: (line) => lines.push(line) }),
    () => ({ user: undefined, workspace: [] }),
  )
  return { counts, lines, prompts, confirmation }
}

describe("a write's prompt card whose view goes away", () => {
  test.each<PanelEnd>(["closed", "rebound"])(
    "leaves the panel when the view is %s, and the audit says the answer was dropped",
    async (why) => {
      const { counts, lines, prompts, confirmation } = harness()
      const { panel, end, listeners } = viewPanel()
      const asking = confirmation.confirm(CONNECTION, RETRY, panel)
      expect(prompts.list()).toHaveLength(1)

      end(why)

      expect(await asking).toBe(false)
      expect(prompts.list()).toEqual([])
      expect(counts).toEqual([1, 0])
      expect(listeners.size).toBe(0)
      expect(lines).toEqual([
        `confirm retryIncident engine=prod-eu origin=https://prod-eu.shop.example environment=unclassified confirmation=typeHost answer=dropped panel=${why}`,
      ])
    },
  )

  test("leaves a bulk write's card too", async () => {
    const { prompts, confirmation } = harness()
    const { panel, end } = viewPanel()
    const asking = confirmation.confirmBulk(
      CONNECTION,
      {
        ...RETRY,
        action: "cancelInstances",
        selected: 2,
        count: 2,
        countPrompt: "Type 2 to cancel 2 instances",
        warning: "Cancelling can't be undone.",
        takesReason: false,
        reasonPrompt: "",
      },
      panel,
    )
    expect(prompts.list().map((prompt) => prompt.kind)).toEqual(["bulk"])

    end("closed")

    expect(await asking).toBeUndefined()
    expect(prompts.list()).toEqual([])
  })

  test("stops listening once the card was answered", async () => {
    const { prompts, confirmation } = harness()
    const { panel, listeners } = viewPanel()
    const asking = confirmation.confirm(CONNECTION, RETRY, panel)
    const [prompt] = prompts.list()

    prompts.answer(prompt!.id, {
      kind: "confirm",
      confirmed: true,
      typedHost: "prod-eu.shop.example",
    })

    expect(await asking).toBe(true)
    expect(listeners.size).toBe(0)
  })
})
