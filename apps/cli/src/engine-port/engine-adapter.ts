/**
 * An engine as pulse sees it: its name, the API dialect it speaks, the command catalog every
 * engine registers, and its port, by dialect: the workflow commands' port over the catalog for the
 * Camunda 7 REST API, the cluster's port for Camunda 8. Types only.
 */

import type { Catalog } from "../catalog/types.js"
import type { Flavor } from "../config/types.js"
import type { Client } from "../http/client.js"
import type { Target } from "../operation/request.js"
import type { ClusterPort } from "./cluster-port.js"
import type { EnginePort } from "./engine-port.js"

export type EngineName = Flavor

interface AdapterBase {
  readonly name: EngineName
  /**
   * The commands of the CLI, the generated catalog: an engine of either dialect registers them,
   * and a command whose mark does not name its dialect refuses the run (src/cli/dialects.ts).
   */
  readonly catalog: Catalog
}

/** An engine of the Camunda 7 REST API: Operaton, CIB seven, Camunda 7. */
export interface C7EngineAdapter extends AdapterBase {
  readonly dialect: "c7"
  port(target: Target, client: Client): EnginePort
}

/** A Camunda 8 cluster, read through its Orchestration Cluster REST API. */
export interface C8EngineAdapter extends AdapterBase {
  readonly dialect: "c8"
  cluster(target: Target, client: Client): ClusterPort
}

/**
 * The adapter of a run, whose `dialect` is the profile format's for its flavor: the program refuses
 * a command whose mark does not name it before the command's action.
 */
export type EngineAdapter = C7EngineAdapter | C8EngineAdapter
