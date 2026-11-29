import { readFile } from "node:fs/promises"
import { clusterCalls } from "@miragon/pulse-c8-adapter/local-cluster"

function plainValue(value) {
  if (typeof value === "bigint") {
    return JSON.rawJSON(String(value))
  }
  return value instanceof Date ? value.toISOString() : value
}

export function clusterVariables(variables) {
  return Object.fromEntries(
    Object.entries(variables).map(([name, value]) => [name, plainValue(value)]),
  )
}

export function basicLogin({ username, password }) {
  const token = Buffer.from(`${username}:${password}`).toString("base64")
  return { headers: () => Promise.resolve({ Authorization: `Basic ${token}` }) }
}

export function tokenLogin(source) {
  return { headers: async () => ({ Authorization: `Bearer ${await source.token()}` }) }
}

async function deploymentForm(name, file) {
  const form = new FormData()
  const xml = await readFile(file, "utf8")
  form.append("resources", new Blob([xml], { type: "application/xml" }), `${name}.bpmn`)
  return form
}

export function clusterClient(endpoint, login) {
  const calls = clusterCalls(endpoint, login?.headers)
  return {
    ...calls,
    search: async (path, filter, limit = 100) =>
      (await calls.post(path, { filter, page: { limit } })).items,
    count: async (path, filter) =>
      (await calls.post(path, { filter, page: { limit: 1 } })).page.totalItems,
    async deploy(name, file) {
      const { deployments } = await calls.deploy(await deploymentForm(name, file))
      return deployments.map(({ processDefinition }) => processDefinition)
    },
  }
}
