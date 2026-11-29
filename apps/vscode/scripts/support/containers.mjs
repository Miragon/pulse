import { execFileSync } from "node:child_process"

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

export function startContainer({ name, image, port, environment = {} }) {
  removeContainer(name)
  const variables = Object.entries(environment).flatMap(([key, value]) => ["-e", `${key}=${value}`])
  execFileSync(
    containerTool(),
    ["run", "-d", "--name", name, "-p", `${port}:8080`, ...variables, image],
    { stdio: "ignore" },
  )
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
