import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { bootServer, type BootedServer } from "./boot-server.js"
import { clusterWorld } from "./engine-goldens/c8-cluster-world.js"
import { type FakeC8Cluster, startC8Cluster } from "./engine-goldens/fake-c8-cluster.js"

/**
 * The prompts of a server of Camunda 8 engines alone (#841 M4): since engine_format_incident_issue
 * drafts a cluster's incident, the prompt that drafts through it, `draft_incident_ticket`, registers
 * there too, as it does wherever that tool is (the engine module's plugin.ts), and names no dialect.
 * The real boot (`createApp`) over a camunda8 profile of the client credentials grant, in each
 * toolset; listing the prompts and getting one asks the loopback cluster nothing.
 */

const INCIDENT_KEY = "2251799813685382"

describe.each(["read-only", "operations", "admin"])(
  "a server of Camunda 8 engines alone, %s",
  (toolset) => {
    let c8: FakeC8Cluster
    let server: BootedServer

    beforeAll(async () => {
      c8 = await startC8Cluster(clusterWorld)
      server = await bootServer({
        env: {
          MCP_ACTIVE_MODULES: `engine:${toolset}`,
          ENGINE_BASE_URL: undefined,
          ENGINES_JSON: JSON.stringify({ profiles: { c8: c8.profile("ENGINE_SECRET_C8_CLIENT") } }),
          ENGINE_SECRET_C8_CLIENT: "s3cret-of-the-client",
        },
      })
    })

    afterAll(async () => {
      await server?.close()
      await c8?.close()
    })

    it("lists the prompt draft_incident_ticket beside the tool it drafts through", async () => {
      const { prompts } = await server.client.listPrompts()
      expect(prompts.map(({ name }) => name)).toEqual(["draft_incident_ticket"])
      expect(prompts[0]?.arguments?.map(({ name }) => name)).toEqual(["incidentId"])
      const { tools } = await server.client.listTools()
      expect(tools.map(({ name }) => name)).toContain("engine_format_incident_issue")
      expect(c8.sent()).toEqual([])
    })

    it("asks for a cluster's incident by its key in words of no dialect", async () => {
      const { description, messages } = await server.client.getPrompt({
        name: "draft_incident_ticket",
        arguments: { incidentId: INCIDENT_KEY },
      })
      const [message] = messages
      const text = message?.content.type === "text" ? message.content.text : ""
      expect(text).toContain(`You will draft a ticket for engine incident \`${INCIDENT_KEY}\`.`)
      expect(text).toContain(
        `\`engine_format_incident_issue\` tool with \`incidentId="${INCIDENT_KEY}"\``,
      )
      for (const said of [description ?? "", text]) {
        expect(said).not.toMatch(/Camunda|CIB seven|Operaton/)
      }
      expect(c8.sent()).toEqual([])
    })
  },
)
