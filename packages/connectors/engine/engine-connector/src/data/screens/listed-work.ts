/**
 * What `engine_get_screen`'s lists of open work read, its jobs (job-list-data.ts) and its user
 * tasks (task-list-data.ts) alike (#841, #941): the whole engine's, one version's or a process's
 * across its versions in its tenant (the process its key names where no tenant is asked,
 * `listed-process.ts`), each narrowed to an element and an instance where asked, from the cursor of
 * a later page on. The names are the tool's.
 */

import {
  BpmnProcessId,
  DefinitionId,
  ElementId,
  InstanceId,
  PageCursor,
} from "@miragon/pulse-engine-core"
import type { JobScope, TaskScope } from "@miragon/pulse-screens/builder"
import type { RuntimeEngine } from "../../lib/engine/resolve-engine.js"
import { listedProcessOf } from "./listed-process.js"

/** What a list of open work takes: a version or a process in its tenant, never both. */
export interface ListedWorkRequest {
  readonly processDefinitionId?: string | undefined
  readonly processDefinitionKey?: string | undefined
  readonly tenantId?: string | undefined
  readonly activityId?: string | undefined
  readonly processInstanceId?: string | undefined
  readonly after?: string | undefined
}

/** The scope and the page of open work, as the screens' builders of both lists take them. */
interface ListedWork {
  readonly scope: JobScope & TaskScope
  readonly after?: PageCursor
}

/** The version or the process in its tenant `request` names; none for the whole engine. */
async function processScopeOf(
  engine: RuntimeEngine,
  request: ListedWorkRequest,
): Promise<ListedWork["scope"]> {
  const { processDefinitionId, processDefinitionKey: process, tenantId, after } = request
  if (processDefinitionId !== undefined) return { definitionId: DefinitionId(processDefinitionId) }
  if (process === undefined) return {}
  const listed = await listedProcessOf(engine, { process, tenantId, after })
  return { bpmnProcessId: BpmnProcessId(process), tenantId: listed.tenantId }
}

/** The work `request` lists on `engine`: a process without a version is refused here. */
export async function listedWorkOf(
  engine: RuntimeEngine,
  request: ListedWorkRequest,
): Promise<ListedWork> {
  const { activityId, processInstanceId, after } = request
  return {
    scope: {
      ...(await processScopeOf(engine, request)),
      ...(activityId === undefined ? {} : { elementId: ElementId(activityId) }),
      ...(processInstanceId === undefined ? {} : { instanceId: InstanceId(processInstanceId) }),
    },
    ...(after === undefined ? {} : { after: PageCursor(after) }),
  }
}
