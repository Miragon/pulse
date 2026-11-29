import { CLUSTER_SETTINGS } from "@miragon/pulse-c8-adapter/local-cluster"
import { SHOP_DEV_SCENARIOS, SHOP_TEST_SCENARIOS } from "./scenarios.mjs"

const PROJECT_MODELS = "sandbox-c8/src/main/resources/bpmn"
const DEPLOYED_MODELS = "scripts/sandbox-c8/deployed"
const SECURITY = "CAMUNDA_SECURITY_"
const INITIALIZATION = `${SECURITY}INITIALIZATION_`
const READ_GRANT = `${INITIALIZATION}AUTHORIZATIONS_0_`
const BASIC = CLUSTER_SETTINGS.security.basic

function settingsOf(environment, keep) {
  return Object.fromEntries(Object.entries(environment).filter(([key]) => keep(key)))
}

function user(index, name) {
  const prefix = `${INITIALIZATION}USERS_${index}_`
  return {
    [`${prefix}USERNAME`]: name,
    [`${prefix}PASSWORD`]: name,
    [`${prefix}NAME`]: name,
    [`${prefix}EMAIL`]: `${name}@example.com`,
  }
}

const DEMO_ADMIN = {
  ...user(0, "demo"),
  [`${INITIALIZATION}DEFAULTROLES_ADMIN_USERS_0`]: "demo",
}

const PULSE_READER = {
  ...user(1, "pulse"),
  ...settingsOf(BASIC, (key) => key.startsWith(READ_GRANT)),
  [`${READ_GRANT}OWNER_ID`]: "pulse",
}

export const SHOP_DEV = {
  name: "shop-dev",
  container: {
    name: "pulse-sandbox-c8-dev",
    image: CLUSTER_SETTINGS.images.camunda.at(-1),
    ports: { rest: 18092, monitoring: 18192 },
    environment: {
      ...CLUSTER_SETTINGS.storage.h2,
      ...CLUSTER_SETTINGS.security.none,
      ...DEMO_ADMIN,
    },
  },
  login: "no login",
  deployments: [
    ["shipment", `${DEPLOYED_MODELS}/shipment.v1.bpmn`],
    ["return-handling", `${PROJECT_MODELS}/return-handling.bpmn`],
    ["order-fulfillment", `${DEPLOYED_MODELS}/order-fulfillment.v1.bpmn`],
    ["order-fulfillment", `${DEPLOYED_MODELS}/order-fulfillment.v2.bpmn`],
    ["order-fulfillment", `${PROJECT_MODELS}/order-fulfillment.bpmn`],
  ],
  scenarios: SHOP_DEV_SCENARIOS,
}

const SHOP_TEST = {
  name: "shop-test",
  container: {
    name: "pulse-sandbox-c8-test",
    image: CLUSTER_SETTINGS.images.camunda.at(-1),
    ports: { rest: 18093, monitoring: 18193 },
    environment: {
      ...CLUSTER_SETTINGS.storage.h2,
      ...settingsOf(BASIC, (key) => !key.startsWith(INITIALIZATION)),
      ...DEMO_ADMIN,
      ...PULSE_READER,
      ...user(2, "nobody"),
    },
  },
  seedLogin: { username: "demo", password: "demo" },
  login: "login pulse / pulse (Set Credentials), nobody / nobody reads nothing",
  deployments: [
    ["shipment", `${DEPLOYED_MODELS}/shipment.v1.bpmn`],
    ["return-handling", `${PROJECT_MODELS}/return-handling.bpmn`],
    ["order-fulfillment", `${PROJECT_MODELS}/order-fulfillment.bpmn`],
  ],
  scenarios: SHOP_TEST_SCENARIOS,
}

export const SANDBOX_CLUSTERS = [SHOP_DEV, SHOP_TEST]

export function originOf(cluster) {
  return `http://localhost:${cluster.container.ports.rest}`
}
