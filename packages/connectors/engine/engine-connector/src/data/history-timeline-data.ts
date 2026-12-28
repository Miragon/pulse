/**
 * The history route's first page: an instance's steps by POST in c7-core's history order
 * (`INSTANCE_HISTORY_ORDER`), which the pages after it read alike through
 * engine_query_historic_activity_instances sorted by start, so no page repeats or skips a step;
 * their count, the instance and the steps an open incident marks.
 */

import type { Client } from "@miragon/pulse-c7-client"
import { INSTANCE_HISTORY_ORDER } from "@miragon/pulse-c7-core"
import { MAX_PAGE_SIZE } from "../schemas/index.js"
import {
  getHistoricActivityInstancesCount,
  getHistoricProcessInstances,
  getIncidents,
  queryHistoricActivityInstances,
} from "@miragon/pulse-c7-client/sdk"
import { collectIncidentActivityIds } from "../lib/bpmn/activity-tree.js"
import { enrichment } from "../lib/engine/floor.js"
import type { HistoryTimelineData } from "../view-models.js"
import type { PagingArgs } from "../feed-contracts.js"
import { nameUnnamedDefinitions } from "./definition-info.js"
import { countOf, rowsOf } from "./engine-reads.js"

const INCIDENT_MARKS = 100

/** All three reads are primary: a failed count is never the page length passed off as a total. */
export async function buildHistoryTimelineData(
  client: Client,
  engineId: string,
  args: { processInstanceId: string } & PagingArgs,
): Promise<HistoryTimelineData> {
  const { processInstanceId } = args
  // When the reads began: the bar's "As of".
  const fetchedAt = new Date().toISOString()
  const [activities, totalActivities, instances, incidents] = await Promise.all([
    queryHistoricActivityInstances({
      client,
      query: { firstResult: args.firstResult, maxResults: args.maxResults ?? MAX_PAGE_SIZE },
      body: { processInstanceId, sorting: [...INSTANCE_HISTORY_ORDER] },
    }).then((rows) => rowsOf<HistoryTimelineData["activities"][number]>(rows)),
    getHistoricActivityInstancesCount({ client, query: { processInstanceId } }).then(countOf),
    getHistoricProcessInstances({ client, query: { processInstanceId, maxResults: 1 } }).then(
      (rows) => rowsOf<NonNullable<HistoryTimelineData["processInstance"]>>(rows),
    ),
    // Enrichment: unread, no marks.
    enrichment(
      getIncidents({ client, query: { processInstanceId, maxResults: INCIDENT_MARKS } }).then(
        (rows) => rowsOf<{ activityId?: string | null }>(rows),
      ),
    ),
  ])
  return {
    processInstance: await namedInstance(client, instances[0] ?? null),
    activities,
    totalActivities,
    incidentActivityIds: incidents ? collectIncidentActivityIds(incidents) : null,
    fetchedAt,
    engineId,
  }
}

type HistoricInstance = NonNullable<HistoryTimelineData["processInstance"]>

async function namedInstance(
  client: Client,
  instance: HistoricInstance | null,
): Promise<HistoricInstance | null> {
  if (!instance || instance.processDefinitionName) return instance
  // The engine's row carries the version id the view model leaves out.
  const { processDefinitionId } = instance as { processDefinitionId?: string | null }
  const [definition] = await nameUnnamedDefinitions(client, [
    {
      id: processDefinitionId,
      key: instance.processDefinitionKey,
      name: instance.processDefinitionName,
    },
  ])
  return { ...instance, processDefinitionName: definition.name ?? null }
}
