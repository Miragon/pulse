import { Keys } from "../mapping/keys.js"
import type { CamundaTransport } from "../port/camunda-transport.js"
import type { CamundaClient } from "./camunda-client.js"
import { CamundaSearch, type Enough } from "./camunda-search.js"
import { CamundaViews } from "./camunda-views.js"
import { JsonObject } from "./json-object.js"
import { PastTheCapError } from "./past-the-cap-error.js"
import { Present } from "./present.js"
import type {
  DefinitionView,
  ElementInstanceView,
  ElementStatisticsView,
  IncidentView,
  InstanceView,
  JobRowView,
  JobView,
  MessageSubscriptionView,
  ProcessStatisticsView,
  Rows,
  SearchFilter,
  SearchPage,
  TopologyView,
  UserTaskRowView,
  UserTaskView,
  VariableView,
  VersionStatisticsView,
  Window,
} from "./views.js"

const OPEN_USER_TASKS = ["CREATING", "CREATED", "ASSIGNING", "UPDATING", "COMPLETING", "CANCELING"]
const OPEN_SUBSCRIPTIONS = ["CREATED", "MIGRATED"]

const NEWEST_INSTANCES_FIRST = [
  { field: "startDate", order: "DESC" },
  { field: "processInstanceKey", order: "ASC" },
]
const NEWEST_INCIDENTS_FIRST = [
  { field: "creationTime", order: "DESC" },
  { field: "incidentKey", order: "ASC" },
]
const IN_START_ORDER = [
  { field: "startDate", order: "ASC" },
  { field: "elementInstanceKey", order: "ASC" },
]
const IN_KEY_ORDER = [{ field: "elementInstanceKey", order: "ASC" }]
const NEWEST_ELEMENTS_FIRST = [
  { field: "startDate", order: "DESC" },
  { field: "elementInstanceKey", order: "DESC" },
]
const IN_SUBSCRIPTION_ORDER = [{ field: "messageSubscriptionKey", order: "ASC" }]
const NEWEST_VERSIONS_FIRST = [{ field: "version", order: "DESC" }]
const FEWEST_RETRIES_FIRST = [
  { field: "retries", order: "ASC" },
  { field: "jobKey", order: "ASC" },
]
const OLDEST_TASKS_FIRST = [{ field: "creationDate", order: "ASC" }]
const DEFINITIONS = "/process-definitions/search"
const LATEST = { filter: { isLatestVersion: true } }
const PROCESS_STATISTICS = {
  path: "/process-definitions/statistics/process-instances",
  what: "processes with running instances",
}

export class RestCamundaClient implements CamundaClient {
  private readonly search: CamundaSearch

  constructor(private readonly http: CamundaTransport) {
    this.search = new CamundaSearch(http)
  }

  async topology(): Promise<TopologyView> {
    return CamundaViews.topology(JsonObject.of(await this.http.get("/topology"), "topology"))
  }

  async latestDefinitions(): Promise<readonly DefinitionView[]> {
    return PastTheCapError.whole(await this.latestDefinitionRows(), "processes")
  }

  latestDefinitionRows(): Promise<Rows<DefinitionView>> {
    return this.search.rowsAfter(DEFINITIONS, LATEST, (json) => CamundaViews.definition(json))
  }

  definitions(enough: Enough<DefinitionView>): Promise<Rows<DefinitionView>> {
    return this.search.rowsAfter(DEFINITIONS, {}, (json) => CamundaViews.definition(json), {
      enough,
    })
  }

  async latestOf(bpmnProcessIds: readonly string[]): Promise<readonly DefinitionView[]> {
    const rows = await this.search.inChunks(bpmnProcessIds, (ids) =>
      this.search.rowsAfter(
        "/process-definitions/search",
        { filter: { processDefinitionId: { $in: ids }, isLatestVersion: true } },
        (json) => CamundaViews.definition(json),
      ),
    )
    return PastTheCapError.whole(rows, "latest versions of the processes a diagram calls")
  }

  versionsOf(bpmnProcessId: string): Promise<readonly DefinitionView[]> {
    return this.search.allAfter(
      "/process-definitions/search",
      { filter: { processDefinitionId: bpmnProcessId }, sort: NEWEST_VERSIONS_FIRST },
      (json) => CamundaViews.definition(json),
      `versions of the process ${bpmnProcessId}`,
    )
  }

