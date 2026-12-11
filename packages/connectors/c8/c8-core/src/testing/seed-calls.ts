import { Tenants } from "../mapping/tenants.js"
import {
  C8_WORLD,
  type C8SeedEngine,
  type C8SeedRequest,
  type C8WorldInstance,
  type C8WorldValue,
} from "./c8-world.js"

interface DeploymentAnswer {
  readonly deployments: readonly {
    readonly processDefinition?: { readonly processDefinitionKey: string }
  }[]
}

interface JobRows {
  readonly items: readonly { readonly elementId?: string | null }[]
}

interface JsonWithRawJsonOfNode22 {
  rawJSON(text: string): unknown
}

export class C8SeedCalls {
  private static readonly BOUNDARY = "pulse-c8-world"

  constructor(private readonly engine: C8SeedEngine) {}

  static plainVariables(
    variables: Readonly<Record<string, C8WorldValue>>,
  ): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(variables).map(([name, value]) => [name, C8SeedCalls.clusterValueOf(value)]),
    )
  }

  async startEach<Instance extends string>(
    definitionId: string,
    instances: readonly C8WorldInstance<Instance>[],
  ): Promise<Record<Instance, string>> {
    const instanceIds: Partial<Record<Instance, string>> = {}
    for (const instance of instances) {
      const started = await this.post<{ readonly processInstanceKey: string }>(
        "/process-instances",
        {
          processDefinitionKey: definitionId,
          tenantId: Tenants.clusterIdOf(null),
          businessId: instance.businessKey,
          variables: C8SeedCalls.plainVariables(instance.variables),
        },
      )
      instanceIds[instance.businessKey] = started.processInstanceKey
    }
    return instanceIds as Record<Instance, string>
  }

  post<Body>(path: string, body: unknown): Promise<Body> {
    return this.json<Body>(path, C8SeedCalls.jsonRequest("POST", body))
  }

  async put(path: string, body: unknown): Promise<void> {
    await this.json(path, C8SeedCalls.jsonRequest("PUT", body))
  }

  async deploy(process: string, diagram: string, tenantId: string): Promise<string> {
    const answer = await this.json<DeploymentAnswer>(
      "/deployments",
      C8SeedCalls.deploymentRequest(process, diagram, tenantId),
    )
    const key = answer.deployments[0]?.processDefinition?.processDefinitionKey
    if (key === undefined) {
      throw new Error(`deploying ${process} created no process definition`)
    }
    return key
  }

  async untilExportedWithElement(what: string, jobKeys: readonly string[]): Promise<void> {
    await this.until(`${what} with their element`, async () => {
      const rows = await this.post<JobRows>("/jobs/search", {
        filter: { jobKey: { $in: jobKeys } },
      })
      const placed = rows.items.filter(({ elementId }) => (elementId ?? "") !== "")
      return placed.length === jobKeys.length ? true : undefined
    })
  }

  async until<Result>(what: string, read: () => Promise<Result | undefined>): Promise<Result> {
    const deadline = this.engine.now() + C8_WORLD.settledWithinMs
    for (;;) {
      const result = await read()
      if (result !== undefined) {
        return result
      }
      if (this.engine.now() > deadline) {
        throw new Error(`the cluster did not show ${what} within ${C8_WORLD.settledWithinMs} ms`)
      }
      await this.engine.wait(C8_WORLD.pollIntervalMs)
    }
  }

  private async json<Body>(path: string, request: C8SeedRequest): Promise<Body> {
    const answer = await this.engine.send(`${this.engine.url}${path}`, request)
    const text = await answer.text()
    if (!answer.ok) {
      throw new Error(`${request.method} ${path}: HTTP ${answer.status} ${text}`)
    }
    return (text === "" ? undefined : JSON.parse(text)) as Body
  }

  private static jsonRequest(method: C8SeedRequest["method"], body: unknown): C8SeedRequest {
    return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
  }

  private static deploymentRequest(
    process: string,
    diagram: string,
    tenantId: string,
  ): C8SeedRequest {
    const boundary = C8SeedCalls.BOUNDARY
    const body = [
      `--${boundary}`,
      `Content-Disposition: form-data; name="resources"; filename="${process}.bpmn"`,
      "Content-Type: application/xml",
      "",
      diagram,
      `--${boundary}`,
      'Content-Disposition: form-data; name="tenantId"',
      "",
      tenantId,
      `--${boundary}--`,
      "",
    ].join("\r\n")
    return {
      method: "POST",
      headers: { "Content-Type": `multipart/form-data; boundary=${boundary}` },
      body,
    }
  }

  private static clusterValueOf(value: C8WorldValue): unknown {
    if (typeof value !== "object" || value === null) {
      return value
    }
    return "long" in value
      ? (JSON as unknown as JsonWithRawJsonOfNode22).rawJSON(value.long)
      : value.date
  }
}
