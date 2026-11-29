import { waitUntil } from "@miragon/pulse-c8-adapter/local-cluster"
import { clusterVariables } from "../support/cluster-client.mjs"
import { orderVariables, returnVariables } from "../sandbox/shop-data.mjs"
import { openUserTasks, walkJourneys } from "./journeys.mjs"
import { businessIdOf, plannedCounts, plannedStarts } from "./scenarios.mjs"

const SETTLED_MS = 120_000
const SHOP_PROCESSES = ["order-fulfillment", "shipment", "return-handling"]

const VARIABLES = {
  "order-fulfillment": (index, scenario) => ({
    ...orderVariables(index, scenario.variant),
    orderId: businessIdOf(scenario.process, index),
  }),
  "return-handling": (index) => returnVariables(index),
}

async function deployAll(cluster, deployments) {
  const definitions = new Map()
  for (const [name, file] of deployments) {
    for (const definition of await cluster.deploy(name, file)) {
      const version = `${definition.processDefinitionId}:${definition.processDefinitionVersion}`
      definitions.set(version, definition.processDefinitionKey)
    }
  }
  return definitions
}

function startRequest(definitionKey, { scenario, index, businessId }) {
  return {
    processDefinitionKey: definitionKey,
    ...(businessId === undefined ? {} : { businessId }),
    variables: { ...VARIABLES[scenario.process](index, scenario), ...scenario.variables },
  }
}

async function addLocalVariables(cluster, instanceKey, variables) {
  const [task] = await openUserTasks(cluster, instanceKey, "Activity_CheckOrder")
  await cluster.put(`/element-instances/${task.elementInstanceKey}/variables`, {
    variables,
    local: true,
  })
}

async function startInstance(cluster, definitionKey, start) {
  const { scenario } = start
  const request = startRequest(definitionKey, start)
  const { processInstanceKey } = await cluster.post("/process-instances", {
    ...request,
    variables: clusterVariables(request.variables),
  })
  if (scenario.localVariables !== undefined) {
    await addLocalVariables(cluster, processInstanceKey, scenario.localVariables)
  }
  if (scenario.cancel === true) {
    await cluster.post(`/process-instances/${processInstanceKey}/cancellation`, {})
  }
  return { key: processInstanceKey, variables: request.variables, scenario }
}

async function startScenarios(cluster, definitions, scenarios) {
  const started = []
  for (const start of plannedStarts(scenarios)) {
    const { scenario } = start
    const definitionKey = definitions.get(`${scenario.process}:${scenario.version}`)
    if (definitionKey === undefined) {
      throw new Error(`${scenario.process} v${scenario.version} is not deployed.`)
    }
    started.push(await startInstance(cluster, definitionKey, start))
  }
  return started
}

async function shopCount(cluster, path, filter) {
  const counts = await Promise.all(
    SHOP_PROCESSES.map((processDefinitionId) =>
      cluster.count(path, { ...filter, processDefinitionId }),
    ),
  )
  return counts.reduce((sum, count) => sum + count, 0)
}

export async function shopCounts(cluster) {
  const instances = (state) => shopCount(cluster, "/process-instances/search", { state })
  const [running, completed, terminated, incidents] = await Promise.all([
    instances("ACTIVE"),
    instances("COMPLETED"),
    instances("TERMINATED"),
    shopCount(cluster, "/incidents/search", { state: "ACTIVE" }),
  ])
  return { running, ended: completed + terminated, incidents }
}

export function countsText({ running, ended, incidents }) {
  return `running ${running} · ended ${ended} · open incidents ${incidents}`
}

export async function holdsTheShop(cluster) {
  return (await shopCount(cluster, "/process-definitions/search", {})) > 0
}

async function settledCounts(cluster, name, expected) {
  await waitUntil(
    async () => {
      const { ended, incidents } = await shopCounts(cluster)
      return ended >= expected.ended && incidents >= expected.incidents
    },
    `${countsText(expected)} on ${name}`,
    SETTLED_MS,
  )
  return shopCounts(cluster)
}

export async function seedCluster(cluster, { name, deployments, scenarios }) {
  const definitions = await deployAll(cluster, deployments)
  await walkJourneys(cluster, await startScenarios(cluster, definitions, scenarios))
  const planned = plannedCounts(scenarios)
  const expected = countsText(planned)
  const actual = countsText(await settledCounts(cluster, name, planned))
  if (actual !== expected) {
    throw new Error(`${name} holds ${actual} instead of ${expected}.`)
  }
}
