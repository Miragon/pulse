import type { AskingPanel } from "@miragon/pulse-runtime-view/core"
import type { BulkAsk } from "@miragon/pulse-runtime-view/host-kit"
import { beforeEach, describe, expect, test, vi } from "vitest"

interface InputOptions {
  readonly title: string
  readonly prompt: string
  readonly validateInput: (value: string) => string | undefined
}

const window = vi.hoisted(() => ({
  showWarningMessage: vi.fn<(...args: unknown[]) => Promise<string | undefined>>(),
  showInputBox: vi.fn<(options: InputOptions) => Promise<string | undefined>>(),
}))

vi.mock("vscode", async () => ({
  CancellationTokenSource: (await import("./support/cancellation.js")).FakeCancellationTokenSource,
  window,
}))

const { WriteDialog } = await import("../../src/host/panels/write-dialog.js")

const OPEN_PANEL: AskingPanel = { end: undefined, onEnd: () => () => undefined }

const ASK: BulkAsk = {
  title: "Cancel 44 instances of Order v3?",
  facts: ["Filter: Running", "47 selected · 3 already ended, left alone"],
  confirmLabel: "Cancel 44 instances",
  engine: { name: "shop-prod", environment: "production", host: "shop.example.com" },
  countPrompt: "Type 44 to cancel 44 instances",
  count: 44,
  warning: "Cancelling can't be undone.",
}

const REASON = {
  prompt: "The engine keeps it with the cancelled instances. Pulse does not log it.",
}

function answering(...inputs: (string | undefined)[]): InputOptions[] {
  const asked: InputOptions[] = []
  window.showInputBox.mockReset()
  window.showWarningMessage.mockResolvedValue(ASK.confirmLabel)
  for (const input of inputs) {
    window.showInputBox.mockImplementationOnce((options) => {
      asked.push(options)
      return Promise.resolve(input)
    })
  }
  return asked
}

beforeEach(() => {
  window.showWarningMessage.mockReset()
  window.showInputBox.mockReset()
})

describe("confirming a bulk write", () => {
  test("asks for the count, and neither host nor reason where the kit asks for none", async () => {
    const asked = answering("44")

    expect(await new WriteDialog().confirmBulk(ASK, OPEN_PANEL)).toEqual({
      confirmed: true,
      typedCount: "44",
    })
    expect(asked.map((options) => options.title)).toEqual(["Type 44 to cancel 44 instances"])
    expect(asked[0]!.prompt).toBe(
      "shop-prod (PRODUCTION) · shop.example.com. Cancelling can't be undone.",
    )
    expect(asked[0]!.validateInput("1,044")).toBe("Type 44")
    expect(asked[0]!.validateInput("")).toBeUndefined()
  })

  test("asks for an optional reason and hands it back as typed", async () => {
    const asked = answering("44", "  cleanup after test  ")

    expect(
      await new WriteDialog().confirmBulk(
        { ...ASK, reason: { ...REASON, required: false } },
        OPEN_PANEL,
      ),
    ).toEqual({ confirmed: true, typedCount: "44", reason: "  cleanup after test  " })
    expect(asked[1]!.title).toBe("Reason (optional)")
    expect(asked[1]!.validateInput("")).toBeUndefined()
  })

  test("asks for the count, then the host, then a required reason", async () => {
    const asked = answering("44", "shop.example.com", "ticket 4711")

    expect(
      await new WriteDialog().confirmBulk(
        {
          ...ASK,
          typeHost: "shop.example.com",
          reason: { ...REASON, required: true },
        },
        OPEN_PANEL,
      ),
    ).toEqual({
      confirmed: true,
      typedCount: "44",
      typedHost: "shop.example.com",
      reason: "ticket 4711",
    })
    expect(asked.map((options) => options.title)).toEqual([
      "Type 44 to cancel 44 instances",
      "Type shop.example.com to confirm",
      "Reason (required on this engine)",
    ])
    expect(asked[2]!.validateInput("  ")).toBe("Give a reason to go ahead")
    expect(asked[2]!.validateInput("​⁠")).toBe("Give a reason to go ahead")
    expect(asked[2]!.validateInput("x".repeat(501))).toBe("At most 500 characters")
  })

  test("asks for no reason after a host typed wrong", async () => {
    const asked = answering("44", "shop.example.com.evil", "ticket 4711")

    expect(
      await new WriteDialog().confirmBulk(
        {
          ...ASK,
          typeHost: "shop.example.com",
          reason: { ...REASON, required: true },
        },
        OPEN_PANEL,
      ),
    ).toBeUndefined()
    expect(asked).toHaveLength(2)
  })

  test("asks nothing further once a step is dismissed or typed wrong", async () => {
    window.showWarningMessage.mockResolvedValue(undefined)
    expect(await new WriteDialog().confirmBulk(ASK, OPEN_PANEL)).toBeUndefined()
    expect(window.showInputBox).not.toHaveBeenCalled()

    answering(undefined)
    expect(await new WriteDialog().confirmBulk(ASK, OPEN_PANEL)).toBeUndefined()

    const asked = answering("", "shop.example.com")
    expect(
      await new WriteDialog().confirmBulk({ ...ASK, typeHost: "shop.example.com" }, OPEN_PANEL),
    ).toBe(undefined)
    expect(asked).toHaveLength(1)

    answering("44", "shop.example.com", undefined)
    expect(
      await new WriteDialog().confirmBulk(
        {
          ...ASK,
          typeHost: "shop.example.com",
          reason: { ...REASON, required: true },
        },
        OPEN_PANEL,
      ),
    ).toBeUndefined()
  })
})
