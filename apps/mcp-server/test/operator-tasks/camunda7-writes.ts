import { expect } from "vitest"
import { type Data, type Form, type List, sentOnce } from "./facts.js"
import { businessKeyOf, FAILED_CHARGE, LATEST, PREVIOUS, PROCESS } from "./camunda7-reads.js"
import { onItsPlan, type OperatorTask, type Step } from "./replay.js"

/**
 * The operator tasks that write to Camunda 7 engines (the engines of camunda7-reads.ts): the
 * operations toolset retries a job and an external task, starts an order and hands over a review;
 * the admin toolset retries a process's failed jobs in one batch and migrates a version's running
 * instances, each on its plan (`onItsPlan`, W7 (c) of #842): the first call sends nothing, the
 * second carries the plan's token. Each write's step names what reached the engine, its body as
 * CIB seven reads it.
 */

const IN_REVIEW = businessKeyOf(3)
const FAILED_MAIL = businessKeyOf(9)

/** The batch a step queued, read back: done, with one job per id. */
const batchDone = (engine?: string): Step => ({
  tool: "engine_get_batch",
  args: ({ batchId }) => ({ batchId, ...(engine ? { engine } : {}) }),
  answers: ({ json }, { ids }) => {
    expect(json).toMatchObject({ status: "completed", totalJobs: (ids as string[]).length })
  },
})

const retryOneJob: OperatorTask = {
  id: "camunda7/retry-a-failed-charge",
  asks: `The card of order ${FAILED_CHARGE} works again: retry its charge.`,
  toolset: "operations",
  steps: [
    {
      tool: "engine_inspect_process_instance",
      args: { businessKey: FAILED_CHARGE },
      answers: ({ json }) => {
        const [wait] = (json as { waitingAt: Data[] }).waitingAt
        expect(wait).toMatchObject({ activityId: "charge", kind: "asyncContinuation", retries: 0 })
        return { jobId: wait.jobId }
      },
    },
    {
      tool: "engine_set_job_retries",
      args: ({ jobId }) => ({ jobId, retries: 1 }),
      answers: ({ json, sent }, { jobId }) => {
        expect(json).toMatchObject({ success: true, jobId })
        expect(sentOnce(sent, "PUT /job/{id}/retries").body).toEqual({ retries: 1 })
      },
    },
  ],
}

const retryAllFailedJobs: OperatorTask = {
  id: "camunda7/retry-all-failed-jobs",
  asks: "Retry all failed jobs of process-04 on prod-2.",
  toolset: "admin",
  steps: [
    {
      tool: "engine_list_jobs",
      args: {
        engine: "prod-2",
        processDefinitionKey: "process-04",
        noRetriesLeft: true,
        maxResults: 100,
      },
      answers: ({ json }) => {
        const { items, totalCount, hasMore } = json as List
        expect({ listed: items.length, hasMore }).toEqual({ listed: totalCount, hasMore: false })
        expect(items.every(({ retries }) => retries === 0)).toBe(true)
        return { ids: items.map(({ id }) => id) }
      },
    },
    ...onItsPlan(
      {
        tool: "engine_set_job_retries_batch",
        args: ({ ids }) => ({ engine: "prod-2", jobIds: ids, retries: 1 }),
        answers: ({ json, sent }, { ids }) => {
          expect(json).toMatchObject({ status: "queued", jobCount: (ids as string[]).length })
          expect(sentOnce(sent, "POST /job/retries")).toMatchObject({
            engine: "prod-2",
            body: { jobIds: ids, retries: 1 },
          })
          return { batchId: (json as Data).batchId }
        },
      },
      ["POST /job/retries"],
    ),
    batchDone("prod-2"),
  ],
}

