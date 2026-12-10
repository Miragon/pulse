// @ts-check
import assert from "node:assert/strict"
import { before, describe, it } from "node:test"
import { repoTextFiles } from "./check-package-scripts.mjs"
import {
  CORE,
  HARNESSES,
  REGISTERING,
  WRITE_SETS,
  readRule,
  runByBoth,
  unproven,
} from "./engine-core-admission.mjs"
import { REPO_ROOT } from "./source-scan.mjs"

/**
 * engine-core's admission rule (#694, F30): a port, read model or rule stands in
 * `@miragon/pulse-engine-core` when both dialects answer it with the same meaning, proven by a law
 * of the conformance kit on both; what stands there ahead of that, the table of the package's
 * README lists ("## The admission rule"). This guard holds every name the main entry exports, and
 * each member of `ProcessRuntime`, to exactly one of the two: proven (`PROVEN`, by the topics the
 * kit names its laws by, `definitions:`, `incidents:` …, or where a member's laws share a topic
 * with others the prefix their names alone share, `variables: an instance's own`, each a law of a
 * set every dialect's suites register), or a row of the table, whose last cell names the topics
 * that admit it once both dialects run them. A row whose laws both run fails as admitted; a proof
 * whose laws one dialect runs alone fails as unproven. Which sets a dialect runs is read from its
 * suites (`HARNESSES`, each call of a register method of `REGISTERS` with the whole set: the read,
 * tenant and job sets, each write port's set of its own, `registerIncidentRetryLaws` to
 * `registerInstanceMigrationLaws`, the set a migration and the bulk port hold together,
 * `registerMigrationStopLaws`, or those of `ProcessCommands` through `registerCommandLaws`, #842
 * S2, the cancel of one instance's through `registerInstanceCancellationLaws` alone, #842 S8; a
 * method `REGISTERS` does not name itself, `toString` among them, registers nothing), and laws that hold
 * only for a runtime with an optional pair of members (`OPTIONAL_TOPICS`: the migration plan laws
 * pass without a plan) prove it only where every dialect's runtime declares the pair. What the
 * guard reads, scripts/engine-core-admission.mjs reads, and
 * scripts/engine-core-admission.planted.test.mjs proves that reading over planted suites.
 */

/** Outside the rule: the contract's own, which answers no engine, so no dialect has to. */
const OUTSIDE_THE_RULE = {
  FailingRuntime:
    "the contract's own runtime, which refuses every call with one RuntimeError (the runtime " +
    "view's refused connection); engine-core's test/failing-runtime.test.ts holds it",
}

/** What both dialects answer, by the topics of the laws that prove it on both. */
const PROVEN = {
  BpmnProcessId: ["definitions:", "calls:"],
  DefinitionId: ["versions:", "diagram:"],
  ElementId: ["statistics:", "detail:"],
  IncidentId: ["incidents:"],
  InstanceId: ["instances:", "detail:"],
  JobId: ["jobs:"],
  TaskId: ["tasks:"],
  IsoTimestamp: ["instances:", "incidents:"],
  PageCursor: ["instances:", "incidents:"],
  TenantId: ["tenants:"],
  IncidentCount: ["incidents:"],
  IncidentFilter: ["incidents:", "tenants:"],
  InstanceCount: ["instances:"],
  InstanceFilter: ["instances:", "variables:", "tenants:"],
  JobCount: ["jobs:"],
  JobFilter: ["jobs:", "tenants:"],
  TaskCount: ["tasks:"],
  TaskFilter: ["tasks:", "tenants:"],
  Page: ["instances:", "incidents:"],
  PageRequest: ["instances:", "incidents:"],
  VariableComparison: ["variables:"],
  VariableCondition: ["variables:"],
  VariableConditionKind: ["variables:"],
  CalledInstance: ["detail:"],
  CalledProcess: ["calls:"],
  CallingVersion: ["calls:"],
  DefinitionRef: ["incidents:", "calls:"],
  DefinitionSummary: ["definitions:"],
  ElementStatistics: ["statistics:"],
  EngineInfo: ["engine:"],
  Incident: ["incidents:"],
  IncidentDetails: ["incidents:"],
  IncidentJob: ["incidents:"],
  ElementRun: ["detail:"],
  InstanceDetail: ["detail:"],
  InstanceState: ["instances:"],
  InstanceSummary: ["instances:"],
  JobSummary: ["jobs:"],
  OpenTask: ["tasks:"],
  ValueKind: ["detail:"],
  Variable: ["detail:", "variables:"],
  VersionSummary: ["versions:"],
  WaitState: ["detail:"],
  WaitStateKind: ["detail:"],
  RootCauses: ["incidents:"],
  IncidentCause: ["incidents:", "verdict:", "tenants:"],
  IncidentCauses: ["incidents:", "verdict:", "tenants:"],
  EngineVerdict: ["verdict:"],
  VerdictInput: ["verdict:"],
  VerdictThresholds: ["verdict:"],
  Verdicts: ["verdict:"],
  RuntimeError: ["errors:", "variables:"],
  RuntimeFailure: ["errors:", "variables:"],
  ValueKinds: ["detail:"],
  ProcessTenants: ["tenants:"],
  TenantReads: ["tenants:"],
  TenantVersions: ["tenants:"],
  IncidentRetries: ["incident retries:"],
  VariableChanges: ["variable changes:"],
  VariableChange: ["variable changes:"],
  InstanceCancellations: ["instance cancellations:"],
  "ProcessRuntime.describeEngine": ["engine:"],
  "ProcessRuntime.listDefinitions": ["definitions:"],
  "ProcessRuntime.listVersions": ["versions:"],
  "ProcessRuntime.getDiagramXml": ["diagram:"],
  "ProcessRuntime.getElementStatistics": ["statistics:"],
  "ProcessRuntime.getCalledProcesses": ["calls:"],
  "ProcessRuntime.searchInstances": ["instances:"],
  "ProcessRuntime.countInstances": ["instances:"],
  "ProcessRuntime.refusedVariableConditions": ["variables:"],
  "ProcessRuntime.listVariableNames": ["variables:"],
  "ProcessRuntime.getInstanceDetail": ["detail:"],
  "ProcessRuntime.getInstanceVariables": ["variables: an instance's own"],
  "ProcessRuntime.searchIncidents": ["incidents:"],
  "ProcessRuntime.countIncidents": ["incidents:"],
  "ProcessRuntime.getIncident": ["incidents:"],
  "ProcessRuntime.getIncidentDetails": ["incidents:"],
  "ProcessRuntime.searchJobs": ["jobs:"],
  "ProcessRuntime.countJobs": ["jobs:"],
  "ProcessRuntime.searchOpenTasks": ["tasks:"],
  "ProcessRuntime.countOpenTasks": ["tasks:"],
}

