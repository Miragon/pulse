function orders(version, count, options = {}) {
  return { process: "order-fulfillment", version, count, variant: "regular", ...options }
}

function returns(count, options = {}) {
  return { process: "return-handling", version: 1, count, ...options }
}

const APPROVED = { variables: { approved: true } }
const REJECTED = { variables: { approved: false } }
const ENDS = { ends: true }
const SHIPPING = { shipment: "running" }
const CHECKED = ["check"]
const PAID = ["check", "pay"]
const FULFILLED = ["check", "pay", "pack"]

export const SHOP_DEV_SCENARIOS = [
  orders(3, 117),
  orders(3, 3, {
    charter: "variables",
    variant: "longNotes",
    localVariables: { reviewNote: "Call the customer before approving: the address looks odd." },
  }),
  orders(3, 8, { through: CHECKED, ...APPROVED }),
  orders(3, 4, {
    charter: "expiredCard",
    through: CHECKED,
    variant: "expiredCard",
    incidents: 1,
    ...APPROVED,
  }),
  orders(3, 2, { charter: "retrying", through: CHECKED, variant: "paypalTimeout", ...APPROVED }),
  orders(3, 2, {
    charter: "feelScript",
    through: PAID,
    variant: "legacyCustomer",
    incidents: 1,
    ...APPROVED,
  }),
  orders(3, 5, { charter: "shipping", through: PAID, ...APPROVED, ...SHIPPING }),
  orders(3, 3, {
    charter: "calledIncident",
    through: PAID,
    variant: "overweight",
    incidents: 1,
    ...APPROVED,
    ...SHIPPING,
  }),
  orders(3, 2, { charter: "undecided", through: CHECKED, incidents: 1 }),
  orders(3, 5, { charter: "rejected", through: CHECKED, ...REJECTED, ...ENDS }),
  orders(3, 6, {
    through: FULFILLED,
    variables: { approved: true, pickupWait: "PT1S" },
    ...ENDS,
    shipment: "ended",
  }),
  orders(3, 2, {
    through: CHECKED,
    variables: { approved: true, paymentWindow: "PT1S" },
    ...ENDS,
  }),
  orders(3, 2, { charter: "cancelled", cancel: true, ...ENDS }),
  orders(2, 3),
  orders(2, 2, { through: CHECKED, ...APPROVED }),
  orders(2, 1, {
    charter: "olderVersion",
    through: CHECKED,
    variant: "expiredCard",
    incidents: 1,
    ...APPROVED,
  }),
  orders(1, 2),
  orders(1, 1, { through: CHECKED, ...APPROVED, ...SHIPPING }),
  returns(4, { charter: "returnLabel" }),
  returns(1, { withoutBusinessKey: true }),
  returns(1, { through: ["label", "recall"], ...ENDS }),
  returns(3, { charter: "awaitParcel", through: ["label"] }),
  returns(2, { charter: "inspection", through: ["label", "receive"] }),
  returns(3, { through: ["label", "receive", "inspect"], ...ENDS }),
]

export const SHOP_TEST_SCENARIOS = [
  orders(1, 5),
  orders(1, 2, { through: CHECKED, ...APPROVED }),
  orders(1, 1, { through: CHECKED, variant: "expiredCard", incidents: 1, ...APPROVED }),
  orders(1, 2, { through: CHECKED, ...REJECTED, ...ENDS }),
  returns(1),
]

const BUSINESS_IDS = {
  "order-fulfillment": (index) => `ORD-${10_001 + index}`,
  "return-handling": (index) => `RET-${5_001 + index}`,
}

export function businessIdOf(process, index) {
  return BUSINESS_IDS[process](index)
}

export function plannedStarts(scenarios) {
  const nextIndex = new Map()
  return scenarios.flatMap((scenario) =>
    Array.from({ length: scenario.count }, () => {
      const index = nextIndex.get(scenario.process) ?? 0
      nextIndex.set(scenario.process, index + 1)
      const businessId = scenario.withoutBusinessKey
        ? undefined
        : businessIdOf(scenario.process, index)
      return { scenario, index, businessId }
    }),
  )
}

function countsOf({ count, ends, shipment, incidents = 0 }) {
  const instances = shipment === undefined ? 1 : 2
  const ended = (ends === true ? 1 : 0) + (shipment === "ended" ? 1 : 0)
  return {
    running: (instances - ended) * count,
    ended: ended * count,
    incidents: incidents * count,
  }
}

export function plannedCounts(scenarios) {
  return scenarios.map(countsOf).reduce(
    (sum, counts) => ({
      running: sum.running + counts.running,
      ended: sum.ended + counts.ended,
      incidents: sum.incidents + counts.incidents,
    }),
    { running: 0, ended: 0, incidents: 0 },
  )
}
