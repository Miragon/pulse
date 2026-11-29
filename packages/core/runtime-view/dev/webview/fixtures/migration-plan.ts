import type {
  MigrationPlanView,
  PlanMappingRow,
  Problem,
} from "../../../src/core/protocol/index.js"
import orderXml from "./order-fulfillment.bpmn"
import { AS_OF, LOCAL_ENGINE } from "./engines.js"

const KINDS: readonly (readonly (readonly [string, string])[])[] = [
  [["Event_OrderReceived", "Order received"]],
  [
    ["Activity_ReserveStock", "Reserve stock"],
    ["Activity_ShipOrder", "Ship order"],
  ],
  [["Activity_CheckCredit", "Check credit"]],
  [["Gateway_CreditOk", "Credit ok?"]],
  [["Activity_ApproveOrder", "Approve order"]],
  [
    ["Event_WaitForPickup", "Wait for pickup"],
    ["Event_PaymentReceived", "Payment received"],
  ],
  [
    ["Event_OrderShipped", "Order shipped"],
    ["Event_OrderRejected", "Order rejected"],
  ],
]

function candidatesOf(elementId: string): PlanMappingRow["candidates"] {
  const kind = KINDS.find((members) => members.some(([id]) => id === elementId)) ?? []
  return kind.map(([id, label]) => ({ elementId: id, label }))
}

function same(elementId: string, label: string, tokens?: number): PlanMappingRow {
  return {
    sourceElementId: elementId,
    sourceLabel: label,
    candidates: candidatesOf(elementId),
    targetElementId: elementId,
    targetLabel: label,
    ...(tokens === undefined ? {} : { tokens }),
  }
}

function unmapped(elementId: string, label: string): PlanMappingRow {
  return { sourceElementId: elementId, sourceLabel: label, candidates: candidatesOf(elementId) }
}

const STARTS_NOTHING = {
  tone: "info",
  title: "Your edits change only this file.",
  detail: "Migrating in the definition panel doesn't use it.",
  actions: [],
} as const

const READS = "Pulse reads v6 and v7 of order-fulfillment on local by their numbers."
const MOVES =
  "A migration moves only the instances you select in the definition panel, at most 1,000 at a time."
const PLAN_FILE = "order-fulfillment-v6-to-v7.migration.json"

const FACTS = [
  READS,
  MOVES,
  "12 instances run on v6, 2 with incident.",
  "Each migrates on its own; failed ones stay on v6.",
  "2 have an incident and keep it; retry them on v7.",
  "Called instances stay on their version.",
  "New or unmapped timers and subscriptions start now.",
  "Migrating can't be undone.",
]

export const MIGRATION_PLAN_VIEW: MigrationPlanView = {
  kind: "migrationPlan",
  engine: LOCAL_ENGINE,
  asOf: AS_OF,
  fileName: PLAN_FILE,
  processName: "Order fulfillment",
  bpmnProcessId: "order-fulfillment",
  source: { definitionId: "order-fulfillment:6:91e0", version: 6, diagramXml: orderXml },
  target: { definitionId: "order-fulfillment:7:4a1c", version: 7, diagramXml: orderXml },
  running: 12,
  withIncident: 2,
  rows: [
    unmapped("Event_OrderReceived", "Order received"),
    same("Activity_ReserveStock", "Reserve stock", 1),
    same("Activity_CheckCredit", "Check credit", 5),
    unmapped("Gateway_CreditOk", "Credit ok?"),
    same("Activity_ApproveOrder", "Approve order", 3),
    same("Event_WaitForPickup", "Wait for pickup"),
    same("Event_PaymentReceived", "Payment received"),
    same("Activity_ShipOrder", "Ship order", 1),
    unmapped("Event_OrderShipped", "Order shipped"),
    unmapped("Event_OrderRejected", "Order rejected"),
  ],
  focused: "Activity_CheckCredit",
  summary: "6 mapped · no problems",
  verdict: {
    fits: true,
    text: "The engine finds no problem in the plan, and every element where instances wait has a mapping in v7.",
  },
  facts: FACTS,
  notices: [STARTS_NOTHING],
}

export const BLOCKED_MIGRATION_PLAN_VIEW: MigrationPlanView = {
  ...MIGRATION_PLAN_VIEW,
  running: 1204,
  withIncident: 7,
  rows: [
    {
      sourceElementId: "Activity_ShipOrder",
      sourceLabel: "Ship order",
      candidates: candidatesOf("Activity_ShipOrder"),
      targetElementId: "Activity_ShipParcel",
      targetLabel: "Activity_ShipParcel",
      refused: "v7 has no element Activity_ShipParcel.",
    },
    {
      ...same("Activity_CheckCredit", "Check credit", 5),
      problem:
        "The boundary event of Check credit has no mapping, so its subscription can't follow.",
    },
    {
      sourceElementId: "Activity_ApproveOrder",
      sourceLabel: "Approve order",
      candidates: candidatesOf("Activity_ApproveOrder"),
      tokens: 3,
      unmappedTokens: true,
    },
    unmapped("Event_OrderReceived", "Order received"),
    same("Activity_ReserveStock", "Reserve stock", 1),
    unmapped("Gateway_CreditOk", "Credit ok?"),
    same("Event_WaitForPickup", "Wait for pickup"),
    same("Event_PaymentReceived", "Payment received"),
    unmapped("Event_OrderShipped", "Order shipped"),
    unmapped("Event_OrderRejected", "Order rejected"),
  ],
  focused: "Activity_ShipOrder",
  summary: "4 mapped · 1 left out · 1 problem",
  verdict: {
    fits: false,
    text: "Pulse left out 1 mapping of the plan that doesn't fit v6 and v7 on local; the engine checked the rest.",
  },
  facts: [
    READS,
    "A migration moves only the instances you select in the definition panel.",
    "1,204 instances run on v6, 7 with incident.",
    "Each migrates on its own; failed ones stay on v6.",
    "7 have an incident and keep it; retry them on v7.",
    "Called instances stay on their version.",
    "New or unmapped timers and subscriptions start now.",
    "Migrating can't be undone.",
  ],
  notices: [
    STARTS_NOTHING,
    {
      tone: "warning",
      title: "More than 1,000 instances run on v6.",
      detail: "The definition panel migrates at most 1,000 at a time.",
      actions: [],
    },
    { tone: "info", title: "v7 is not the latest version (v8).", actions: [] },
    {
      tone: "info",
      title: "Pulse ignores 1 key of the file: title.",
      detail: "An edit here writes the plan without it.",
      actions: [],
    },
  ],
}

export const BROKEN_PLAN_PROBLEM: Problem = {
  title: `Pulse can't read ${PLAN_FILE} as a migration plan.`,
  detail: "The file is not valid JSON.",
  canEditConnection: false,
  file: PLAN_FILE,
}
