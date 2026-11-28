import { describe, expect, test } from "vitest"
import type { AskingPanel, BulkRequest, WriteRequest } from "@miragon/pulse-runtime-view/core"
import {
  type Connection,
  type EngineTarget,
  WriteAudit,
  WriteConfirmations,
  type EnvironmentSettings,
} from "@miragon/pulse-runtime-view/host-kit"
import { LOCAL_TARGET } from "./local-target.js"
import type { Prompt, PromptAnswer } from "../src/protocol.js"
import { Prompts } from "../src/worker/prompts.js"
import { WriteDialogs } from "../src/worker/write-dialogs.js"

const REMOTE: EngineTarget = {
  ...LOCAL_TARGET,
  name: "prod-eu",
  endpoint: "https://prod-eu.shop.example/engine-rest",
}

const RETRY: WriteRequest = {
  action: "retryIncident",
  title: "Retry the incident at Charge payment?",
  facts: ["Retries 0 → 1"],
  confirmLabel: "Retry",
}

const CANCEL: BulkRequest = {
  action: "cancelInstances",
  title: "Cancel 2 instances?",
  facts: [],
  confirmLabel: "Cancel 2 instances",
  selected: 2,
  count: 2,
  countPrompt: "Type 2 to cancel 2 instances",
  warning: "Cancelling can't be undone.",
  takesReason: true,
  reasonPrompt: "Why?",
}

const NO_SETTINGS: EnvironmentSettings = { user: undefined, workspace: [] }
const OPEN_PANEL: AskingPanel = { end: undefined, onEnd: () => () => undefined }

class Harness {
  readonly lines: string[] = []
  readonly asked: Prompt[] = []
  readonly prompts = new Prompts(() => undefined)
  readonly confirmation: WriteConfirmations

  constructor(settings: EnvironmentSettings = NO_SETTINGS) {
    this.confirmation = new WriteConfirmations(
      new WriteDialogs(this.prompts),
      new WriteAudit({ info: (line) => this.lines.push(line) }),
      () => settings,
    )
  }

  connectionOf(target: EngineTarget, host: string): Connection {
    return {
      target,
      badge: { name: target.name, environment: "unclassified", host },
    } as unknown as Connection
  }

  async answer(answer: (prompt: Prompt) => PromptAnswer): Promise<void> {
    await Promise.resolve()
    const [prompt] = this.prompts.list()
    if (prompt !== undefined) {
      this.asked.push(prompt)
      this.prompts.answer(prompt.id, answer(prompt))
    }
  }
}

describe("confirming a write in the Pulse panel", () => {
  test("a retry on a local engine needs no confirmation", async () => {
    const harness = new Harness()

    const confirmed = await harness.confirmation.confirm(
      harness.connectionOf(LOCAL_TARGET, "localhost:8080"),
      RETRY,
      OPEN_PANEL,
    )

    expect(confirmed).toBe(true)
    expect(harness.prompts.list()).toEqual([])
    expect(harness.lines[0]).toMatch(/confirmation=none answer=confirmed$/)
  })

  test("an engine marked test asks before the write and names the engine", async () => {
    const harness = new Harness({ user: undefined, workspace: [{ local: "test" }] })
    const asking = harness.confirmation.confirm(
      harness.connectionOf(LOCAL_TARGET, "localhost:8080"),
      RETRY,
      OPEN_PANEL,
    )
    await harness.answer(() => ({ kind: "confirm", confirmed: true }))

    expect(await asking).toBe(true)
    expect(harness.asked[0]).toMatchObject({ kind: "confirm", confirmLabel: "Retry" })
    expect(harness.asked[0]?.kind === "confirm" && harness.asked[0].facts.at(-1)).toBe(
      "Engine local · localhost:8080",
    )
    expect(harness.lines[0]).toMatch(/confirmation=modal answer=confirmed$/)
  })

  test("a remote engine needs its host typed", async () => {
    const harness = new Harness()
    const connection = harness.connectionOf(REMOTE, "prod-eu.shop.example")

    const wrongHost = harness.confirmation.confirm(connection, RETRY, OPEN_PANEL)
    await harness.answer(() => ({ kind: "confirm", confirmed: true, typedHost: "prod-eu" }))
    const rightHost = harness.confirmation.confirm(connection, RETRY, OPEN_PANEL)
    await harness.answer(() => ({
      kind: "confirm",
      confirmed: true,
      typedHost: "prod-eu.shop.example",
    }))

    expect(await wrongHost).toBe(false)
    expect(await rightHost).toBe(true)
    expect(harness.asked[0]).toMatchObject({ typeHost: "prod-eu.shop.example" })
  })

  test("cancelling records a cancelled answer", async () => {
    const harness = new Harness({ user: undefined, workspace: [{ local: "test" }] })
    const asking = harness.confirmation.confirm(
      harness.connectionOf(LOCAL_TARGET, "localhost:8080"),
      RETRY,
      OPEN_PANEL,
    )
    await harness.answer(() => ({ kind: "confirm", confirmed: false }))

    expect(await asking).toBe(false)
    expect(harness.lines[0]).toMatch(/answer=cancelled$/)
  })
})

