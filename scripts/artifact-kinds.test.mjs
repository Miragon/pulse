// @ts-check
import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { goldenNamesOf, kindGoldenFindings, OUTPUT_GOLDENS } from "./artifact-kinds.mjs"
import { LACKS } from "./artifact-shapes.mjs"
import { answerRemedyOf, recordedFindings, repoSide } from "./artifact-tools.mjs"

/**
 * A Claude artifact's answer held to the output golden of its kind (#767, slices A3 and A4):
 * `engine_get_screen` answers in the form of the screen its `screen` names, so a page's instance
 * list is held to the lists' goldens (one version's and the whole engine's, joined), its search
 * to the search's, its incident list to the incident lists' (the whole engine's, one version's and
 * a process's narrowed by its filters, joined, #841 M5), its job list to the job lists' (the whole
 * engine's, a process's and one version's, joined, #841 M6), its task list to the task lists' (the
 * whole engine's, a process's at an element, a version's at an element, one instance's and a
 * cluster's with a lower bound, a part and a row's due and follow-up dates, joined, #841 U6), its
 * cause list to the cause lists' (the whole Camunda 7 engine's, a cause's and a cluster's, joined,
 * #671 S5), each list beside a list of its kind in a named tenant (#941), and its process screen to
 * the tool's own golden, as before; a kind without a golden fails as a tool without one does
 * (KIND_GOLDENS of scripts/artifact-kinds.mjs).
 */

const FILE = "p.json"

/** A screen's answer: its kind, the form's version, the form `data`. */
const form = (screen, data) => ({ screen, formatVersion: 1, data })

/** A process in a named tenant, as a list of it names it. */
const IN_EU = { bpmnProcessId: "p", tenantId: "eu" }

/** A server's side whose goldens are the screen tool's kinds' alone, with no data-keyed map. */
const SIDE = /** @type {ReturnType<typeof repoSide>} */ ({
  goldens: new Map(
    Object.entries({
      engine_get_screen: form("process", { selected: { id: "v" } }),
      "engine_get_screen-instances": form("instances", { definitionId: "v", rows: [{ id: "i" }] }),
      "engine_get_screen-instances-engine": form("instances", {
        rows: [{ id: "i", definition: { id: "v" } }],
      }),
      "engine_get_screen-find": form("find", { hits: [{ id: "i" }], cut: false }),
      "engine_get_screen-incidents": form("incidents", {
        processes: [{ bpmnProcessId: "p", incidents: 1 }],
        rows: [{ id: "n", definition: { id: "v" } }],
      }),
      "engine_get_screen-incidents-version": form("incidents", {
        definitionId: "v",
        processes: null,
        rows: [{ id: "n", definition: { id: "v" } }],
      }),
      "engine_get_screen-incidents-filtered": form("incidents", {
        process: { bpmnProcessId: "p" },
        processes: null,
        rows: [{ id: "n", definition: { id: "v" } }],
      }),
      "engine_get_screen-jobs": form("jobs", {
        scope: {},
        counts: { all: 3, withoutRetries: 2, atLeast: ["all"] },
        rows: [{ id: "j", retriesLeft: 0 }],
      }),
      "engine_get_screen-jobs-process": form("jobs", {
        scope: { bpmnProcessId: "p", tenantId: null },
        rows: [{ id: "j", definition: { id: "v" } }],
      }),
      "engine_get_screen-jobs-version": form("jobs", { scope: { definitionId: "v" }, rows: [] }),
      "engine_get_screen-tasks": form("tasks", {
        scope: {},
        totals: { openTasks: 2 },
        rows: [{ id: "t", createdAt: "c", priority: 50 }],
      }),
      "engine_get_screen-tasks-process": form("tasks", {
        scope: { bpmnProcessId: "p", tenantId: null, elementId: "e" },
        rows: [{ id: "t", definition: { id: "v" }, elementId: "e" }],
      }),
      "engine_get_screen-tasks-version": form("tasks", {
        scope: { definitionId: "v", elementId: "e" },
        rows: [],
      }),
      "engine_get_screen-tasks-instance": form("tasks", { scope: { instanceId: "i" }, rows: [] }),
      "engine_get_screen-tasks-c8": form("tasks", {
        scope: {},
        totals: { openTasks: 10_001, openTasksAtLeast: true },
        rows: [{ id: "t", dueAt: "d", followUpAt: "f" }],
        part: true,
      }),
      "engine_get_screen-causes": form("causes", {
        read: { complete: false },
        groups: [{ key: "k", newest: { version: 1 } }],
        unread: ["outsideAnyProcess"],
      }),
      "engine_get_screen-causes-cause": form("causes", {
        cause: { atElement: { count: 2 }, rows: [{ id: "n", definition: { version: 1 } }] },
      }),
      "engine_get_screen-causes-c8": form("causes", {
        processes: [{ bpmnProcessId: "p", incidents: 10_000, incidentsAtLeast: true }],
      }),
      // A list of each kind in a named tenant: its process and each row's version name it.
      "engine_get_screen-instances-tenant": form("instances", {
        process: IN_EU,
        rows: [{ id: "i", definition: { id: "v", ...IN_EU } }],
      }),
      "engine_get_screen-find-tenant": form("find", {
        hits: [{ id: "i", definition: { id: "v", ...IN_EU } }],
      }),
      "engine_get_screen-incidents-tenant": form("incidents", {
        process: IN_EU,
        rows: [{ id: "n", definition: { id: "v", ...IN_EU } }],
      }),
      "engine_get_screen-jobs-tenant": form("jobs", {
        scope: IN_EU,
        rows: [{ id: "j", definition: { id: "v", ...IN_EU } }],
      }),
      "engine_get_screen-tasks-tenant": form("tasks", {
        scope: IN_EU,
        rows: [{ id: "t", definition: { id: "v", ...IN_EU } }],
      }),
      "engine_get_screen-causes-tenant": form("causes", {
        filter: IN_EU,
        processes: [IN_EU],
        groups: [{ key: "k", tenantId: "eu" }],
      }),
    }),
  ),
  tools: new Map(),
  withoutGolden: {},
  dataMaps: {},
})

