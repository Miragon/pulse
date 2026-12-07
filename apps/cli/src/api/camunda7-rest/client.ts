/** The Camunda 7 REST API: the engine port over a catalog, shared by the engines that speak it. */

import type { Catalog } from "../../catalog/types.js"
import type { C7EngineAdapter, EngineName } from "../../engine-port/engine-adapter.js"
import { enginePort } from "../../workflow/engine.js"

/** An adapter of `name` with the generated catalog (`src/generated/catalog.json`), dialect c7. */
export function createCamunda7RestClient(name: EngineName, generated: unknown): C7EngineAdapter {
  const catalog = generated as Catalog
  return {
    name,
    dialect: "c7",
    catalog,
    port: (target, client) => enginePort(catalog, target, client),
  }
}