const migrateVersion: OperatorTask = {
  id: "camunda7/migrate-a-version",
  asks: `Migrate every running instance of ${PROCESS} v${PREVIOUS.version} to v${LATEST.version}.`,
  toolset: "admin",
  steps: [
    {
      tool: "engine_create_migration_plan",
      args: { sourceProcessDefinitionId: PREVIOUS.id, targetProcessDefinitionId: LATEST.id },
      answers: ({ json }) => {
        const { instructions } = json as { instructions: Data[] }
        expect(instructions.map(({ sourceActivityIds }) => sourceActivityIds)).toContainEqual([
          "review",
        ])
        return { instructions }
      },
    },
    {
      tool: "engine_get_screen",
      args: { screen: "instances", processDefinitionId: PREVIOUS.id, scope: "running" },
      answers: ({ json }) => {
        const { rows, next, counts } = (json as Form<{ rows: Data[]; next: unknown; counts: Data }>)
          .data
        expect({ next, rows: rows.length }).toEqual({ next: null, rows: counts.running })
        return { ids: rows.map(({ id }) => id) }
      },
    },
    ...onItsPlan(
      {
        tool: "engine_migrate_process_instances_async",
        args: ({ ids, instructions }) => ({
          sourceProcessDefinitionId: PREVIOUS.id,
          targetProcessDefinitionId: LATEST.id,
          processInstanceIds: ids,
          instructions,
        }),
        answers: ({ json, sent }, { ids, instructions }) => {
          expect(json).toMatchObject({ status: "queued", instanceCount: (ids as string[]).length })
          // The plan the model passed on is the one the engine migrates by, from the version asked
          // to the one asked: none generated anew, none turned around.
          expect(sent.map(({ operation }) => operation)).toEqual(["POST /migration/executeAsync"])
          expect(sent[0].body).toMatchObject({
            migrationPlan: {
              sourceProcessDefinitionId: PREVIOUS.id,
              targetProcessDefinitionId: LATEST.id,
              instructions,
            },
            processInstanceIds: ids,
          })
          return { batchId: (json as Data).batchId }
        },
      },
      // The mapping is given, so the write generates none first.
      ["POST /migration/executeAsync"],
    ),
    batchDone(),
  ],
}

const startOrder: OperatorTask = {
  id: "camunda7/start-an-order",
  asks: `Start ${PROCESS} for order ORDER-1001 with an amount of 250.`,
  toolset: "operations",
  steps: [
    {
      tool: "engine_list_process_definitions",
      args: { processDefinitionKey: PROCESS, latestVersion: true },
      answers: ({ json }) => {
        const { items } = json as List
        expect(items.map(({ version }) => version)).toEqual([LATEST.version])
        return { definitionId: items[0].id }
      },
    },
    {
      tool: "engine_start_process_instance",
      args: {
        processDefinitionKey: PROCESS,
        businessKey: "ORDER-1001",
        variables: { amount: { value: 250, type: "Long" } },
      },
      answers: ({ json, sent }, { definitionId }) => {
        expect(json).toMatchObject({ definitionId, businessKey: "ORDER-1001" })
        expect(sentOnce(sent, "POST /process-definition/key/{key}/start").body).toEqual({
          businessKey: "ORDER-1001",
          variables: { amount: { value: 250, type: "Long" } },
        })
      },
    },
  ],
}

const handOverReview: OperatorTask = {
  id: "camunda7/hand-over-a-review",
  asks: `Give the review of order ${IN_REVIEW} to mary.`,
  toolset: "operations",
  steps: [
    {
      tool: "engine_get_screen",
      args: { screen: "find", text: IN_REVIEW },
      answers: ({ json }) => {
        const { hits } = (json as Form<{ hits: Data[] }>).data
        expect(hits).toMatchObject([{ businessKey: IN_REVIEW, state: "running" }])
        return { instance: hits[0].id }
      },
    },
    {
      tool: "engine_list_tasks",
      args: ({ instance }) => ({ processInstanceId: instance }),
      answers: ({ json }) => {
        const { items } = json as List
        expect(items).toMatchObject([{ taskDefinitionKey: "review", assignee: "demo" }])
        return { taskId: items[0].id }
      },
    },
    {
      tool: "engine_set_task_assignee",
      args: ({ taskId }) => ({ taskId, userId: "mary" }),
      answers: ({ json, sent }) => {
        expect(json).toMatchObject({ success: true, userId: "mary" })
        expect(sentOnce(sent, "POST /task/{id}/assignee").body).toEqual({ userId: "mary" })
      },
    },
  ],
}

const resendMail: OperatorTask = {
  id: "camunda7/resend-a-mail",
  asks: `The mail of order ${FAILED_MAIL} never went out: why, and send it again.`,
  toolset: "operations",
  steps: [
    {
      tool: "engine_inspect_process_instance",
      args: { businessKey: FAILED_MAIL },
      answers: ({ json }) => {
        const { waitingAt, incidents } = json as { waitingAt: Data[]; incidents: Data[] }
        expect(waitingAt).toMatchObject([{ kind: "externalTask", topic: "notify-customer" }])
        expect(incidents).toMatchObject([
          { rootCause: "ConnectException: Mail gateway refused the message" },
        ])
        return { externalTaskId: waitingAt[0].externalTaskId }
      },
    },
    {
      tool: "engine_set_external_task_retries",
      args: ({ externalTaskId }) => ({ externalTaskId, retries: 3 }),
      answers: ({ json, sent }) => {
        expect(json).toMatchObject({ success: true, retries: 3 })
        expect(sentOnce(sent, "PUT /external-task/{id}/retries").body).toEqual({ retries: 3 })
      },
    },
  ],
}

export const CAMUNDA_7_WRITES = [
  retryOneJob,
  retryAllFailedJobs,
  migrateVersion,
  startOrder,
  handOverReview,
  resendMail,
]
