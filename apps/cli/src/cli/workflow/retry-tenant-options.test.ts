/**
 * `pulse retry --tenant-id` and `--without-tenant-id` from the command line (W2-6 of #689): a retry
 * by key narrows to one process, so the flags reach the engine's reads, and the text form of its dry
 * run names that process before the requests; an instance or an incident lies in its tenant
 * already, and the two flags exclude each other, each a usage error before any request.
 */

import { describe, expect, it } from "vitest"
import { execute, fakeRuntime } from "../../../test/support/fake-runtime.js"
import { fakeServer, json } from "../../../test/support/fake-fetch.js"
import { run } from "../run.js"

function setup() {
  const server = fakeServer()
    .on("GET", "/process-definition", json([{ id: "label-north", key: "label" }]))
    .on("GET", "/incident", json([]))
  const runtime = fakeRuntime({ fetch: server.fetch })
  return { server, cli: (args: readonly string[]) => execute(run, args, runtime) }
}

function errorOf(stderr: string): Record<string, unknown> {
  return (JSON.parse(stderr) as { error: Record<string, unknown> }).error
}

describe("retry --tenant-id and --without-tenant-id", () => {
  it("narrow a retry by key to the key's versions in the tenant, or to those without one", async () => {
    const north = setup()
    const shown = await north.cli([
      "retry",
      "--process-definition-key",
      "label",
      "--tenant-id",
      "pulse-north",
      "--dry-run",
    ])
    const none = setup()
    await none.cli([
      "retry",
      "--process-definition-key",
      "label",
      "--without-tenant-id",
      "--dry-run",
    ])

    expect(JSON.parse(shown.stdout)).toMatchObject({
      plan: { mode: "definition", tenantId: "pulse-north", incidents: 0 },
    })
    expect(north.server.requests.map(({ path, query }) => [path, query.get("tenantIdIn")])).toEqual(
      [
        ["/process-definition", "pulse-north"],
        ["/incident", null],
      ],
    )
    expect(none.server.requests[0]?.query.get("withoutTenantId")).toBe("true")
  })

  it("name the process a dry run's text narrows to before its requests, nothing new without them", async () => {
    const text = async (...flags: readonly string[]) => {
      const server = fakeServer()
        .on("GET", "/process-definition", json([{ id: "label-north", key: "label" }]))
        .on("GET", "/incident", (request) =>
          json([
            {
              id: "i1",
              rootCauseIncidentId: "i1",
              incidentType: "failedJob",
              configuration: "job-1",
              activityId: "render",
              processInstanceId: "pi-1",
              processDefinitionId: request.query.get("processDefinitionId") ?? "label-1",
            },
          ]),
        )
      const runtime = fakeRuntime({ fetch: server.fetch })
      const args = ["retry", "--process-definition-key", "label", ...flags, "--dry-run"]
      const { stdout } = await execute(run, [...args, "-o", "table"], runtime)
      return stdout.split("\n").filter((line) => line.startsWith("#"))
    }

    expect(await text("--tenant-id", "pulse-north")).toEqual([
      "# retry by key label in tenant pulse-north",
      "# set the retries of job job-1 to 1",
    ])
    expect(await text("--without-tenant-id")).toEqual([
      "# retry by key label without a tenant",
      "# set the retries of job job-1 to 1",
    ])
    expect(await text("--yes")).toEqual(["# set the retries of job job-1 to 1"])
  })

  it("refuse an instance or an incident, and each other, before any request", async () => {
    const refused = async (args: readonly string[]) => {
      const { cli, server } = setup()
      const outcome = await cli(["retry", ...args])
      expect(server.requests).toEqual([])
      return outcome
    }

    const instance = await refused(["pi-1", "--tenant-id", "pulse-north"])
    const incident = await refused(["--incident", "i1", "--without-tenant-id"])
    const both = await refused([
      "--process-definition-key",
      "label",
      "--tenant-id",
      "pulse-north",
      "--without-tenant-id",
    ])
    const empty = await refused(["--process-definition-key", "label", "--tenant-id", ""])

    expect([instance, incident, both, empty].map(({ code }) => code)).toEqual([2, 2, 2, 2])
    expect(errorOf(empty.stderr)).toMatchObject({
      message: "--tenant-id needs a tenant id",
      hint: "For the key's versions without a tenant, use --without-tenant-id.",
    })
    expect(errorOf(instance.stderr)).toMatchObject({
      code: "USAGE",
      message: "--tenant-id needs --process-definition-key without an instance or an incident",
    })
    expect(errorOf(incident.stderr)).toMatchObject({
      message:
        "--without-tenant-id needs --process-definition-key without an instance or an incident",
    })
    expect(errorOf(both.stderr)).toMatchObject({
      message: "--tenant-id and --without-tenant-id exclude each other",
    })
  })
})
