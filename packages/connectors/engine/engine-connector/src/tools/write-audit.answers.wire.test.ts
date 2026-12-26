import { describe, expect, it } from "vitest"
import {
  auditedWrites,
  auditLines,
  closing,
  fakeEngine,
  served,
} from "./test-support/audited-writes.js"
import {
  type FakeReply,
  type FakeRoutes,
  registryFor,
  startFakeEngine,
} from "./test-support/fake-engine.js"

/**
 * An engine write answered with an error, as the model reads it and as its audit line says it: an
 * answer that is not the engine's own leaves the outcome unknown, the engine's exception does not.
 */

auditedWrites()

describe("an engine write answered with an error", () => {
  const incident = { id: "inc-1", incidentType: "failedJob", configuration: "job-1" }
  /** Writes straight over the SDK and with the engine contract's meaning, and what they read first. */
  const WRITES: ReadonlyArray<{
    name: string
    args: Record<string, unknown>
    reads: FakeRoutes
    write: string
  }> = [
    {
      name: "engine_set_job_retries",
      args: { jobId: "job-1", retries: 1 },
      reads: {},
      write: "PUT /job/job-1/retries",
    },
    {
      name: "engine_change_variable",
      args: { processInstanceId: "pi-1", variableName: "amount", valueJson: "43" },
      reads: {
        "GET /process-instance/pi-1": { body: { id: "pi-1", ended: false } },
        "GET /process-instance/pi-1/variables/amount": { body: { value: 42, type: "Long" } },
      },
      write: "PUT /process-instance/pi-1/variables/amount",
    },
    {
      name: "engine_retry_incident",
      args: { incidentId: "inc-1" },
      reads: { "GET /incident/inc-1": { body: incident } },
      write: "PUT /job/job-1/retries",
    },
    {
      name: "engine_cancel_process_instance",
      args: { processInstanceId: "pi-1", reason: "The order was withdrawn." },
      reads: { "GET /process-instance": { body: [] } },
      write: "DELETE /process-instance/pi-1",
    },
  ]
  const PAGE = { status: 504, body: "<html>Gateway Time-out</html>", contentType: "text/html" }
  const LOCKED = { type: "OptimisticLockingException", message: "ENGINE-03005 updated by another" }
  const ANSWERS = [
    ["a proxy's 504 page", PAGE, "[504] <html>Gateway Time-out</html>", "may-have-applied"],
    ["an empty 502", { status: 502 }, "[502] empty response body", "may-have-applied"],
    [
      "a proxy's 504 with a reason phrase in ISO-8859-1",
      { ...PAGE, statusText: "D\u00E9lai d\u00E9pass\u00E9" },
      "[504] <html>Gateway Time-out</html>",
      "may-have-applied",
    ],
    [
      "a status above any a Response holds",
      { ...PAGE, status: 609 },
      "[609] <html>Gateway Time-out</html>",
      "may-have-applied",
    ],
    [
      "the engine's own exception",
      { status: 500, body: LOCKED },
      `[500 ${LOCKED.type}] ${LOCKED.message}`,
      "failed",
    ],
  ] as const

  it.each(ANSWERS.flatMap((answer) => WRITES.map((write) => [...answer, write] as const)))(
    "%s: %j reads %s and logs %s for $name",
    async (_what, answer, head, outcome, { name, args, reads, write }) => {
      const engine = await fakeEngine({ ...reads, [write]: answer })
      const result = await served(registryFor(engine))(name, args)
      const [method] = write.split(" ")
      const caveat = ` — the ${method} may still have been applied; check the current state before retrying, and again later while it looks unchanged: the engine may still be working on it`
      expect(result).toMatchObject({
        isError: true,
        content: [{ text: `${head} (engine fake)${outcome === "may-have-applied" ? caveat : ""}` }],
      })
      const sent = engine.requests.map((request) => `${request.method} ${request.path}`)
      expect(sent.filter((request) => request === write)).toHaveLength(1)
      expect(auditLines()).toEqual([
        expect.stringMatching(new RegExp(`^write ${name} ${outcome} ref=N engine="fake" `)),
      ])
    },
  )

  it("done, whatever the reason phrase's encoding, and unknown where its body is not to be read", async () => {
    const write = "PUT /job/job-1/retries"
    const [name, args] = ["engine_set_job_retries", { jobId: "job-1", retries: 1 }]
    const answered = async (answer: FakeReply) => {
      const engine = await fakeEngine({ [write]: answer })
      return served(registryFor(engine))(name, args)
    }

    const done = await answered({ status: 204, statusText: "Pas de donn\u00E9es" })
    expect(done).not.toHaveProperty("isError")
    const form = { status: 200, contentType: "multipart/form-data", body: "no form" }
    const unknown = await answered(form)
    expect(unknown).toHaveProperty("isError", true)
    expect(JSON.stringify(unknown)).toMatch(/no valid JSON.* the PUT may still have been applied;/)
    expect(auditLines()).toEqual([
      expect.stringMatching(/^write engine_set_job_retries done /),
      expect.stringMatching(/^write engine_set_job_retries may-have-applied /),
    ])
  })

  it("says nothing of the kind for a read, a write's own read and a reading POST included", async () => {
    const engine = closing(await startFakeEngine({}, PAGE))
    const call = served(registryFor(engine))
    const text = "[504] <html>Gateway Time-out</html> (engine fake)"
    const failed = { isError: true, content: [{ text }] }
    expect(await call("engine_list_incidents", {})).toMatchObject(failed)
    const plan = { sourceProcessDefinitionId: "a:1:1", targetProcessDefinitionId: "a:2:2" }
    expect(await call("engine_create_migration_plan", plan)).toMatchObject(failed)
    expect(engine.requests.at(-1)?.method).toBe("POST")
    expect(auditLines()).toEqual([])
    expect(await call("engine_retry_incident", { incidentId: "inc-1" })).toMatchObject(failed)
    expect(auditLines()).toEqual([expect.stringMatching(/^write engine_retry_incident failed /)])
  })
})
