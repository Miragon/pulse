/**
 * The shapes in which the medium Camunda 8 cluster (medium-c8-routes.ts) answers the searches whose
 * body c8-core's client fixes (`RestCamundaClient`): one shape per read, its filter fields with
 * their operators and its order (`SearchBody.shape`). A request in another shape is not answered
 * as asked and fails the call that sends it (`unanswered`), and a shape no counted call sends
 * fails the request-count golden (`unreached`), so each fixed read is counted, the versions of a
 * process whose latest version was deleted as much as the versions of one. The searches whose
 * filter a call composes from its arguments, of instances and of incidents, have no shapes here:
 * the golden holds their filter fields and orders one by one.
 */
export const SEARCH_SHAPES: Readonly<Record<string, readonly string[]>> = {
  "POST /v2/process-definitions/search": [
    // latestDefinitions, latestOf
    "isLatestVersion",
    "isLatestVersion, processDefinitionId $in",
    // versionsOf, versionsOfEach (the versions of processes whose latest version was deleted)
    "processDefinitionId; sort version DESC",
    "processDefinitionId $in; sort version DESC",
    // versionsTagged
    "processDefinitionId, versionTag; sort version DESC",
  ],
  // processStatistics, versionStatistics, elementStatistics
  "POST /v2/process-definitions/statistics/process-instances": ["no filter"],
  "POST /v2/process-definitions/statistics/process-instances-by-version": ["processDefinitionId"],
  "POST /v2/process-definitions/{key}/statistics/element-instances": ["no filter"],
  // elementHistory, activeElements, elementsUpTo
  "POST /v2/element-instances/search": [
    "processInstanceKey; sort startDate DESC, elementInstanceKey DESC",
    "processInstanceKey, state; sort startDate ASC, elementInstanceKey ASC",
    "processInstanceKey; sort elementInstanceKey ASC",
  ],
  // jobsOf, jobsByKey; jobs, the open jobs of the cluster, of a process, in a tenant, and of
  // those without retries alone, each its page and its count; a process's in its tenant or a
  // version's without retries at an element and those that name none, counted (#841 J6); a
  // process's in its tenant or a version's job-worker user tasks at an element, counted (#841 U3);
  // the job-worker user tasks of a process in its tenant, of the cluster and of a key in every
  // tenant, counted (#841 U4)
  "POST /v2/jobs/search": [
    "elementInstanceKey $in, processInstanceKey",
    "jobKey $in",
    "endTime $exists, state $neq; sort retries ASC, jobKey ASC",
    "endTime $exists, retries $lte, state $neq; sort retries ASC, jobKey ASC",
    "endTime $exists, processDefinitionId, state $neq; sort retries ASC, jobKey ASC",
    "endTime $exists, processDefinitionId, retries $lte, state $neq; sort retries ASC, jobKey ASC",
    "endTime $exists, processDefinitionId, state $neq, tenantId; sort retries ASC, jobKey ASC",
    "endTime $exists, processDefinitionId, retries $lte, state $neq, tenantId; sort retries ASC, jobKey ASC",
    "elementId, endTime $exists, processDefinitionId, retries $lte, state $neq, tenantId; sort retries ASC, jobKey ASC",
    "elementId $exists, endTime $exists, processDefinitionId, retries $lte, state $neq, tenantId; sort retries ASC, jobKey ASC",
    "elementId, endTime $exists, processDefinitionKey, retries $lte, state $neq; sort retries ASC, jobKey ASC",
    "elementId $exists, endTime $exists, processDefinitionKey, retries $lte, state $neq; sort retries ASC, jobKey ASC",
    "elementId, endTime $exists, kind, processDefinitionId, state $neq, tenantId, type; sort retries ASC, jobKey ASC",
    "elementId, endTime $exists, kind, processDefinitionKey, state $neq, type; sort retries ASC, jobKey ASC",
    // the open job-worker user tasks of a task list's scope, counted (#841 U6): the whole
    // cluster's, a process's in its tenant, an instance's (a version's at an element as above);
    // a key's in every tenant, counted (#841 U4)
    "endTime $exists, kind, state $neq, type; sort retries ASC, jobKey ASC",
    "endTime $exists, kind, processDefinitionId, state $neq, tenantId, type; sort retries ASC, jobKey ASC",
    "endTime $exists, kind, processInstanceKey, state $neq, type; sort retries ASC, jobKey ASC",
    "endTime $exists, kind, processDefinitionId, state $neq, type; sort retries ASC, jobKey ASC",
  ],
  // userTasks; openTasks, a process's in its tenant or a version's at an element, counted and
  // the oldest (#841 U3), a task list's page and count of the whole cluster, of a process in its
  // tenant, of a version at an element and of an instance (#841 U6), a process's in its tenant
  // counted and its oldest, the cluster's and a key's in every tenant counted (#841 U4);
  // messageSubscriptions, variables; scopeVariables, an instance's own and one of them by its
  // name, read whole (#841 M3)
  "POST /v2/user-tasks/search": [
    "processInstanceKey, state $in",
    "elementId, processDefinitionId, state $in, tenantId; sort creationDate ASC",
    "elementId, processDefinitionKey, state $in; sort creationDate ASC",
    "state $in; sort creationDate ASC",
    "processDefinitionId, state $in, tenantId; sort creationDate ASC",
    "processInstanceKey, state $in; sort creationDate ASC",
    "processDefinitionId, state $in; sort creationDate ASC",
  ],
  "POST /v2/message-subscriptions/search": [
    "messageSubscriptionState $in, processInstanceKey; sort messageSubscriptionKey ASC",
  ],
  "POST /v2/variables/search": ["processInstanceKey $in", "scopeKey"],
  "POST /v2/variables/search?truncateValues=false": ["name, scopeKey"],
}

/** The searches whose filter a call composes: no shapes, their fields and orders one by one. */
export const COMPOSED = ["POST /v2/process-instances/search", "POST /v2/incidents/search"]

/**
 * What the shape of a request of `operation` adds to its record: each shape the operation answers
 * (`answerable`), the request's where it is one of them (`asked`), else the request's as `unread`.
 */
export function shapeOf(operation: string, shape: string) {
  const shapes = SEARCH_SHAPES[operation]
  if (shapes === undefined) return { unread: [], answerable: [], asked: [] }
  const declared = shapes.includes(shape)
  return {
    unread: declared ? [] : [`undeclared shape ${shape}`],
    answerable: shapes.map((each) => `shape ${each}`),
    asked: declared ? [`shape ${shape}`] : [],
  }
}
