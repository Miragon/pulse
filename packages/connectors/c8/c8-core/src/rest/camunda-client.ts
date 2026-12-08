import type { Enough } from "./camunda-search.js"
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

export interface CamundaClient {
  topology(): Promise<TopologyView>
  latestDefinitions(): Promise<readonly DefinitionView[]>
  latestDefinitionRows(): Promise<Rows<DefinitionView>>
  definitions(enough: Enough<DefinitionView>): Promise<Rows<DefinitionView>>
  latestOf(bpmnProcessIds: readonly string[]): Promise<readonly DefinitionView[]>
  versionsOf(bpmnProcessId: string): Promise<readonly DefinitionView[]>
  versionsOfEach(bpmnProcessIds: readonly string[]): Promise<readonly DefinitionView[]>
  versionsAmong(
    bpmnProcessIds: readonly string[],
    enough: Enough<DefinitionView>,
  ): Promise<Rows<DefinitionView>>
  versionsTagged(bpmnProcessId: string, versionTag: string): Promise<readonly DefinitionView[]>
  definition(key: string): Promise<DefinitionView | undefined>
  processStatistics(): Promise<readonly ProcessStatisticsView[]>
  processStatisticsRows(): Promise<Rows<ProcessStatisticsView>>
  versionStatistics(bpmnProcessId: string): Promise<readonly VersionStatisticsView[]>
  elementStatistics(definitionKey: string): Promise<readonly ElementStatisticsView[]>
  diagramXml(definitionKey: string): Promise<string | undefined>
  instances(filter: SearchFilter, window: Window): Promise<SearchPage<InstanceView>>
  instance(key: string): Promise<InstanceView | undefined>
  elementHistory(instanceKey: string): Promise<Rows<ElementInstanceView>>
  activeElements(instanceKey: string): Promise<Rows<ElementInstanceView>>
  elementsUpTo(instanceKey: string, lastKey: string): Promise<Rows<ElementInstanceView>>
  elementInstance(key: string): Promise<ElementInstanceView | undefined>
  jobsOf(instanceKey: string, elementInstanceKeys: readonly string[]): Promise<Rows<JobView>>
  jobsByKey(jobKeys: readonly string[]): Promise<Rows<JobView>>
  jobs(filter: SearchFilter, window: Window): Promise<SearchPage<JobRowView>>
  userTasks(instanceKey: string): Promise<Rows<UserTaskView>>
  openTasks(filter: SearchFilter, window: Window): Promise<SearchPage<UserTaskRowView>>
  messageSubscriptions(instanceKey: string): Promise<Rows<MessageSubscriptionView>>
  incidents(filter: SearchFilter, window: Window): Promise<SearchPage<IncidentView>>
  incident(key: string): Promise<IncidentView | undefined>
  variables(instanceKeys: readonly string[], limit: number): Promise<readonly VariableView[]>
  scopeVariables(scopeKey: string, name?: string): Promise<readonly VariableView[]>
}