describe("engine-core's admission rule", () => {
  /** @type {ReturnType<typeof readRule>} */
  let rule
  // Read in a hook, never while the suite is built: Node 22, a local run on .nvmrc, prints a
  // throw there as not ok and still exits 0, so it would pass with the README gone (CI runs 24).
  before(() => {
    rule = readRule()
  })

  it("reads the kit, the suites and the table: the read, retry, variable, cancel, tenant and job laws run on both dialects", () => {
    const { exported, members, rows, laws, bothRun } = rule
    assert.ok(exported.length > 40 && members.length > 15 && rows.length > 0)
    assert.deepEqual(
      [...bothRun],
      ["read", "incidentRetries", "variableChanges", "instanceCancellations", "tenant", "job"],
    )
    assert.ok(laws.read.length > 50 && laws.tenant.length > 0 && laws.job.length > 0)
    assert.deepEqual(
      WRITE_SETS.filter((set) => laws[set].length === 0),
      [],
      "a write set holds no law",
    )
  })

  it("classifies each export and each port member once: proven, outside the rule or listed", () => {
    const { exported, members, listed } = rule
    const classified = [
      ...Object.keys(PROVEN),
      ...Object.keys(OUTSIDE_THE_RULE),
      ...listed,
      "ProcessRuntime",
    ]
    const names = [...exported, ...members]
    assert.deepEqual(
      names.filter((name) => !classified.includes(name)),
      [],
      "an export of engine-core that no law proves on both dialects goes into the README's table",
    )
    assert.deepEqual(
      classified.filter((name) => !names.includes(name)),
      [],
      "a classified name engine-core no longer exports",
    )
    assert.deepEqual(
      classified.filter((name, index) => classified.indexOf(name) !== index),
      [],
      "a name classified twice",
    )
  })

  it("proves each proven name by laws both dialects run", () => {
    const { laws, bothRun, runtimes } = rule
    const failures = Object.entries(PROVEN).flatMap(([name, topics]) => {
      const why = unproven(topics, laws, bothRun, runtimes)
      return why === undefined ? [] : [`${name}: ${why}`]
    })
    assert.deepEqual(failures, [])
  })

  it("names in each row of the table the laws that admit it, which one dialect alone runs yet", () => {
    const { rows, laws, bothRun, runtimes } = rule
    for (const { row, topics } of rows) {
      assert.ok(topics.length > 0, `the row names no law that admits it: ${row}`)
      assert.equal(
        topics.every((topic) =>
          Object.values(laws)
            .flat()
            .some((law) => law.startsWith(topic)),
        ),
        true,
        `the row names a topic no law of the kit has: ${row}`,
      )
      assert.equal(
        runByBoth(topics, laws, bothRun, runtimes),
        false,
        `both dialects run the laws of this row: admit it, and move it out of the table: ${row}`,
      )
    }
  })

  it("knows every suite that runs the kit outside engine-core's own tests", () => {
    const known = new Set(Object.values(HARNESSES).flat())
    const unknown = repoTextFiles(REPO_ROOT)
      .filter(({ file }) => /\.[cm]?tsx?$/.test(file) && !file.startsWith(`${CORE}/`))
      .filter(({ file, text }) => REGISTERING.test(text) && !known.has(file))
      .map(({ file }) => file)
    assert.deepEqual(unknown, [], "a new suite runs the kit: name its dialect in HARNESSES")
  })
})
