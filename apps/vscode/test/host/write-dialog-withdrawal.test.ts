import type { BulkAsk, WriteAsk } from "@miragon/pulse-runtime-view/host-kit"
import { beforeEach, describe, expect, test, vi } from "vitest"
import { askingPanel } from "./support/asking-panel.js"
import { FakeCancellationTokenSource } from "./support/cancellation.js"

const window = vi.hoisted(() => ({
  showWarningMessage: vi.fn<(...args: unknown[]) => Promise<string | undefined>>(),
  showInputBox: vi.fn<(options: unknown, token?: unknown) => Promise<string | undefined>>(),
}))

vi.mock("vscode", async () => ({
  CancellationTokenSource: (await import("./support/cancellation.js")).FakeCancellationTokenSource,
  window,
}))

const { WriteDialog } = await import("../../src/host/panels/write-dialog.js")

const ENGINE = { name: "shop-prod", environment: "production", host: "shop.example.com" } as const
const ASK: WriteAsk = {
  title: "Retry?",
  facts: ["Engine shop-prod · shop.example.com"],
  confirmLabel: "Retry",
  engine: ENGINE,
  typeHost: "shop.example.com",
}
const BULK: BulkAsk = {
  ...ASK,
  countPrompt: "Type 44 to cancel 44 instances",
  count: 44,
  warning: "Cancelling can't be undone.",
}

function openUntilWithdrawn(): void {
  window.showInputBox.mockImplementation(
    (_options, token) =>
      new Promise((resolve) => {
        const poll = setInterval(() => {
          if ((token as { isCancellationRequested: boolean }).isCancellationRequested) {
            clearInterval(poll)
            resolve(undefined)
          }
        }, 1)
      }),
  )
}

beforeEach(() => {
  window.showWarningMessage.mockReset()
  window.showInputBox.mockReset()
  window.showWarningMessage.mockResolvedValue("Retry")
  FakeCancellationTokenSource.made.length = 0
})

describe("a write's input box whose panel goes away", () => {
  test.each(["closed", "rebound"] as const)(
    "is withdrawn when the panel is %s while it asks for the host",
    async (why) => {
      openUntilWithdrawn()
      const { panel, end, listeners } = askingPanel()

      const replying = new WriteDialog().confirm(ASK, panel)
      await vi.waitFor(() => {
        expect(window.showInputBox).toHaveBeenCalledOnce()
      })
      const [source] = FakeCancellationTokenSource.made
      expect(window.showInputBox.mock.calls[0]![1]).toBe(source!.token)
      end(why)

      expect(await replying).toEqual({ confirmed: true, typedHost: undefined })
      expect(source).toMatchObject({ token: { isCancellationRequested: true }, disposed: true })
      expect(listeners.size).toBe(0)
    },
  )

  test("is withdrawn while a bulk write asks for the count, and asks nothing after it", async () => {
    openUntilWithdrawn()
    const { panel, end } = askingPanel()

    const replying = new WriteDialog().confirmBulk(BULK, panel)
    await vi.waitFor(() => {
      expect(window.showInputBox).toHaveBeenCalledOnce()
    })
    end("closed")

    expect(await replying).toBeUndefined()
    expect(window.showInputBox).toHaveBeenCalledOnce()
  })

  test("opens none for a panel that went away while the modal was open", async () => {
    const { panel, end } = askingPanel()
    window.showWarningMessage.mockImplementation(() => {
      end("rebound")
      return Promise.resolve("Retry")
    })

    expect(await new WriteDialog().confirm(ASK, panel)).toEqual({
      confirmed: true,
      typedHost: undefined,
    })
    expect(await new WriteDialog().confirmBulk(BULK, panel)).toBeUndefined()
    expect(window.showInputBox).not.toHaveBeenCalled()
  })

  test("stops listening once the box answered, so a later end cancels nothing", async () => {
    window.showInputBox.mockResolvedValue("shop.example.com")
    const { panel, end, listeners } = askingPanel()

    expect(await new WriteDialog().confirm(ASK, panel)).toEqual({
      confirmed: true,
      typedHost: "shop.example.com",
    })
    end("closed")

    expect(listeners.size).toBe(0)
    expect(FakeCancellationTokenSource.made[0]).toMatchObject({
      token: { isCancellationRequested: false },
      disposed: true,
    })
  })
})
