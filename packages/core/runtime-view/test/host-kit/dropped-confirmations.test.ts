import { describe, expect, test, vi } from "vitest"
import type { AskingPanel, BulkRequest, PanelEnd, WriteRequest } from "../../src/core/index.js"
import { WriteGuard } from "../../src/core/panels/write-guard.js"
import type { EngineTarget } from "../../src/host-kit/connections/engine-target.js"
import { WriteAudit } from "../../src/host-kit/connections/write-audit.js"
import {
  type BulkReply,
  type ConfirmationDialogs,
  WriteConfirmations,
  type WriteReply,
} from "../../src/host-kit/connections/write-confirmations.js"
import { LOCAL_TARGET } from "./support/local-target.js"

const PROD = {
  target: {
    ...LOCAL_TARGET,
    name: "prod-eu",
    endpoint: "https://prod-eu.shop.example/engine-rest",
  } satisfies EngineTarget,
  badge: { name: "prod-eu", environment: "production" as const, host: "prod-eu.shop.example" },
}
const ENGINE =
  "engine=prod-eu origin=https://prod-eu.shop.example environment=production confirmation="

const RETRY: WriteRequest = {
  action: "retryIncident",
  title: "Retry the incident at Charge payment?",
  facts: ["Retries 0 → 1"],
  confirmLabel: "Retry",
}

const CANCEL: BulkRequest = {
  action: "cancelInstances",
  title: "Cancel 2 instances?",
  facts: ["Filter: Running"],
  confirmLabel: "Cancel 2 instances",
  selected: 3,
  count: 2,
  countPrompt: "Type 2 to cancel 2 instances",
  warning: "Cancelling can't be undone.",
  takesReason: true,
  reasonPrompt: "Why?",
}

const CONFIRMED = { confirmed: true, typedHost: "prod-eu.shop.example" }
const BULK_CONFIRMED = { ...CONFIRMED, typedCount: "2", reason: "duplicates" }

function goneWhileAsking(end: PanelEnd, reply: WriteReply | BulkReply) {
  const withdrawn: PanelEnd[] = []
  const answer = (guard: WriteGuard, panel: AskingPanel) => {
    panel.onEnd((ended) => withdrawn.push(ended))
    guard.close(end)
    return Promise.resolve(reply)
  }
  const guard = new WriteGuard()
  const dialogs: ConfirmationDialogs = {
    confirm: (_ask, panel) => answer(guard, panel),
    confirmBulk: (_ask, panel) => answer(guard, panel),
  }
  const lines: string[] = []
  const confirmations = new WriteConfirmations(
    dialogs,
    new WriteAudit({ info: (line) => lines.push(line) }),
    () => ({ user: undefined, workspace: [] }),
  )
  return { guard, confirmations, lines, withdrawn }
}

describe("a confirmation whose panel went away while it asked", () => {
  test.each<PanelEnd>(["closed", "rebound"])(
    "confirms no single write once its panel %s, and records the answer as dropped",
    async (end) => {
      const { guard, confirmations, lines, withdrawn } = goneWhileAsking(end, CONFIRMED)

      expect(await confirmations.confirm(PROD, RETRY, guard)).toBe(false)
      expect(withdrawn).toEqual([end])
      expect(lines).toEqual([`confirm retryIncident ${ENGINE}typeHost answer=dropped panel=${end}`])
    },
  )

  test.each<PanelEnd>(["closed", "rebound"])(
    "confirms no bulk write once its panel %s, and records the answer as dropped",
    async (end) => {
      const { guard, confirmations, lines, withdrawn } = goneWhileAsking(end, BULK_CONFIRMED)

      expect(await confirmations.confirmBulk(PROD, CANCEL, guard)).toBeUndefined()
      expect(withdrawn).toEqual([end])
      expect(lines).toEqual([
        `confirm cancelInstances ${ENGINE}typeCountHost answer=dropped panel=${end} selected=3 skipped=1 count=2`,
      ])
    },
  )

  test("records a cancel as dropped too: the panel was gone before anyone answered", async () => {
    const { guard, confirmations, lines } = goneWhileAsking("closed", { confirmed: false })

    expect(await confirmations.confirm(PROD, RETRY, guard)).toBe(false)
    expect(lines).toEqual([`confirm retryIncident ${ENGINE}typeHost answer=dropped panel=closed`])
  })

  test("hands each dialog the panel it asks for, open while it asks", async () => {
    const guard = new WriteGuard()
    const seen: (PanelEnd | undefined)[] = []
    const confirm = vi.fn((_ask: unknown, panel: AskingPanel) => {
      seen.push(panel.end)
      return Promise.resolve(CONFIRMED)
    })
    const confirmBulk = vi.fn(() => Promise.resolve(BULK_CONFIRMED))
    const dialogs: ConfirmationDialogs = { confirm, confirmBulk }
    const confirmations = new WriteConfirmations(
      dialogs,
      new WriteAudit({ info: () => undefined }),
      () => ({
        user: undefined,
        workspace: [],
      }),
    )

    expect(await confirmations.confirm(PROD, RETRY, guard)).toBe(true)
    expect(await confirmations.confirmBulk(PROD, CANCEL, guard)).toEqual({ reason: "duplicates" })
    expect(confirm).toHaveBeenCalledWith(expect.anything(), guard)
    expect(confirmBulk).toHaveBeenCalledWith(expect.anything(), guard)
    expect(seen).toEqual([undefined])
  })
})
