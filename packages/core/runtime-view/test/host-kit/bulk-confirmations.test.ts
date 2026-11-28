import { describe, expect, test } from "vitest"
import type { BulkRequest } from "../../src/core/index.js"
import type { EngineTarget } from "../../src/host-kit/connections/engine-target.js"
import type { EnvironmentSettings } from "../../src/host-kit/connections/environment-settings.js"
import { WriteAudit } from "../../src/host-kit/connections/write-audit.js"
import {
  type BulkAsk,
  type BulkReply,
  MAX_REASON_LENGTH,
  WriteConfirmations,
} from "../../src/host-kit/connections/write-confirmations.js"
import { LOCAL_TARGET } from "./support/local-target.js"
import { OPEN_PANEL } from "./support/open-panel.js"

const REMOTE: EngineTarget = {
  ...LOCAL_TARGET,
  name: "prod-eu",
  endpoint: "https://prod-eu.shop.example/engine-rest",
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

const MIGRATE: BulkRequest = {
  ...CANCEL,
  action: "migrateInstances",
  takesReason: false,
  reasonPrompt: "",
  auditFields: { source: "order:1", target: "order:2", mappings: 2, mode: "batch" },
}

function harness(settings: EnvironmentSettings = { user: undefined, workspace: [] }) {
  const lines: string[] = []
  const asked: BulkAsk[] = []
  const replies: (BulkReply | undefined)[] = []
  const confirmations = new WriteConfirmations(
    {
      confirm: () => Promise.reject(new Error("a bulk write asks its own question")),
      confirmBulk: (ask) => {
        asked.push(ask)
        return Promise.resolve(replies.shift())
      },
    },
    new WriteAudit({ info: (line) => lines.push(line) }),
    () => settings,
  )
  return { lines, asked, replies, confirmations }
}

function at(target: EngineTarget, host: string, identity?: string) {
  return {
    target,
    badge: { name: target.name, environment: "local" as const, host },
    ...(identity === undefined ? {} : { identity }),
  }
}

const LOCAL = at(LOCAL_TARGET, "localhost:8080")
const PROD = at(REMOTE, "prod-eu.shop.example")
const ON_PROD = { confirmed: true, typedCount: "2", typedHost: "prod-eu.shop.example" }

describe("confirming a bulk write", () => {
  test("asks for the count on this machine, and neither host nor reason", async () => {
    const { asked, replies, lines, confirmations } = harness()
    replies.push({ confirmed: true, typedCount: "3" }, { confirmed: true, typedCount: "2" })

    expect(await confirmations.confirmBulk(LOCAL, CANCEL, OPEN_PANEL)).toBeUndefined()
    expect(await confirmations.confirmBulk(LOCAL, CANCEL, OPEN_PANEL)).toEqual({})
    expect(asked[0]).toEqual({
      title: "Cancel 2 instances?",
      facts: ["Filter: Running", "Engine local · localhost:8080"],
      confirmLabel: "Cancel 2 instances",
      engine: { name: "local", environment: "local", host: "localhost:8080" },
      countPrompt: "Type 2 to cancel 2 instances",
      count: 2,
      warning: "Cancelling can't be undone.",
    })
    expect(lines.at(-1)).toMatch(
      / confirmation=typeCount answer=confirmed selected=3 skipped=1 count=2$/,
    )
  })

  test("takes an optional reason on an engine marked test, printable and trimmed", async () => {
    const { asked, replies, confirmations } = harness({
      user: undefined,
      workspace: [{ local: "test" }],
    })
    replies.push(
      { confirmed: true, typedCount: "2", reason: "  cleanup‮ after test  " },
      { confirmed: true, typedCount: "2", reason: "   " },
      { confirmed: true, typedCount: "2" },
    )

    expect(await confirmations.confirmBulk(LOCAL, CANCEL, OPEN_PANEL)).toEqual({
      reason: "cleanup  after test",
    })
    expect(await confirmations.confirmBulk(LOCAL, CANCEL, OPEN_PANEL)).toEqual({})
    expect(await confirmations.confirmBulk(LOCAL, CANCEL, OPEN_PANEL)).toEqual({})
    expect(asked[0]?.reason).toEqual({ prompt: "Why?", required: false })
    expect(asked[0]?.typeHost).toBeUndefined()
  })

  test("needs the host and a reason on a remote engine", async () => {
    const { asked, replies, lines, confirmations } = harness()
    replies.push(
      ON_PROD,
      { ...ON_PROD, reason: "​⁠ " },
      { ...ON_PROD, typedHost: "prod-eu", reason: "ticket 4711" },
      { ...ON_PROD, reason: "ticket 4711" },
    )

    expect(await confirmations.confirmBulk(PROD, CANCEL, OPEN_PANEL)).toBeUndefined()
    expect(await confirmations.confirmBulk(PROD, CANCEL, OPEN_PANEL)).toBeUndefined()
    expect(await confirmations.confirmBulk(PROD, CANCEL, OPEN_PANEL)).toBeUndefined()
    expect(await confirmations.confirmBulk(PROD, CANCEL, OPEN_PANEL)).toEqual({
      reason: "ticket 4711",
    })
    expect(asked[0]).toMatchObject({
      typeHost: "prod-eu.shop.example",
      reason: { prompt: "Why?", required: true },
    })
    expect(lines.map((line) => / confirmation=(\S+) answer=(\S+)/.exec(line)?.slice(1))).toEqual([
      ["typeCountHost", "cancelled"],
      ["typeCountHost", "cancelled"],
      ["typeCountHost", "cancelled"],
      ["typeCountHost", "confirmed"],
    ])
  })

  test("refuses a reason longer than the engine takes, whatever the dialog let through", async () => {
    const { replies, confirmations } = harness()
    replies.push(
      { ...ON_PROD, reason: "x".repeat(MAX_REASON_LENGTH + 1) },
      { ...ON_PROD, reason: ` ${"x".repeat(MAX_REASON_LENGTH)} ` },
    )

    expect(await confirmations.confirmBulk(PROD, CANCEL, OPEN_PANEL)).toBeUndefined()
    expect(await confirmations.confirmBulk(PROD, CANCEL, OPEN_PANEL)).toEqual({
      reason: "x".repeat(MAX_REASON_LENGTH),
    })
  })

  test("asks for no reason when the operation sends none, and drops one typed anyway", async () => {
    const { asked, replies, confirmations } = harness()
    replies.push({ ...ON_PROD, reason: "not sent" })

    expect(
      await confirmations.confirmBulk(PROD, { ...CANCEL, takesReason: false }, OPEN_PANEL),
    ).toEqual({})
    expect(asked[0]).not.toHaveProperty("reason")
  })

  test("writes nothing when the dialog is declined or dismissed", async () => {
    const { replies, lines, confirmations } = harness()
    replies.push({ ...ON_PROD, confirmed: false, reason: "ticket" }, undefined)

    expect(await confirmations.confirmBulk(PROD, CANCEL, OPEN_PANEL)).toBeUndefined()
    expect(await confirmations.confirmBulk(PROD, CANCEL, OPEN_PANEL)).toBeUndefined()
    expect(lines.every((line) => line.includes("answer=cancelled"))).toBe(true)
  })

  test("records a migration with its plan facts, the selection and the count", async () => {
    const { asked, replies, lines, confirmations } = harness()
    replies.push({ confirmed: true, typedCount: "2" })

    expect(await confirmations.confirmBulk(LOCAL, MIGRATE, OPEN_PANEL)).toEqual({})
    expect(asked[0]?.facts).toEqual([
      "Filter: Running",
      "No login: the engine doesn't record who migrated.",
      "Engine local · localhost:8080",
    ])
    expect(lines).toEqual([
      "confirm migrateInstances engine=local origin=http://localhost:8080 environment=local confirmation=typeCount answer=confirmed source=order:1 target=order:2 mappings=2 mode=batch selected=3 skipped=1 count=2",
    ])
  })
})

describe("the reason rule a dialog checks as the person types", () => {
  test.each([
    ["", true, "required"],
    ["​ \t", true, "required"],
    ["", false, undefined],
    ["ticket 4711", true, undefined],
    ["x".repeat(MAX_REASON_LENGTH), true, undefined],
    [`${"x".repeat(MAX_REASON_LENGTH)}‮`, false, undefined],
    ["x".repeat(MAX_REASON_LENGTH + 1), false, "too-long"],
  ] as const)("%j, required %s: %s", (typed, required, problem) => {
    expect(WriteConfirmations.reasonProblem(typed, required)).toBe(problem)
  })
})
