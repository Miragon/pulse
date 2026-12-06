/**
 * An engine as pulse sees it: its name, the API dialect it speaks, its command catalog and its
 * port. Types only.
 */

import type { Catalog } from "../catalog/types.js"
import type { Dialect, Flavor } from "../config/types.js"
import type { Client } from "../http/client.js"
import type { Target } from "../operation/request.js"
import type { EnginePort } from "./engine-port.js"

export type EngineName = Flavor

export interface EngineAdapter {
  readonly name: EngineName
  /**
   * The API dialect of its engine, the profile format's for its flavor: a command whose mark does
   * not name it refuses the run (src/cli/dialects.ts).
   */
  readonly dialect: Dialect
  readonly catalog: Catalog
  port(target: Target, client: Client): EnginePort
}
