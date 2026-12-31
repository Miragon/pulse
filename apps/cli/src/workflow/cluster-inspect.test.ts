/**
 * `pulse inspect` on a cluster over the cluster's port: the instance with the next step a cluster
 * serves, what is refused before the port is asked, and the words of each refusal, which name only
 * what helps on a cluster.
 */

import { describe, expect, it } from "vitest"
import { rejected } from "../../test/support/failure.js"
import {
  ENDED_INSTANCE,
  inspectPortOf,
  LABEL,
  ORDER,
  ORDER_INSTANCE,
} from "../../test/support/cluster-inspection.js"
import type { ClusterRefusal } from "../engine-port/cluster-inspection.js"
import { clusterInspect, FOLLOWING_INSPECTION } from "./cluster-inspect.js"
import type { Selection } from "./select.js"

const PARTS = { variables: true, history: false, stacktrace: false, dryRun: false }
const BY_ID: Selection = { id: ORDER, latest: false }

async function refused(refusal: ClusterRefusal, selection: Selection) {
  const { port } = inspectPortOf(refusal)
  const { code, message, details } = await rejected(clusterInspect(port, selection, PARTS))
  return { code, message, hint: details.hint, data: details.data }
}

describe("pulse inspect on a cluster", () => {
  it("prints the instance as the cluster gives it, with no next step while it runs", async () => {
    const { port, asked } = inspectPortOf()
    const result = await clusterInspect(port, BY_ID, PARTS)
    expect(result).toEqual({ kind: "view", view: { ...ORDER_INSTANCE, next: [] } })
    expect(asked).toEqual([
      { selection: BY_ID, variables: true, history: false, stacktrace: false },
    ])
  })

  it.each([
    ["ACTIVE", undefined, []],
    ["SUSPENDED", undefined, []],
    ["COMPLETED", undefined, [`pulse inspect ${ORDER} --history`]],
    ["TERMINATED", undefined, [`pulse inspect ${ORDER} --history`]],
    ["COMPLETED", [], []],
  ] as const)("of an instance %s with timeline %j, next is %j", async (state, timeline, next) => {
    const shown = timeline === undefined ? {} : { timeline }
    const { port } = inspectPortOf({
      kind: "inspected",
      instance: { ...ENDED_INSTANCE, state, ...shown },
    })
    expect(await clusterInspect(port, BY_ID, PARTS)).toMatchObject({ view: { next } })
  })

  it("shows the requests of a --dry-run with a note on those that follow", async () => {
    const { port } = inspectPortOf()
    const result = await clusterInspect(port, BY_ID, { ...PARTS, dryRun: true })
    expect(result).toEqual({
      kind: "dry-run",
      requests: [port.versionRequest],
      notes: [FOLLOWING_INSPECTION],
    })
  })

  it.each([false, true])(
    "refuses an id no cluster gives and a selection of nothing before it asks, dry-run %s",
    async (dryRun) => {
      const { port, asked } = inspectPortOf()
      const uuid = "f81d4fae-7dec-11d0-a765-00a0c91e6bf6"
      const foreign = clusterInspect(port, { id: uuid, latest: false }, { ...PARTS, dryRun })
      const nothing = clusterInspect(port, { latest: true }, { ...PARTS, dryRun })
      expect(await rejected(foreign)).toMatchObject({
        code: "USAGE",
        message: `"${uuid}" is no process instance key of a Camunda 8 cluster`,
        details: { hint: expect.stringContaining("--profile") as unknown },
      })
      expect(await rejected(nothing)).toMatchObject({ code: "USAGE" })
      expect(asked).toEqual([])
    },
  )
})

const candidates = [
  { id: ORDER, key: "pulse-order", version: 2, state: "ACTIVE" },
  { id: LABEL, key: "pulse-label", version: 1, state: "COMPLETED" },
]
const several = { kind: "selection-ambiguous", candidates, more: false } as const
const EXPORTED =
  "A cluster answers as exported: an instance started a moment ago may show on a later run only."

describe("why pulse inspect shows no instance of a cluster", () => {
  it("knows no instance of the id, or none the filters match: NOT_FOUND", async () => {
    expect(await refused({ kind: "instance-missing", id: ORDER }, BY_ID)).toEqual({
      code: "NOT_FOUND",
      message: `The cluster has no process instance ${ORDER}, running or ended`,
      hint: EXPORTED,
      data: undefined,
    })
    const none = { businessKey: "B-1", latest: false }
    expect(await refused({ kind: "selection-not-found" }, none)).toEqual({
      code: "NOT_FOUND",
      message: 'No process instance with business key "B-1"',
      hint: `Check the filters: --process-definition-key takes a BPMN process id. ${EXPORTED}`,
      data: undefined,
    })
  })

  it("names the candidates as ready commands, with the filters and --latest not given", async () => {
    const byKey = { businessKey: "B-1", latest: false, options: ["--history", "-o", "table"] }
    expect(await refused(several, byKey)).toEqual({
      code: "USAGE",
      message: 'Business key "B-1" matches 2 process instances',
      hint: `Choose one: pulse inspect ${ORDER} --history -o table, pulse inspect ${LABEL} --history -o table, or narrow the selection with --process-definition-key <BPMN process id>, or take the most recently started one with --latest.`,
      data: { candidates },
    })
    const byProcess = { processDefinitionKey: "pulse-order", latest: false }
    expect(await refused({ ...several, more: true }, byProcess)).toMatchObject({
      message: 'Process definition key "pulse-order" matches more than 2 process instances',
      hint: `Choose one: pulse inspect ${ORDER}, pulse inspect ${LABEL}, or narrow the selection with --business-key <key>, or take the most recently started one with --latest.`,
    })
  })

  it("says how two filters match, and lists three candidates as commands, all as data", async () => {
    const many = Array.from({ length: 5 }, (_, at) => ({ ...candidates[0], id: String(at) }))
    const both = { businessKey: "B-1", processDefinitionKey: "pulse-order", latest: false }
    const ambiguity = { ...several, candidates: many } as ClusterRefusal
    expect(await refused(ambiguity, both)).toEqual({
      code: "USAGE",
      message:
        'Business key "B-1" and process definition key "pulse-order" match 5 process instances',
      hint: "Choose one: pulse inspect 0, pulse inspect 1, pulse inspect 2, or take the most recently started one with --latest.",
      data: { candidates: many },
    })
  })

  it("says what leaves the selection open, and offers no --latest, which takes the candidate or refuses again", async () => {
    const both = { businessKey: "B-1", processDefinitionKey: "pulse-order", latest: false }
    const one = { ...several, candidates: candidates.slice(0, 1), more: true }
    expect(await refused({ ...one, unsettled: "one-of-more" }, both)).toMatchObject({
      message:
        'Business key "B-1" and process definition key "pulse-order" leave open which process instance: every match read is the one candidate or an instance it called, and the cluster holds more',
      hint: `Choose one: pulse inspect ${ORDER}.`,
    })
    const latest = { businessKey: "B-1", latest: true }
    expect(await refused({ ...one, unsettled: "newest-all-called" }, latest)).toMatchObject({
      message:
        'Business key "B-1" leaves open which process instance: each of the most recently started matches is an instance that another match called',
      hint: `Choose one: pulse inspect ${ORDER}, or narrow the selection with --process-definition-key <BPMN process id>.`,
    })
  })
})
