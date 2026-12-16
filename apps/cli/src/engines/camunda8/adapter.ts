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
 */

import { C8Runtime, ClusterStatus, StatusReads } from "@miragon/pulse-c8-core"
import { clusterError, wordsOf } from "../../api/camunda8-rest/failures.js"
import { plannedTransport, settled } from "../../api/camunda8-rest/planned.js"
import { clusterTransport } from "../../api/camunda8-rest/transport.js"
import type { Catalog } from "../../catalog/types.js"
import type { ClusterStatusAsk, ClusterStatusData } from "../../engine-port/cluster-port.js"
import type { C8EngineAdapter } from "../../engine-port/engine-adapter.js"
import generated from "../../generated/catalog.json" with { type: "json" }

/** A cluster's status over `runtime`, judged as `ask` says. */
function statusOver(runtime: C8Runtime, ask: ClusterStatusAsk): Promise<ClusterStatusData> {
  const { keys, thresholds, criticalRule, maxGroups } = ask
  return ClusterStatus.read(
    StatusReads.over(runtime),
    { keys, thresholds },
    { criticalRule, maxGroups, cutMessage: (message) => message },
  )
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
      async statusRequests(ask) {
        const planned = plannedTransport(target)
        void statusOver(C8Runtime.over(planned.transport, { wordsOf }), ask)
        await settled()
        return planned.requests
      },
    }
  },
}