/** A recorded call of the screen tool with `args`, its answer the form `data`. */
const call = (args, data) => ({
  tool: "engine_get_screen",
  arguments: args,
  result: { structuredContent: form(args.screen, data) },
})

describe("artifact-tools: an answer held to the golden of its kind", () => {
  it("names a call's goldens by its kind: the tool's own for a process screen", () => {
    const screen = (kind) => goldenNamesOf("engine_get_screen", { screen: kind })
    assert.deepEqual(screen("process"), ["engine_get_screen"])
    assert.deepEqual(screen("find"), ["engine_get_screen-find", "engine_get_screen-find-tenant"])
    assert.deepEqual(screen("instances"), [
      "engine_get_screen-instances",
      "engine_get_screen-instances-engine",
      "engine_get_screen-instances-tenant",
    ])
    assert.deepEqual(screen("incidents"), [
      "engine_get_screen-incidents",
      "engine_get_screen-incidents-version",
      "engine_get_screen-incidents-filtered",
      "engine_get_screen-incidents-tenant",
    ])
    assert.deepEqual(screen("jobs"), [
      "engine_get_screen-jobs",
      "engine_get_screen-jobs-process",
      "engine_get_screen-jobs-version",
      "engine_get_screen-jobs-tenant",
    ])
    assert.deepEqual(screen("tasks"), [
      "engine_get_screen-tasks",
      "engine_get_screen-tasks-process",
      "engine_get_screen-tasks-version",
      "engine_get_screen-tasks-instance",
      "engine_get_screen-tasks-c8",
      "engine_get_screen-tasks-tenant",
    ])
    assert.deepEqual(screen("instance"), [
      "engine_get_screen-instance",
      "engine_get_screen-instance-c8",
    ])
    assert.deepEqual(screen("causes"), [
      "engine_get_screen-causes",
      "engine_get_screen-causes-cause",
      "engine_get_screen-causes-c8",
      "engine_get_screen-causes-tenant",
    ])
    assert.deepEqual(screen("engine"), ["engine_get_screen-engine"])
    assert.deepEqual(goldenNamesOf("engine_status", { screen: "find" }), ["engine_status"])
  })

  it("holds a list to the lists' goldens joined and a search to the search's, never to the process screen's", () => {
    const calls = [
      call({ screen: "instances" }, { definitionId: "v", rows: [{ id: "i" }] }),
      call({ screen: "instances" }, { rows: [{ id: "i", definition: { id: "v" } }] }),
      call({ screen: "find" }, { hits: [{ id: "i" }], cut: true }),
      call({ screen: "process" }, { selected: { id: "v" } }),
      call({ screen: "instances" }, { selected: { id: "v" }, rows: [] }),
      call({ screen: "find" }, { hits: [{ id: 7 }], cut: false }),
      call({ screen: "engine" }, { processes: [] }),
    ]
    const remedy = answerRemedyOf({ file: FILE })
    assert.deepEqual(recordedFindings([{ file: FILE, calls }], SIDE), [
      `${FILE}: engine_get_screen's answer holds data.selected, ${LACKS}; ${remedy}`,
      `${FILE}: engine_get_screen's answer holds data.hits[].id as number, where the output ` +
        `golden holds string; ${remedy}`,
      `${FILE}: engine_get_screen has no output golden (${OUTPUT_GOLDENS}/` +
        "engine_get_screen-engine.json) and WITHOUT_OUTPUT_GOLDEN does not name it, so nothing " +
        "holds its answer to the server's",
    ])
  })

  it("holds in the repo: every golden a kind names is an output golden, and bites without them", () => {
    assert.deepEqual(kindGoldenFindings(repoSide().goldens), [])
    assert.deepEqual(kindGoldenFindings(new Map()), [
      `KIND_GOLDENS names engine_get_screen-instances, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-instances-engine, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-instances-tenant, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-find, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-find-tenant, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-incidents, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-incidents-version, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-incidents-filtered, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-incidents-tenant, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-jobs, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-jobs-process, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-jobs-version, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-jobs-tenant, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-tasks, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-tasks-process, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-tasks-version, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-tasks-instance, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-tasks-c8, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-tasks-tenant, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-instance, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-instance-c8, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-causes, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-causes-cause, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-causes-c8, which ${OUTPUT_GOLDENS} lacks`,
      `KIND_GOLDENS names engine_get_screen-causes-tenant, which ${OUTPUT_GOLDENS} lacks`,
    ])
  })

  it("holds an incident list to the incident lists' goldens joined, never to the instance lists'", () => {
    const calls = [
      call(
        { screen: "incidents" },
        { processes: [{ bpmnProcessId: "p", incidents: 2 }], rows: [] },
      ),
      call({ screen: "incidents" }, { definitionId: "v", processes: null, rows: [] }),
      call(
        { screen: "incidents", processDefinitionKey: "p", incidentType: "failedJob" },
        { process: { bpmnProcessId: "p" }, processes: null, rows: [] },
      ),
      call({ screen: "incidents" }, { process: { bpmnProcessId: 7 }, rows: [] }),
      call({ screen: "incidents" }, { rows: [{ id: "n", definition: { id: 7 } }] }),
      call({ screen: "incidents" }, { counts: { running: 1 }, rows: [] }),
    ]
    const remedy = answerRemedyOf({ file: FILE })
    assert.deepEqual(recordedFindings([{ file: FILE, calls }], SIDE), [
      `${FILE}: engine_get_screen's answer holds data.process.bpmnProcessId as number, where the ` +
        `output golden holds string; ${remedy}`,
      `${FILE}: engine_get_screen's answer holds data.rows[].definition.id as number, where the ` +
        `output golden holds string; ${remedy}`,
      `${FILE}: engine_get_screen's answer holds data.counts, ${LACKS}; ${remedy}`,
    ])
  })

  it("holds a job list to the job lists' goldens joined, a process's scope and a version's among them", () => {
    const calls = [
      call(
        { screen: "jobs", failedOnly: true },
        { scope: {}, rows: [{ id: "j", retriesLeft: 0 }] },
      ),
      call({ screen: "jobs" }, { scope: { bpmnProcessId: "p", tenantId: "eu" }, rows: [] }),
      call({ screen: "jobs" }, { scope: { definitionId: "v" }, counts: { atLeast: ["all"] } }),
      call({ screen: "jobs" }, { scope: {}, rows: [{ id: "j", retriesLeft: "0" }] }),
      call({ screen: "jobs" }, { scope: { elementId: "e" }, rows: [] }),
    ]
    const remedy = answerRemedyOf({ file: FILE })
    assert.deepEqual(recordedFindings([{ file: FILE, calls }], SIDE), [
      `${FILE}: engine_get_screen's answer holds data.rows[].retriesLeft as string, where the ` +
        `output golden holds number; ${remedy}`,
      `${FILE}: engine_get_screen's answer holds data.scope.elementId, ${LACKS}; ${remedy}`,
    ])
  })

  it("holds a task list to the task lists' goldens joined, a process's and a version's scope at an element and an instance's among them", () => {
    const calls = [
      call({ screen: "tasks" }, { scope: {}, rows: [{ id: "t", createdAt: "c" }] }),
      call(
        { screen: "tasks", processDefinitionKey: "p", activityId: "e" },
        { scope: { bpmnProcessId: "p", tenantId: "eu", elementId: "e" }, rows: [] },
      ),
      call(
        { screen: "tasks", processDefinitionId: "v", activityId: "e" },
        { scope: { definitionId: "v", elementId: "e" }, rows: [{ id: "t", dueAt: "d" }] },
      ),
      call({ screen: "tasks" }, { scope: { instanceId: "i" }, totals: { openTasks: 1 } }),
      call({ screen: "tasks" }, { scope: {}, rows: [{ id: "t", priority: "50" }] }),
      call({ screen: "tasks" }, { scope: { assignee: "demo" }, rows: [] }),
    ]
    const remedy = answerRemedyOf({ file: FILE })
    assert.deepEqual(recordedFindings([{ file: FILE, calls }], SIDE), [
      `${FILE}: engine_get_screen's answer holds data.rows[].priority as string, where the ` +
        `output golden holds number; ${remedy}`,
      `${FILE}: engine_get_screen's answer holds data.scope.assignee, ${LACKS}; ${remedy}`,
    ])
  })

  it("holds in the repo a version's task list at an element and a row with its due and follow-up dates, and still refuses a key no golden holds", () => {
    const row = { id: "t", createdAt: "c", dueAt: "d", followUpAt: "f", priority: 50 }
    const calls = [
      call(
        { screen: "tasks", processDefinitionId: "v", activityId: "review" },
        {
          scope: { definitionId: "v", elementId: "review" },
          totals: { openTasks: 1 },
          rows: [row],
        },
      ),
      call({ screen: "tasks" }, { scope: {}, rows: [row] }),
      call({ screen: "tasks" }, { scope: { assignee: "demo" }, rows: [] }),
    ]
    const remedy = answerRemedyOf({ file: FILE })
    assert.deepEqual(recordedFindings([{ file: FILE, calls }], { ...repoSide(), dataMaps: {} }), [
      `${FILE}: engine_get_screen's answer holds data.scope.assignee, ${LACKS}; ${remedy}`,
    ])
  })

  it("holds a cluster's task list, its count a lower bound and its rows a part, to the cluster's golden, in the repo too", () => {
    const data = { scope: {}, totals: { openTasks: 10_001, openTasksAtLeast: true }, part: true }
    const recorded = [{ file: FILE, calls: [call({ screen: "tasks" }, data)] }]
    assert.deepEqual(recordedFindings(recorded, SIDE), [])
    assert.deepEqual(recordedFindings(recorded, { ...repoSide(), dataMaps: {} }), [])
  })

  it("holds in the repo a list of every kind in a named tenant, each row's version naming it, and still refuses a key no golden holds", () => {
    const definition = { id: "v", bpmnProcessId: "p", tenantId: "eu", version: 1 }
    const process = { bpmnProcessId: "p", tenantId: "eu" }
    const keyed = { screen: "instances", processDefinitionKey: "p", tenantId: "eu" }
    const calls = [
      call({ ...keyed, scope: "all" }, { process, rows: [{ id: "i", definition }] }),
      call({ screen: "find", text: "k" }, { hits: [{ id: "i", definition }], cut: false }),
      call({ ...keyed, screen: "incidents" }, { process, rows: [{ id: "n", definition }] }),
      call({ ...keyed, screen: "jobs" }, { scope: process, rows: [{ id: "j", definition }] }),
      call({ ...keyed, screen: "tasks" }, { scope: process, rows: [{ id: "t", definition }] }),
      call(
        { ...keyed, screen: "causes" },
        { filter: process, processes: [process], groups: [{ key: "k", tenantId: "eu" }] },
      ),
      call({ ...keyed, screen: "jobs" }, { scope: process, rows: [{ id: "j", tenant: "eu" }] }),
    ]
    const remedy = answerRemedyOf({ file: FILE })
    assert.deepEqual(recordedFindings([{ file: FILE, calls }], { ...repoSide(), dataMaps: {} }), [
      `${FILE}: engine_get_screen's answer holds data.rows[].tenant, ${LACKS}; ${remedy}`,
    ])
  })

  it("holds a cause list to the cause lists' goldens joined, a cause's rows and a cluster's lower bounds among them", () => {
    const calls = [
      call({ screen: "causes" }, { read: { complete: true }, unread: ["outsideAnyProcess"] }),
      call(
        { screen: "causes", activityId: "e", incidentType: "t", messageSignature: "s" },
        { cause: { atElement: null, rows: [{ id: "n", definition: { version: 2 } }] } },
      ),
      call({ screen: "causes" }, { processes: [{ bpmnProcessId: "p", incidentsAtLeast: true }] }),
      call({ screen: "causes" }, { groups: [{ key: "k", newest: { version: "1" } }] }),
      call({ screen: "causes" }, { cause: { rows: [], total: 3 } }),
    ]
    const remedy = answerRemedyOf({ file: FILE })
    assert.deepEqual(recordedFindings([{ file: FILE, calls }], SIDE), [
      `${FILE}: engine_get_screen's answer holds data.groups[].newest.version as string, where ` +
        `the output golden holds number; ${remedy}`,
      `${FILE}: engine_get_screen's answer holds data.cause.total, ${LACKS}; ${remedy}`,
    ])
  })
})
