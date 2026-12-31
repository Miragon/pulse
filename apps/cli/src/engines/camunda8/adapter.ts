/**
 * A Camunda 8 cluster (flavor camunda8): c8-core's runtime over the CLI's transport of the
 * Orchestration Cluster REST API (src/api/camunda8-rest), one per command run, which reads and
 * never writes. A run is one-shot, so every read of it shares one call of c8-core (`currentCall`):
 * a count it read once (a statistics, a process's versions) serves the run's other reads, and the
 * next run reads anew. It registers the commands of the catalog like every engine, and only the
 * commands whose mark names c8 run on it.
 *
 * A status is c8-core's `ClusterStatus` over the runtime's own reads (`StatusReads`, no floor: the
 * CLI keeps none), the one builder of a cluster's status the MCP server's engine_status applies
 * too, each incident group's message whole, as Camunda 7's status prints it. A named process's
 * open user tasks are c8-core's guard of decision 13 over those reads (`ProcessTasks`, #941), so
 * they say null where engine_status does, the guard's reads paid on every run. Its `--dry-run`
 * runs the same status over a transport that sends nothing (planned.ts).
 *
 * An instance is c8-core's `InstanceSelection` and `ClusterInspection`, which the MCP server's
 * engine_inspect_process_instance applies too, in the CLI's form: every list whole, an incident's
 * message its first line uncut (left out where it is empty), its whole text as lines, as Camunda 7's stacktrace, and a value's
 * JSON read losslessly (values.ts), so its integers print digit for digit.
 */

import {
  C8Runtime,
  ClusterInspection,
  ClusterStatus,
  InstanceSelection,
  Keys,
  StatusReads,
} from "@miragon/pulse-c8-core"
import { InstanceId } from "@miragon/pulse-engine-core"
import { clusterError, wordsOf } from "../../api/camunda8-rest/failures.js"
import { plannedTransport, settled } from "../../api/camunda8-rest/planned.js"
import { clusterTransport } from "../../api/camunda8-rest/transport.js"
import { valueOf } from "../../api/camunda8-rest/values.js"
import type { Catalog } from "../../catalog/types.js"
import type { ClusterInspectAsk, ClusterInspected } from "../../engine-port/cluster-inspection.js"
import type { ClusterStatusAsk, ClusterStatusData } from "../../engine-port/cluster-port.js"
import type { C8EngineAdapter } from "../../engine-port/engine-adapter.js"
import type { HttpRequest } from "../../http/types.js"
import type { Target } from "../../operation/request.js"
import generated from "../../generated/catalog.json" with { type: "json" }
import { compact } from "../../util.js"

/** Lines of an incident's text `--stacktrace` prints at most, as of a Camunda 7 stacktrace. */
const MAX_STACKTRACE_LINES = 200

/** A cluster's status over `runtime`, judged as `ask` says. */
function statusOver(runtime: C8Runtime, ask: ClusterStatusAsk): Promise<ClusterStatusData> {
  const { keys, thresholds, criticalRule, maxGroups } = ask
  return ClusterStatus.read(
    StatusReads.over(runtime),
    { keys, thresholds },
    { criticalRule, maxGroups, cutMessage: (message) => message },
  )
}

/** The instance `selection` names, or the one its filters select, or why they select none. */
async function selectedOver(runtime: C8Runtime, selection: ClusterInspectAsk["selection"]) {
  const { id, businessKey, processDefinitionKey, latest } = selection
  if (id !== undefined) return { kind: "selected", id: InstanceId(id) } as const
  const filters = compact({ businessKey, bpmnProcessId: processDefinitionKey })
  return InstanceSelection.of(runtime, { ...filters, latest })
}

/** The instance `ask` selects over `runtime`, its parts as `ask` says. */
async function inspectOver(runtime: C8Runtime, ask: ClusterInspectAsk): Promise<ClusterInspected> {
  const selected = await selectedOver(runtime, ask.selection)
  if (selected.kind !== "selected") return selected
  const detail = await runtime.getInstanceDetail(selected.id)
  if (detail === undefined) return { kind: "instance-missing", id: selected.id }
  const readJson = (text: string) => ({ value: valueOf(text), changed: false })
  const linesOf = (text: string) => text.trimEnd().split(/\r?\n/).slice(0, MAX_STACKTRACE_LINES)
  const instance = ClusterInspection.of<readonly string[]>(detail, {
    history: ask.history,
    cutMessage: (line) => line || undefined,
    ...(ask.variables ? { variables: { readJson } } : {}),
    ...(ask.stacktrace ? { stacktrace: linesOf } : {}),
  })
  return { kind: "inspected", instance }
}

/** The requests `work` starts over a runtime that sends nothing. */
async function plannedOver(
  target: Target,
  work: (runtime: C8Runtime) => Promise<unknown>,
): Promise<readonly HttpRequest[]> {
  const planned = plannedTransport(target)
  void work(C8Runtime.over(planned.transport, { wordsOf }))
  await settled()
  return planned.requests
}

/** `work`, a read's failure as the CLI's error with its code (failures.ts). */
async function read<Result>(work: () => Promise<Result>): Promise<Result> {
  try {
    return await work()
  } catch (error) {
    throw clusterError(error)
  }
}

export const camunda8: C8EngineAdapter = {
  name: "camunda8",
  dialect: "c8",
  catalog: generated as unknown as Catalog,
  cluster(target, client) {
    const transport = clusterTransport(target, client)
    const run = {}
    const runtime = C8Runtime.over(transport, { wordsOf, currentCall: () => run })
    return {
      versionRequest: transport.request("GET", "/topology"),
      version: () => read(async () => (await runtime.describeEngine()).version),
      status: (ask) => read(() => statusOver(runtime, ask)),
      statusRequests: (ask) => plannedOver(target, (planned) => statusOver(planned, ask)),
      isInstanceKey: (id) => Keys.isKey(id),
      inspect: (ask) => read(() => inspectOver(runtime, ask)),
      inspectRequests: (ask) => plannedOver(target, (planned) => inspectOver(planned, ask)),
    }
  },
}