  async versionsOfEach(bpmnProcessIds: readonly string[]): Promise<readonly DefinitionView[]> {
    const rows = await this.search.inChunks(bpmnProcessIds, (ids) =>
      this.search.rowsAfter(
        "/process-definitions/search",
        { filter: { processDefinitionId: { $in: ids } }, sort: NEWEST_VERSIONS_FIRST },
        (json) => CamundaViews.definition(json),
      ),
    )
    return PastTheCapError.whole(rows, "versions of the processes whose latest version was deleted")
  }

  versionsAmong(
    bpmnProcessIds: readonly string[],
    enough: Enough<DefinitionView>,
  ): Promise<Rows<DefinitionView>> {
    return this.search.rowsAfter(
      "/process-definitions/search",
      { filter: { processDefinitionId: { $in: bpmnProcessIds } }, sort: NEWEST_VERSIONS_FIRST },
      (json) => CamundaViews.definition(json),
      { enough },
    )
  }

  versionsTagged(bpmnProcessId: string, versionTag: string): Promise<readonly DefinitionView[]> {
    return this.search.allAfter(
      "/process-definitions/search",
      { filter: { processDefinitionId: bpmnProcessId, versionTag }, sort: NEWEST_VERSIONS_FIRST },
      (json) => CamundaViews.definition(json),
      `versions of the process ${bpmnProcessId} tagged ${versionTag}`,
    )
  }

  definition(key: string): Promise<DefinitionView | undefined> {
    return this.byKey("/process-definitions", key, "process definition", (json) =>
      CamundaViews.definition(json),
    )
  }

  async processStatistics(): Promise<readonly ProcessStatisticsView[]> {
    return PastTheCapError.whole(await this.processStatisticsRows(), PROCESS_STATISTICS.what)
  }

  processStatisticsRows(): Promise<Rows<ProcessStatisticsView>> {
    return this.search.rowsFrom(PROCESS_STATISTICS.path, {}, (json) =>
      CamundaViews.processStatistics(json),
    )
  }

  versionStatistics(bpmnProcessId: string): Promise<readonly VersionStatisticsView[]> {
    return this.search.allFrom(
      "/process-definitions/statistics/process-instances-by-version",
      { filter: { processDefinitionId: bpmnProcessId } },
      (json) => CamundaViews.versionStatistics(json),
      `versions of the process ${bpmnProcessId} with running instances`,
    )
  }

  async elementStatistics(definitionKey: string): Promise<readonly ElementStatisticsView[]> {
    const path = `${RestCamundaClient.at("/process-definitions", definitionKey)}/statistics/element-instances`
    const answer = await this.http.post(path, {})
    return JsonObject.itemsOf(answer, "element statistics").map((json) =>
      CamundaViews.elementStatistics(json),
    )
  }

  diagramXml(definitionKey: string): Promise<string | undefined> {
    return this.search.unlessMissing(() =>
      this.http.text(`${RestCamundaClient.at("/process-definitions", definitionKey)}/xml`),
    )
  }

  instances(filter: SearchFilter, window: Window): Promise<SearchPage<InstanceView>> {
    return this.search.page(
      "/process-instances/search",
      { filter, sort: NEWEST_INSTANCES_FIRST },
      window,
      (json) => CamundaViews.instance(json),
    )
  }

  instance(key: string): Promise<InstanceView | undefined> {
    return this.byKey("/process-instances", key, "process instance", (json) =>
      CamundaViews.instance(json),
    )
  }

  elementHistory(instanceKey: string): Promise<Rows<ElementInstanceView>> {
    return this.search.rowsAfter(
      "/element-instances/search",
      { filter: { processInstanceKey: instanceKey }, sort: NEWEST_ELEMENTS_FIRST },
      (json) => CamundaViews.elementInstance(json),
    )
  }

  activeElements(instanceKey: string): Promise<Rows<ElementInstanceView>> {
    return this.search.rowsAfter(
      "/element-instances/search",
      { filter: { processInstanceKey: instanceKey, state: "ACTIVE" }, sort: IN_START_ORDER },
      (json) => CamundaViews.elementInstance(json),
    )
  }