describe("confirming a bulk write", () => {
  test("shows the card the host kit asks for on this machine: the count, no host, no reason", async () => {
    const harness = new Harness()
    const asking = harness.confirmation.confirmBulk(
      harness.connectionOf(LOCAL_TARGET, "localhost:8080"),
      CANCEL,
      OPEN_PANEL,
    )
    await harness.answer(() => ({ kind: "bulk", confirmed: true, typedCount: "2" }))

    expect(await asking).toEqual({})
    expect(harness.asked).toEqual([
      {
        id: harness.asked[0]?.id,
        kind: "bulk",
        title: "Cancel 2 instances?",
        facts: ["Engine local · localhost:8080"],
        confirmLabel: "Cancel 2 instances",
        countPrompt: "Type 2 to cancel 2 instances",
        count: 2,
        warning: "Cancelling can't be undone.",
      },
    ])
  })

  test("goes ahead only with the count typed", async () => {
    const harness = new Harness()
    const connection = harness.connectionOf(LOCAL_TARGET, "localhost:8080")

    const wrongCount = harness.confirmation.confirmBulk(connection, CANCEL, OPEN_PANEL)
    await harness.answer(() => ({ kind: "bulk", confirmed: true, typedCount: "3" }))
    const rightCount = harness.confirmation.confirmBulk(connection, CANCEL, OPEN_PANEL)
    await harness.answer(() => ({
      kind: "bulk",
      confirmed: true,
      typedCount: "2",
      reason: " cleanup ",
    }))

    expect(await wrongCount).toBeUndefined()
    expect(await rightCount).toEqual({})
    expect(harness.lines.at(-1)).toMatch(
      /confirmation=typeCount answer=confirmed selected=2 skipped=0 count=2$/,
    )
  })

  test("a remote engine asks for host, count and a reason", async () => {
    const harness = new Harness()
    const connection = harness.connectionOf(REMOTE, "prod-eu.shop.example")

    const noReason = harness.confirmation.confirmBulk(connection, CANCEL, OPEN_PANEL)
    await harness.answer(() => ({
      kind: "bulk",
      confirmed: true,
      typedCount: "2",
      typedHost: "prod-eu.shop.example",
    }))
    const withReason = harness.confirmation.confirmBulk(connection, CANCEL, OPEN_PANEL)
    await harness.answer(() => ({
      kind: "bulk",
      confirmed: true,
      typedCount: "2",
      typedHost: "prod-eu.shop.example",
      reason: "Duplicates from the import",
    }))

    expect(await noReason).toBeUndefined()
    expect(await withReason).toEqual({ reason: "Duplicates from the import" })
    expect(harness.asked[0]).toMatchObject({
      reason: { required: true },
      typeHost: "prod-eu.shop.example",
    })
  })
})
