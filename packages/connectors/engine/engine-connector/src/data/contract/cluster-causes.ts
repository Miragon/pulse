/**
 * A Camunda 8 cluster's top causes for the cockpit overview (#767, slice C2), the counterpart of
 * Camunda 7's failure clusters (health-data.ts): the newest open incidents of the cluster's one
 * scan (cluster-incident-scan.ts), grouped across processes by the contract's cause
 * (`IncidentCauses`: the element, the engine's type word and the mask of the message, B5), the
 * largest first, newest first among equals, the first six. A cluster copies no incident, so every
 * incident is a root incident. A cause counts exactly where the scan holds every open incident;
 * else its scanned share is a lower bound and its count unknown (`incidentCount` null). It names
 * the processes it lies in, a key in one tenant, most-affected first, the first by its latest
 * version's name the cluster lists, and its element by the name its newest incident's version
 * gives (`namesOfVersions`, enrichment). An incident of a version the cluster no longer answers
 * (owner decision 25 of #841) counts in its cause as any other; its version names nothing, so its
 * element and process stand by their ids where it is a cause's newest.
 */

import {
  type DefinitionRef,
  type DefinitionSummary,
  type IncidentCause,
  IncidentCauses,
  type ProcessRuntime,
} from "@miragon/pulse-engine-core"
import type { ScannedIncident } from "../../lib/engine/cluster-judgement.js"
import type { ResolvedContractEngine } from "../../lib/engine/resolve-engine.js"
import type { ClusterProcess, EngineHealthCluster } from "../../view-models.health.js"
import { truncateMessage } from "../../lib/mcp/failure-text.js"
import { elementNameIn, namesOfVersions } from "../definition-info.js"
import { ProcessTally, processIdOf } from "../health-processes.js"
import type { Missed } from "./enrichment.js"

/** The causes the overview shows, as Camunda 7's. */
const MAX_CAUSES = 6

/** One cause and its incidents, newest first. */
interface CauseMembers {
  readonly cause: IncidentCause
  readonly members: ScannedIncident[]
}

/** A version's process: its key, and its tenant only where it has one. */
export function processOfVersion({
  bpmnProcessId,
  tenantId,
}: Pick<DefinitionRef, "bpmnProcessId" | "tenantId">): ClusterProcess {
  return tenantId === null
    ? { processDefinitionKey: bpmnProcessId }
    : { processDefinitionKey: bpmnProcessId, tenantId }
}

/** The incidents of `scanned` (newest first) by cause, the largest first, then the newest. */
function causesOf(scanned: readonly ScannedIncident[]): CauseMembers[] {
  const byCause = new Map<string, CauseMembers>()
  for (const incident of scanned) {
    const cause = IncidentCauses.of(incident)
    const known = byCause.get(cause.key)
    if (known === undefined) byCause.set(cause.key, { cause, members: [incident] })
    else known.members.push(incident)
  }
  // Stable: among equals the cause first met, whose newest incident is the newest, leads.
  return [...byCause.values()].sort((left, right) => right.members.length - left.members.length)
}

/** The latest version's name of each listed process, by its identity (`processIdOf`). */
function latestNamesOf(definitions: readonly DefinitionSummary[]): Map<string, string | null> {
  return new Map(
    definitions.map(({ latest }) => [processIdOf(processOfVersion(latest)), latest.name ?? null]),
  )
}

/** What the causes are read with: the scan, whether it is whole, the cluster's processes. */
export interface CausesInput {
  /** The scan's incidents, newest first, those of versions gone among them (`scannedIncidents`). */
  readonly scanned: readonly ScannedIncident[]
  /** The scan holds every open incident the cluster exported: each cause's count is exact. */
  readonly whole: boolean
  readonly definitions: readonly DefinitionSummary[]
}

/** The top causes of `input` on `engine`, named through `runtime`; a failed name marks `missed`. */
export async function clusterCauses(
  engine: ResolvedContractEngine,
  runtime: ProcessRuntime,
  { scanned, whole, definitions }: CausesInput,
  missed: Missed,
): Promise<EngineHealthCluster[]> {
  const top = causesOf(scanned).slice(0, MAX_CAUSES)
  const names = await namesOfVersions(
    engine,
    runtime,
    top.map(({ members }) => members[0]?.definition.id),
    missed,
  )
  const latest = latestNamesOf(definitions)
  return top.map(({ cause, members }) => {
    const [newest] = members as [ScannedIncident, ...ScannedIncident[]]
    const tally = new ProcessTally()
    for (const member of members) tally.add(processOfVersion(member.definition))
    const processes = tally.processes()
    const primary = processes[0]
    return {
      id: cause.key,
      activityId: cause.elementId,
      activityName: elementNameIn(names, newest.definition.id, cause.elementId),
      incidentType: cause.type,
      messageSignature: cause.signature,
      incidentCount: whole ? members.length : null,
      scannedIncidentCount: members.length,
      processDefinitionKeys: tally.keys(),
      processes,
      processDefinitionName:
        (primary === undefined ? undefined : latest.get(processIdOf(primary))) ??
        newest.definition.name ??
        null,
      representativeMessage: truncateMessage(newest.message),
      representativeIncidentId: newest.id,
      latestIncident: newest.createdAt,
    }
  })
}