  elementsUpTo(instanceKey: string, lastKey: string): Promise<Rows<ElementInstanceView>> {
    return this.search.rowsAfter(
      "/element-instances/search",
      { filter: { processInstanceKey: instanceKey }, sort: IN_KEY_ORDER },
      (json) => CamundaViews.elementInstance(json),
      { enough: (page) => page.some((element) => Keys.atMost(lastKey, element.key)) },
    )
  }

  elementInstance(key: string): Promise<ElementInstanceView | undefined> {
    return this.byKey("/element-instances", key, "element instance", (json) =>
      CamundaViews.elementInstance(json),
    )
  }

  jobsOf(instanceKey: string, elementInstanceKeys: readonly string[]): Promise<Rows<JobView>> {
    return this.search.inChunks(elementInstanceKeys, (keys) =>
      this.search.rowsAfter(
        "/jobs/search",
        { filter: { processInstanceKey: instanceKey, elementInstanceKey: { $in: keys } } },
        (json) => CamundaViews.job(json),
        { expects: keys.length },
      ),
    )
  }

  jobsByKey(jobKeys: readonly string[]): Promise<Rows<JobView>> {
    return this.search.inChunks(jobKeys, (keys) =>
      this.search.rowsAfter(
        "/jobs/search",
        { filter: { jobKey: { $in: keys } } },
        (json) => CamundaViews.job(json),
        { expects: keys.length },
      ),
    )
  }

  jobs(filter: SearchFilter, window: Window): Promise<SearchPage<JobRowView>> {
    return this.search.page(
      "/jobs/search",
      { filter, sort: FEWEST_RETRIES_FIRST },
      window,
      (json) => CamundaViews.jobRow(json),
    )
  }

  userTasks(instanceKey: string): Promise<Rows<UserTaskView>> {
    return this.search.rowsAfter(
      "/user-tasks/search",
      { filter: { processInstanceKey: instanceKey, state: { $in: OPEN_USER_TASKS } } },
      (json) => CamundaViews.userTask(json),
    )
  }

  openTasks(filter: SearchFilter, window: Window): Promise<SearchPage<UserTaskRowView>> {
    return this.search.page(
      "/user-tasks/search",
      { filter: { ...filter, state: { $in: OPEN_USER_TASKS } }, sort: OLDEST_TASKS_FIRST },
      window,
      (json) => CamundaViews.userTaskRow(json),
    )
  }

  messageSubscriptions(instanceKey: string): Promise<Rows<MessageSubscriptionView>> {
    return this.search.rowsAfter(
      "/message-subscriptions/search",
      {
        filter: {
          processInstanceKey: instanceKey,
          messageSubscriptionState: { $in: OPEN_SUBSCRIPTIONS },
        },
        sort: IN_SUBSCRIPTION_ORDER,
      },
      (json) => CamundaViews.messageSubscription(json),
    )
  }

  incidents(filter: SearchFilter, window: Window): Promise<SearchPage<IncidentView>> {
    return this.search.page(
      "/incidents/search",
      { filter: { ...filter, state: "ACTIVE" }, sort: NEWEST_INCIDENTS_FIRST },
      window,
      (json) => CamundaViews.incident(json),
    )
  }

  incident(key: string): Promise<IncidentView | undefined> {
    return this.byKey("/incidents", key, "incident", (json) => CamundaViews.incident(json))
  }

  async variables(
    instanceKeys: readonly string[],
    limit: number,
  ): Promise<readonly VariableView[]> {
    const answer = await this.search.page(
      "/variables/search",
      { filter: { processInstanceKey: { $in: instanceKeys } } },
      { limit },
      (json) => CamundaViews.variable(json),
    )
    return answer.items
  }

  scopeVariables(scopeKey: string, name?: string): Promise<readonly VariableView[]> {
    return this.search.allAfter(
      name === undefined ? "/variables/search" : "/variables/search?truncateValues=false",
      { filter: { scopeKey, ...Present.fields({ name }) } },
      (json) => CamundaViews.variable(json),
      `variables of the scope ${scopeKey}`,
    )
  }

  private byKey<View>(
    collection: string,
    key: string,
    what: string,
    parse: (json: JsonObject) => View,
  ): Promise<View | undefined> {
    return this.search.unlessMissing(async () =>
      parse(JsonObject.of(await this.http.get(RestCamundaClient.at(collection, key)), what)),
    )
  }

  private static at(collection: string, key: string): string {
    return `${collection}/${encodeURIComponent(key)}`
  }
}
