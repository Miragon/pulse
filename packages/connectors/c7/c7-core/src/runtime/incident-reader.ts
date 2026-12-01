/**
 * An open incident by its id (`getIncident` of the engine contract): `GET /incident/{id}` made the
 * contract's incident as the search makes it (`root-incidents.ts`), so it is the one the search
 * lists. None for an incident the runtime no longer holds (resolved, or gone with its instance), a
 * copy a call activity holds of an incident in a called instance, one outside any process, one of
 * a version the engine does not list, and, without a request, an id no engine assigns.
 */

import type { Incident, IncidentId } from "@miragon/pulse-engine-core"
import type { EnginePort } from "../port.js"
import type { DefinitionReader } from "./definition-reader.js"
import { findIncidentRow } from "./incident-rows.js"
import { incidentWithRowOf, SearchedVersions } from "./root-incidents.js"

/** Reads one open incident by its id over the engine's port. */
export class IncidentReader {
  constructor(
    private readonly port: EnginePort,
    private readonly definitions: DefinitionReader,
  ) {}

  /** The open root incident `incidentId`; undefined where it is none of the contract's. */
  async read(incidentId: IncidentId): Promise<Incident | undefined> {
    const row = await findIncidentRow(this.port, incidentId)
    if (row === undefined) return undefined
    const definitionsById = await new SearchedVersions(this.definitions).of([row])
    return incidentWithRowOf(row, definitionsById)?.incident
  }
}
