/**
 * A Camunda 8 cluster (flavor camunda8): c8-core's runtime over the CLI's transport of the
 * Orchestration Cluster REST API (src/api/camunda8-rest), one per command run, which reads and
 * never writes. A run is one-shot, so the runtime shares no read across calls (no `currentCall`).
 * It registers the commands of the catalog like every engine, and only the commands whose mark
 * names c8 run on it.
 */

import { C8Runtime } from "@miragon/pulse-c8-core"
import { clusterError, wordsOf } from "../../api/camunda8-rest/failures.js"
import { clusterTransport } from "../../api/camunda8-rest/transport.js"
import type { Catalog } from "../../catalog/types.js"
import type { C8EngineAdapter } from "../../engine-port/engine-adapter.js"
import generated from "../../generated/catalog.json" with { type: "json" }

export const camunda8: C8EngineAdapter = {
  name: "camunda8",
  dialect: "c8",
  catalog: generated as unknown as Catalog,
  cluster(target, client) {
    const transport = clusterTransport(target, client)
    const runtime = C8Runtime.over(transport, { wordsOf })
    return {
      versionRequest: transport.request("GET", "/topology"),
      async version() {
        try {
          return (await runtime.describeEngine()).version
        } catch (error) {
          // a read's failure as the CLI's error with its code (failures.ts)
          throw clusterError(error)
        }
      },
    }
  },
}
