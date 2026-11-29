import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"

export const CLUSTER_SETTINGS = JSON.parse(
  readFileSync(new URL("../test/support/cluster-settings.json", import.meta.url), "utf8"),
)

export const C8_UP_PORTS = { rest: 18088, monitoring: 18188, keycloak: 18089 }

const STARTUP_MS = 240_000
const RETRIES = 5
const BUSY = new Set([429, 503])

export function containerTool() {
  const named = process.env.PULSE_CONTAINER_TOOL
  for (const tool of named ? [named] : ["podman", "docker"]) {
    try {
      execFileSync(tool, ["--version"], { stdio: "ignore" })
      return tool
    } catch {
      continue
    }
  }
  throw new Error(
    named
      ? `PULSE_CONTAINER_TOOL names ${named}, which is not installed.`
      : "Neither podman nor docker is installed.",
  )
}

export function container(...args) {
  execFileSync(containerTool(), args, { stdio: "ignore" })
}

export function removeQuietly(...args) {
  try {
    container(...args)
  } catch {
    return
  }
}

export function startContainer({ name, image, environment, options = [], command = [] }) {
  const variables = Object.entries(environment).flatMap(([key, value]) => ["-e", `${key}=${value}`])
  container("run", "-d", "--name", name, ...options, ...variables, image, ...command)
}

export async function waitUntil(check, what, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (!(await check().catch(() => false))) {
    if (Date.now() > deadline) {
      throw new Error(`Timed out waiting for ${what}.`)
    }
    await new Promise((resolve) => setTimeout(resolve, 1000))
  }
}

export async function startCamunda({ name, image, environment, ports, options = [] }) {
  const published = ["-p", `${ports.rest}:8080`, "-p", `${ports.monitoring}:9600`]
  startContainer({ name, image, environment, options: [...options, ...published] })
  await waitUntil(
    async () => (await fetch(`http://localhost:${ports.monitoring}/actuator/health/status`)).ok,
    `${name} to start`,
    STARTUP_MS,
  )
}

function requestInit(method, headers, body) {
  if (body === undefined || body instanceof FormData) {
    return { method, headers, body }
  }
  return {
    method,
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }
}

async function answerOf(endpoint, headers, { method, path, body }) {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`${endpoint}${path}`, requestInit(method, await headers(), body))
    if (!BUSY.has(response.status) || attempt === RETRIES) {
      return response
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 1000))
  }
}

export function clusterCalls(endpoint, headers = () => ({})) {
  const call = async (method, path, body) => {
    const response = await answerOf(endpoint, headers, { method, path, body })
    const text = await response.text()
    if (!response.ok) {
      throw new Error(`${method} ${path}: HTTP ${response.status} ${text}`)
    }
    return text === "" ? undefined : JSON.parse(text)
  }
  return {
    endpoint,
    get: (path) => call("GET", path),
    post: (path, body) => call("POST", path, body),
    put: (path, body) => call("PUT", path, body),
    deploy: (form) => call("POST", "/deployments", form),
  }
}

export async function hasLeader(calls) {
  return JSON.stringify(await calls.get("/topology")).includes('"leader"')
}

export function waitForLeader(calls, what, timeoutMs) {
  return waitUntil(() => hasLeader(calls), what, timeoutMs)
}
