import { execFileSync } from "node:child_process"

const PULLS = 4
const PULL_PAUSE_MS = 10_000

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

export function removeContainer(name) {
  execFileSync(containerTool(), ["rm", "-f", name], { stdio: "ignore" })
}

function failureOf(tool, args, error) {
  const flag = args.findIndex((arg) => arg.startsWith("-"))
  const command = [tool, ...args.slice(0, flag === -1 ? args.length : flag)].join(" ")
  const exit = error.status === null ? `signal ${error.signal}` : `exit code ${error.status}`
  const said = String(error.stderr ?? "").trim()
  return new Error(`${command} failed with ${exit}${said === "" ? "." : `: ${said}`}`, {
    cause: error,
  })
}

function container(...args) {
  const tool = containerTool()
  try {
    execFileSync(tool, args, { stdio: ["ignore", "ignore", "pipe"], encoding: "utf8" })
  } catch (error) {
    throw failureOf(tool, args, error)
  }
}

function holds(image) {
  try {
    container("image", "inspect", image)
    return true
  } catch {
    return false
  }
}

async function pullImage(image, { attempts = PULLS, pauseMs = PULL_PAUSE_MS }) {
  if (holds(image)) {
    return
  }
  for (let attempt = 1; ; attempt++) {
    try {
      container("pull", image)
      return
    } catch (error) {
      if (attempt === attempts) {
        throw new Error(`All ${attempts} attempts failed, the last: ${error.message}`, {
          cause: error,
        })
      }
      console.warn(
        `Attempt ${attempt} of ${attempts} failed, the next in ${pauseMs / 1000} s: ${error.message}`,
      )
      await new Promise((resolve) => setTimeout(resolve, pauseMs))
    }
  }
}

export async function startContainer({ name, image, port, environment = {} }, pull = {}) {
  removeContainer(name)
  await pullImage(image, pull)
  const variables = Object.entries(environment).flatMap(([key, value]) => ["-e", `${key}=${value}`])
  container("run", "-d", "--name", name, "-p", `${port}:8080`, ...variables, image)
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
