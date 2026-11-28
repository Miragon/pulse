import { describe, expect, test } from "vitest"
import type { WriteRequest } from "../../src/core/index.js"
import type { EngineTarget } from "../../src/host-kit/connections/engine-target.js"
import type { EnvironmentSettings } from "../../src/host-kit/connections/environment-settings.js"
import { WriteAudit } from "../../src/host-kit/connections/write-audit.js"
import {
  type BulkAsk,
  type BulkReply,
  type ConfirmationDialogs,
  WriteConfirmations,
  type WriteAsk,
  type WriteReply,
} from "../../src/host-kit/connections/write-confirmations.js"
import { LOCAL_TARGET } from "./support/local-target.js"
import { OPEN_PANEL } from "./support/open-panel.js"

const REMOTE: EngineTarget = {
  ...LOCAL_TARGET,
  name: "prod-eu",
  endpoint: "https://prod-eu.shop.example/engine-rest",
}
const NO_SETTINGS: EnvironmentSettings = { user: undefined, workspace: [] }
const MARKED_TEST: EnvironmentSettings = { user: undefined, workspace: [{ local: "test" }] }

const RETRY: WriteRequest = {
  action: "retryIncident",
  title: "Retry the incident at Charge payment?",
  facts: ["Retries 0 → 1"],
  confirmLabel: "Retry",
}

class RecordingDialogs implements ConfirmationDialogs {
  readonly asked: (WriteAsk | BulkAsk)[] = []
  readonly replies: (WriteReply | BulkReply | undefined)[] = []

  confirm(ask: WriteAsk): Promise<WriteReply | undefined> {
    this.asked.push(ask)
    return Promise.resolve(this.replies.shift())
  }

  confirmBulk(ask: BulkAsk): Promise<BulkReply | undefined> {
    this.asked.push(ask)
    return Promise.resolve(this.replies.shift())
  }
}

function harness(settings: EnvironmentSettings = NO_SETTINGS) {
  const lines: string[] = []
  const dialogs = new RecordingDialogs()
  const confirmations = new WriteConfirmations(
    dialogs,
    new WriteAudit({ info: (line) => lines.push(line) }),
    () => settings,
  )
  return { lines, dialogs, confirmations }
}

function at(target: EngineTarget, host: string, identity?: string) {
  return {
    target,
    badge: { name: target.name, environment: "unclassified" as const, host },
    ...(identity === undefined ? {} : { identity }),
  }
}

const LOCAL = at(LOCAL_TARGET, "localhost:8080")
const PROD = at(REMOTE, "prod-eu.shop.example")

describe("confirming a single write", () => {
  test("goes ahead on a local engine without asking, and records that", async () => {
    const { lines, dialogs, confirmations } = harness()

    expect(await confirmations.confirm(LOCAL, RETRY, OPEN_PANEL)).toBe(true)
    expect(dialogs.asked).toEqual([])
    expect(lines).toEqual([
      "confirm retryIncident engine=local origin=http://localhost:8080 environment=unclassified confirmation=none answer=confirmed",
    ])
  })

  test("asks on an engine marked test and names the engine last", async () => {
    const { lines, dialogs, confirmations } = harness(MARKED_TEST)
    dialogs.replies.push({ confirmed: true })

    expect(await confirmations.confirm(LOCAL, RETRY, OPEN_PANEL)).toBe(true)
    expect(dialogs.asked).toEqual([
      {
        title: RETRY.title,
        facts: ["Retries 0 → 1", "Engine local · localhost:8080"],
        confirmLabel: "Retry",
        engine: { name: "local", environment: "unclassified", host: "localhost:8080" },
      },
    ])
    expect(lines[0]).toMatch(/confirmation=modal answer=confirmed$/)
  })

  test("needs the host typed exactly on a remote engine", async () => {
    const { lines, dialogs, confirmations } = harness()
    dialogs.replies.push(
      { confirmed: true, typedHost: "prod-eu" },
      { confirmed: true },
      { confirmed: true, typedHost: "prod-eu.shop.example" },
    )

    expect(await confirmations.confirm(PROD, RETRY, OPEN_PANEL)).toBe(false)
    expect(await confirmations.confirm(PROD, RETRY, OPEN_PANEL)).toBe(false)
    expect(await confirmations.confirm(PROD, RETRY, OPEN_PANEL)).toBe(true)
    expect(dialogs.asked[0]).toMatchObject({ typeHost: "prod-eu.shop.example" })
    expect(lines.map((line) => line.split(" ").slice(-2).join(" "))).toEqual([
      "confirmation=typeHost answer=cancelled",
      "confirmation=typeHost answer=cancelled",
      "confirmation=typeHost answer=confirmed",
    ])
  })

  test("writes nothing when the dialog is declined or dismissed", async () => {
    const { lines, dialogs, confirmations } = harness(MARKED_TEST)
    dialogs.replies.push({ confirmed: false }, undefined)

    expect(await confirmations.confirm(LOCAL, RETRY, OPEN_PANEL)).toBe(false)
    expect(await confirmations.confirm(LOCAL, RETRY, OPEN_PANEL)).toBe(false)
    expect(lines.every((line) => line.endsWith("answer=cancelled"))).toBe(true)
  })

  test.each([
    [
      "a move without a login",
      "moveToken",
      undefined,
      "No login: the engine records neither who nor why.",
    ],
    ["a move as a signed-in user", "moveToken", "demo", undefined],
    ["a retry without a login", "retryIncident", undefined, undefined],
  ] as const)("%s says what the engine does not record", async (_case, action, identity, says) => {
    const { dialogs, confirmations } = harness()
    dialogs.replies.push({ confirmed: true })

    await confirmations.confirm(
      at(REMOTE, "prod-eu.shop.example", identity),
      {
        ...RETRY,
        action,
      },
      OPEN_PANEL,
    )

    const facts = dialogs.asked[0]?.facts ?? []
    expect(facts.slice(1, -1)).toEqual(says === undefined ? [] : [says])
    expect(facts.at(-1)).toBe(
      `Engine prod-eu · prod-eu.shop.example${identity === undefined ? "" : ` · as ${identity}`}`,
    )
  })

  test("asks in printable text only", async () => {
    const { dialogs, confirmations } = harness()
    dialogs.replies.push({ confirmed: true })

    await confirmations.confirm(
      at({ ...REMOTE, name: "prod‮ue" }, "prod-eu.shop.example"),
      {
        ...RETRY,
        title: "Retry‮?",
        facts: ["Charge\u0007 payment"],
      },
      OPEN_PANEL,
    )

    expect(dialogs.asked[0]).toMatchObject({
      title: "Retry ?",
      facts: ["Charge  payment", "Engine prod ue · prod-eu.shop.example"],
      engine: { name: "prod ue" },
    })
  })
})
