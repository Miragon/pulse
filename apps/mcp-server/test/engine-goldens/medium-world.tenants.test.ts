/**
 * The medium engine (medium-world.ts) deploys every version without a tenant, so the runs of no
 * tenant a read asks for (`withoutTenantId`) are every run: the runtime's and the history's
 * instances read alike with it and without it, and it is read, while a tenant a read names
 * (`tenantIdIn`) stays unread, so a read of one shows it ignored (medium-world.test.ts).
 */

import { describe, expect, it } from "vitest"
import { answerOf } from "./medium-engines.js"
import { mediumRoutes } from "./medium-routes.js"
import { MediumWorld } from "./medium-world.js"

const routes = mediumRoutes(new MediumWorld({ keys: 6 }))

const countOf = (method: string, target: string, body?: object) =>
  answerOf(routes, method, target, body === undefined ? "" : JSON.stringify(body))

describe("the medium engine's runs of no tenant", () => {
  it.each([
    ["GET", "/process-instance/count?processDefinitionKey=process-04", undefined],
    ["GET", "/process-instance/count?withIncident=true&processDefinitionKey=process-04", undefined],
    ["POST", "/history/process-instance/count", { processDefinitionKey: "process-04" }],
    ["POST", "/history/process-instance/count", { unfinished: true }],
  ] as const)("are every run: %s %s %j", (method, target, body) => {
    const every = countOf(method, target, body)
    const tenantOfNone =
      body === undefined
        ? countOf(method, `${target}&withoutTenantId=true`)
        : countOf(method, target, { ...body, withoutTenantId: true })

    expect(tenantOfNone.unread).toEqual([])
    expect(tenantOfNone.reply.body).toEqual(every.reply.body)
    expect((every.reply.body as { count: number }).count).toBeGreaterThan(0)
  })
})
