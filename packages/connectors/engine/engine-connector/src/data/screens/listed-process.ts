/**
 * The process a screen's request names by its key and its tenant, in any dialect: a key in one
 * tenant, and where the request names none, the one engine-core's `ProcessTenants` names on every
 * surface (the key's process without a tenant where it has a version without one, else its first
 * tenant by id), with its versions. The process screen reads them, and the model's lists of a
 * process across its versions (`engine_get_screen` kinds `instances` and `incidents`) read the
 * process they list, which the engine's contract filters by its key and its tenant (#767, B7), as
 * does the cockpit's instance list of a cluster (#767, C3). A process the engine has no version of
 * is a refusal no retry changes (`UNKNOWN_PROCESS`), never a list of exact zeros. Which process a
 * list reads costs its versions' reads (on Camunda 7 the engine's definition statistics, on a
 * cluster a versions search, their statistics and an incident count per version in trouble), and
 * where the key has no version without a tenant, the engine's processes, which a list reads on the
 * engine screen's floor (`readEngineProcesses`, which the overview shares), so a list that read them
 * already asks for them no second time. It stands on a floor of its own of 30 s per caller (per
 * engine on a cluster, `screen-floor.ts`), keyed by the key and the tenant asked: a later page of a
 * list reads it again only past that floor, and one that names its tenant never, its first page
 * having listed or refused it. A write on the engine drops it, so a deployment's process is listed
 * at once.
 */

import {
  BpmnProcessId,
  ProcessTenants,
  TenantId,
  type ProcessRuntime,
  type TenantReads,
  type TenantVersions,
} from "@miragon/pulse-engine-core"
import type { ProcessInTenant } from "@miragon/pulse-screens/builder"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { readEngineProcesses } from "./engine-screen-data.js"
import { screenFloor } from "./screen-floor.js"

/** A process by its BPMN process ID and its tenant, none naming the one its key names. */
export interface ProcessRequestData {
  readonly process: string
  readonly tenantId?: string | undefined
}

/**
 * The refusal of a process the engine has no version of: no retry changes it, so a page offers no
 * Try again (its code, which the page reads). A tenant of null asks for the key's process without
 * one (the cockpit's list of the runs in none).
 */
export class UnknownProcessError extends Error {
  readonly code = "UNKNOWN_PROCESS" as const

  constructor(process: string, tenantId: string | null | undefined, engineId: string) {
    const tenant =
      tenantId === undefined
        ? ""
        : tenantId === null
          ? " without a tenant"
          : ` in tenant "${tenantId}"`
    super(`Process "${process}" has no version${tenant} on engine "${engineId}".`)
    this.name = "UnknownProcessError"
  }
}

/**
 * The process `request` names over `reads` with its versions: its tenant's, else the one the key
 * names without a tenant (`ProcessTenants.versionsOf`, the key's process without a tenant where it
 * has a version without one, so a process without a tenant reads as it did).
 */
export async function processOf(
  reads: TenantReads,
  { process, tenantId }: ProcessRequestData,
): Promise<TenantVersions> {
  const bpmnProcessId = BpmnProcessId(process)
  if (tenantId === undefined) return ProcessTenants.versionsOf(reads, bpmnProcessId)
  const tenant = TenantId(tenantId)
  return { tenantId: tenant, versions: await reads.listVersions(bpmnProcessId, tenant) }
}

/**
 * The reads that tell which process a list of a key reads on `engine` over `runtime`: its versions,
 * and the engine's processes on the engine screen's floor, which the list's first page or the
 * overview may have read already.
 */
function listReadsOf(engine: RuntimeEngine, runtime: ProcessRuntime): TenantReads {
  return {
    listVersions: (bpmnProcessId, tenantId) => runtime.listVersions(bpmnProcessId, tenantId),
    listDefinitions: async () => (await readEngineProcesses(engine, { runtime })).definitions,
  }
}

/**
 * The floor of the process a list reads, which a write on the engine drops. It names the process
 * and counts nothing, so a list is no older for it (`ageless`).
 */
const listedFloor = screenFloor<ProcessInTenant>({ dropOnWrite: true, ageless: true })

/** The process `request` names on `engine` over `runtime`, refused where it has none there. */
async function readListedProcess(
  engine: RuntimeEngine,
  runtime: ProcessRuntime,
  request: ProcessRequestData,
): Promise<ProcessInTenant> {
  const { tenantId, versions } = await processOf(listReadsOf(engine, runtime), request)
  if (versions.length === 0) {
    throw new UnknownProcessError(request.process, request.tenantId, engine.engineId)
  }
  return { bpmnProcessId: BpmnProcessId(request.process), tenantId }
}

/**
 * The process a list of `request` reads on `engine` over `runtime`, refused where it has no
 * version, on its floor; a later page that names its tenant reads nothing, since its first page
 * was refused or listed it, and a later page counts nothing.
 */
export function listedProcessOf(
  engine: RuntimeEngine,
  runtime: ProcessRuntime,
  request: ProcessRequestData & { readonly after?: string | undefined },
): Promise<ProcessInTenant> {
  const { process, tenantId, after } = request
  if (after !== undefined && tenantId !== undefined) {
    return Promise.resolve({ bpmnProcessId: BpmnProcessId(process), tenantId: TenantId(tenantId) })
  }
  const named = { process, tenantId }
  return listedFloor(engine, named, () => readListedProcess(engine, runtime, named))
}
