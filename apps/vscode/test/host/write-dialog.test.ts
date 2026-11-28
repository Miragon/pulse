import type { AskingPanel } from "@miragon/pulse-runtime-view/core"
import type { WriteAsk } from "@miragon/pulse-runtime-view/host-kit"
import { beforeEach, describe, expect, test, vi } from "vitest"

const shown = vi.hoisted(() => ({
  modals: [] as { title: string; detail: string; label: string }[],
  answer: undefined as string | undefined,
  typed: undefined as string | undefined,
  prompts: [] as string[],
  hints: [] as (string | undefined)[],
}))

vi.mock("vscode", async () => ({
  CancellationTokenSource: (await import("./support/cancellation.js")).FakeCancellationTokenSource,
  window: {
    showWarningMessage: (title: string, options: { detail: string }, label: string) => {
      shown.modals.push({ title, detail: options.detail, label })
      return Promise.resolve(shown.answer)
    },
    showInputBox: (options: {
      prompt: string
      validateInput: (value: string) => string | undefined
    }) => {
      shown.prompts.push(options.prompt)
      shown.hints.push(options.validateInput("localhost"), options.validateInput("localhost:18090"))
      return Promise.resolve(shown.typed)
    },
  },
}))

const { WriteDialog } = await import("../../src/host/panels/write-dialog.js")

const OPEN_PANEL: AskingPanel = { end: undefined, onEnd: () => () => undefined }

const ASK: WriteAsk = {
  title: "Move?",
  facts: ["Reason: hotfix", "Engine shop-dev · localhost:18090"],
  confirmLabel: "Move",
  engine: { name: "shop-dev", environment: "unclassified", host: "localhost:18090" },
}

describe("the write dialog", () => {
  beforeEach(() => {
    shown.modals = []
    shown.answer = undefined
    shown.typed = undefined
    shown.prompts = []
    shown.hints = []
  })

  test("shows the title, every fact on its own line and the confirm label in the modal", async () => {
    shown.answer = "Move"

    expect(await new WriteDialog().confirm(ASK, OPEN_PANEL)).toEqual({ confirmed: true })
    expect(shown.modals).toEqual([
      {
        title: "Move?",
        detail: "Reason: hotfix\nEngine shop-dev · localhost:18090",
        label: "Move",
      },
    ])
    expect(shown.prompts).toEqual([])
  })

  test("asks for the host after the modal and hands back what was typed", async () => {
    shown.answer = "Move"
    shown.typed = "localhost"

    expect(
      await new WriteDialog().confirm({ ...ASK, typeHost: "localhost:18090" }, OPEN_PANEL),
    ).toEqual({
      confirmed: true,
      typedHost: "localhost",
    })
    expect(shown.hints).toEqual(["Type localhost:18090", undefined])
    expect(shown.prompts).toEqual([
      "shop-dev (unclassified) is not on this machine. Type its host to go ahead.",
    ])
  })

  test("asks for no host once the modal is dismissed", async () => {
    expect(
      await new WriteDialog().confirm({ ...ASK, typeHost: "localhost:18090" }, OPEN_PANEL),
    ).toEqual({
      confirmed: false,
    })
    expect(shown.hints).toEqual([])
  })
})
