import type { EngineReply } from "../engine-goldens/fake-engines.js"
import { NOW } from "../engine-goldens/goldens.js"
import type { WorldRequest, WorldRoute } from "../engine-goldens/medium-engines.js"
import { orMissing, runningOf } from "../engine-goldens/medium-query.js"
import { mediumRoutes } from "../engine-goldens/medium-routes.js"
import { diagramOf } from "../engine-goldens/medium-rows.js"
import { engineDate, type MediumWorld, type Version } from "../engine-goldens/medium-world.js"

/**
 * The Camunda 7 engine the operator tasks replay against: the medium world of the request-count
 * golden (medium-world.ts), its reads answered by medium-routes.ts, and what an operator's writes
 * and their follow-ups ask of it, answered as CIB seven answers them. The world keeps no state: a
 * write changes nothing a later read sees, and a batch is done the moment it is queued. Every
 * request is recorded with its query and body (`EngineRequest`), so a task names what reached the
 * engine: the retries a write set, the ids a batch took, a date in the engine's format.
 */

/** One request as the world read it: its operation (`PUT /job/{id}/retries`), query and body. */
export interface EngineRequest {
  readonly engine: string
  readonly operation: string
  readonly query: Readonly<Record<string, string>>
  readonly body: Readonly<Record<string, unknown>>
}

const json = (body: unknown): EngineReply => ({ body })

/** A write reads its whole body, and CIB seven answers it with no content. */
function done(request: WorldRequest): EngineReply {
  for (const name of Object.keys(request.body)) request.read.add(name)
  return { status: 204 }
}

/** A batch a write queued over `ids`: its id names its type and size, `batch-set-job-retries-62`. */
function queued(type: string, ids: unknown, request: WorldRequest): EngineReply {
  done(request)
  const totalJobs = (ids as unknown[]).length
  return json({ id: `batch-${type}-${totalJobs}`, type, totalJobs, batchJobsPerSeed: 100 })
}

/** A batch the world queued, done, as the history holds it: its type and size read from its id. */
function historicBatch(id: string): EngineReply {
  const parts = id.split("-")
  const totalJobs = Number(parts.pop())
  const at = engineDate(NOW)
  return json({ id, type: parts.slice(1).join("-"), totalJobs, startTime: at, endTime: at })
}

/** The activities of a version's diagram (medium-rows.ts), each migrated to the same id. */
const ACTIVITY = /<bpmn:(?:userTask|serviceTask|callActivity) id="(\w+)"/g
const instructionsOf = (version: Version) =>
  [...diagramOf(version).matchAll(ACTIVITY)].map(([, id]) => ({
    sourceActivityIds: [id],
    targetActivityIds: [id],
    updateEventTrigger: false,
  }))

/** The writes an operator task sends, and the reads that follow them, by the template they hit. */
function operatorRoutes(world: MediumWorld): WorldRoute[] {
  // A job, user task or external task is `<prefix>-` and its instance's id (medium-rows.ts).
  const instanceOf = (id: string, prefix: string) => runningOf(world, id.slice(prefix.length))
  const write =
    (prefix: string) =>
    (request: WorldRequest, { id }: Readonly<Record<string, string>>) =>
      orMissing(id, instanceOf(id, prefix), () => done(request))
  return [
    { method: "PUT", template: "/job/{id}/retries", answer: write("job-") },
    { method: "POST", template: "/task/{id}/assignee", answer: write("task-") },
    { method: "PUT", template: "/external-task/{id}/retries", answer: write("et-") },
    {
      method: "POST",
      template: "/job/retries",
      answer: (request) => queued("set-job-retries", request.body.jobIds, request),
    },
    {
      method: "POST",
      template: "/migration/executeAsync",
      answer: (request) => queued("instance-migration", request.body.processInstanceIds, request),
    },
    { method: "GET", template: "/history/batch/{id}", answer: (_, { id }) => historicBatch(id) },
    {
      method: "POST",
      template: "/migration/generate",
      answer: (request) => {
        done(request)
        const { sourceProcessDefinitionId: source, targetProcessDefinitionId: target } =
          request.body as Record<string, string>
        return orMissing(source, world.byId.get(source), (version) =>
          json({
            sourceProcessDefinitionId: source,
            targetProcessDefinitionId: target,
            instructions: instructionsOf(version),
            variables: null,
          }),
        )
      },
    },
    {
      method: "POST",
      template: "/process-definition/key/{key}/start",
      answer: (request, { key }) =>
        orMissing(key, world.versionsOf(key)[0], (version) => {
          done(request)
          const { businessKey } = request.body
          return json({ id: "pi-started", definitionId: version.id, businessKey, ended: false })
        }),
    },
    {
      // The server asks for the error details of a failed external task only.
      method: "GET",
      template: "/external-task/{id}/errorDetails",
      answer: (_, { id }) =>
        orMissing(id, instanceOf(id, "et-"), () => ({
          raw: "java.net.ConnectException: Mail gateway refused the message\n\tat Mailer.send",
          contentType: "text/plain",
        })),
    },
  ]
}

/**
 * One engine of the world, every request it reads recorded in `log` under `engine`: the operator
 * routes first, so where both name a template the operator's answer stands.
 */
export function replayRoutes(world: MediumWorld, engine: string, log: EngineRequest[]) {
  return [...operatorRoutes(world), ...mediumRoutes(world)].map((route): WorldRoute => ({
    ...route,
    answer: (request, params) => {
      const { method, template } = route
      const query = Object.fromEntries(request.query)
      log.push({ engine, operation: `${method} ${template}`, query, body: request.body })
      return route.answer(request, params)
    },
  }))
}
