/**
 * The engine's open incidents as the engine contract's (`Incident` of @miragon/pulse-engine-core),
 * for its search and its read by id: a row as the engine answers it becomes one where it was raised
 * where it stands (no copy a call activity holds of an incident in a called instance,
 * `isRootIncident`), names its element and its instance (an incident outside any process, a failed
 * job of a batch or of the history cleanup, names neither) and a version the engine lists, read by
 * the ids of the versions the rows name, each once per read (`SearchedVersions`), never one call
 * per incident nor the statistics of the whole engine. Its element is the diagram's (a
 * multi-instance body's on the activity it repeats, `elementOfActivity`), its job or external task
 * the one `incidentRecovery` names. The row stays beside it (`IncidentWithRow`) for a surface that
 * words what the contract does not carry: the timestamp as the engine wrote it, the body's own id,
 * the configuration a recovery names.
 */

import {
  type DefinitionRef,
  ElementId,
  type Incident,
  IncidentId,
  InstanceId,
} from "@miragon/pulse-engine-core"
import { elementOfActivity } from "../multi-instance-body.js"
import { isRootIncident } from "../root-incident.js"
import { compact } from "../util.js"
import type { DefinitionReader } from "./definition-reader.js"
import { type IncidentRow, recoveryIdOf } from "./incident-rows.js"
import { timestampOf } from "./timestamps.js"

/** A root incident's row: raised where it stands, at an element of an instance of a version. */
export type RootIncidentRow = IncidentRow & {
  readonly activityId: string
  readonly processInstanceId: string
  readonly processDefinitionId: string
}

/** An incident of the contract and the engine's row it was read from. */
export interface IncidentWithRow {
  readonly incident: Incident
  readonly row: RootIncidentRow
}

/** Whether `row` can be an incident of the contract: a root incident at an element of an instance. */
function isPlaced(row: IncidentRow): row is RootIncidentRow {
  return (
    isRootIncident(row) &&
    row.activityId !== undefined &&
    row.processInstanceId !== undefined &&
    row.processDefinitionId !== undefined
  )
}

/** The version `row` names where it can be an incident of the contract. */
function versionIdOf(row: IncidentRow): string | undefined {
  return isPlaced(row) ? row.processDefinitionId : undefined
}

/**
 * `row` as the contract's incident with its row: none for an incident copied up from a called
 * instance, without its element or instance (one outside any process) or of a version the engine
 * does not list.
 */
export function incidentWithRowOf(
  row: IncidentRow,
  definitionsById: ReadonlyMap<string, DefinitionRef>,
): IncidentWithRow | undefined {
  if (!isPlaced(row)) return undefined
  const definition = definitionsById.get(row.processDefinitionId)
  if (definition === undefined) return undefined
  const jobId = recoveryIdOf(row)
  return {
    incident: {
      id: IncidentId(row.id),
      instanceId: InstanceId(row.processInstanceId),
      definition,
      elementId: ElementId(elementOfActivity(row.activityId)),
      type: row.incidentType,
      message: row.incidentMessage ?? "",
      createdAt: timestampOf(row.incidentTimestamp),
      ...compact({ job: jobId === undefined ? undefined : { id: jobId } }),
    },
    row,
  }
}

/**
 * The versions a read's incidents name, each read once per read, by its id; where the read names
 * the versions it searches (`searched`, one process's), all of them at once with the first rows
 * that name a version, so a page of several versions reads them in one request.
 */
export class SearchedVersions {
  private readonly reads = new Map<string, Promise<DefinitionRef | undefined>>()
  private readonly searched: ReadonlySet<string>

  constructor(
    private readonly definitions: DefinitionReader,
    searched?: readonly string[],
  ) {
    this.searched = new Set(searched)
  }

  /** The versions `rows` name, by their ids: those asked for before kept, the others read at once. */
  async of(rows: readonly IncidentRow[]): Promise<ReadonlyMap<string, DefinitionRef>> {
    const ids = [...new Set(rows.flatMap((row) => versionIdOf(row) ?? []))]
    const unread = this.unread(ids)
    if (unread.length > 0) {
      const read = this.definitions.refsOf(unread)
      for (const id of unread)
        this.reads.set(
          id,
          read.then((refs) => refs.get(id)),
        )
    }
    const named = await Promise.all(ids.map(async (id) => [id, await this.reads.get(id)] as const))
    return new Map(named.flatMap(([id, ref]) => (ref === undefined ? [] : [[id, ref] as const])))
  }

  /** The versions of `ids` and, where a row names any, every searched one: those not read yet. */
  private unread(ids: readonly string[]): readonly string[] {
    const named = ids.length === 0 ? [] : [...ids, ...this.searched]
    return [...new Set(named)].filter((id) => !this.reads.has(id))
  }
}
