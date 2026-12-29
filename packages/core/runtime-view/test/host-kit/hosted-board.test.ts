import { StarterBoard } from "@miragon/pulse-board"
import { FakeEngine, FakeWorld } from "@miragon/pulse-engine-core/testing"
import { describe, expect, test, vi } from "vitest"
import { SharedDefinitions, type BoardNavigation, EngineLane } from "../../src/core/index.js"
import type { HostMessage, PanelState } from "../../src/core/protocol/index.js"
import { HostedBoard } from "../../src/host-kit/index.js"
import { connectionTo } from "./support/hosted-fixture.js"

function boardOver(text: () => string) {
  const runtime = new FakeEngine(FakeWorld.seed().state)
  const definitions = new SharedDefinitions(runtime, new EngineLane())
  const shop = connectionTo("shop", { runtime, definitions })
  const messages: HostMessage[] = []
  const openFile = vi.fn()
  const board = new HostedBoard(
    {
      fileName: "shop",
      read: () => Promise.resolve(text()),
      navigation: { openFile } as unknown as BoardNavigation,
    },
    { byName: (name) => (name === "shop" ? shop : undefined) },
    (message) => messages.push(message),
  )
  const last = (): PanelState | undefined => messages.at(-1)?.state
  return { board, messages, openFile, last }
}

describe("a board an editor host opens", () => {
  test("reads the engines its file names and says which the host does not know", async () => {
    const { board, last } = boardOver(() => StarterBoard.of("Shop", ["shop", "gone"]))

    await board.handle({ type: "ready" })

    expect(last()).toMatchObject({
      status: "ready",
      view: {
        kind: "board",
        title: "Shop",
        engines: [
          { name: "shop", badge: { host: "localhost:8080" } },
          { name: "gone", state: "notConfigured" },
        ],
      },
    })
    board.dispose()
  })

  test("reads its file again on a reload and hands its intents to the host", async () => {
    let title = "Shop"
    const { board, last, openFile } = boardOver(() => StarterBoard.of(title, ["shop"]))
    await board.handle({ type: "ready" })

    title = "Shop today"
    board.reload()
    await board.handle({ type: "openBoardFile" })

    await vi.waitFor(() => {
      expect(last()).toMatchObject({ status: "ready", view: { title: "Shop today" } })
    })
    expect(openFile).toHaveBeenCalledOnce()
    board.dispose()
  })
})
