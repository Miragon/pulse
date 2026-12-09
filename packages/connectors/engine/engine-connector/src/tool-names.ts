// Constants so a tool rename trips a TS error at every call site.
// The one engine view: the cockpit routes itself.
export const ENGINE_OPEN_COCKPIT = "engine_open_cockpit"
// Feeds, not widget tools: the host would render a widget tool's result instead of returning it to callTool().
export const ENGINE_COCKPIT_OVERVIEW_DATA = "engine_cockpit_overview_data"
export const ENGINE_PROCESS_INSTANCES_DATA = "engine_process_instances_data"
export const ENGINE_INSTANCE_DETAIL_DATA = "engine_instance_detail_data"
export const ENGINE_JOBS_DATA = "engine_jobs_data"
export const ENGINE_INCIDENTS_DATA = "engine_incidents_data"
// Every section of the definition view reads this one feed under a shared query key.
export const ENGINE_PROCESS_INCIDENTS_DATA = "engine_process_incidents_data"
export const ENGINE_ACTIVITY_INCIDENTS_DATA = "engine_activity_incidents_data"
// What runs at each element of a process now, over every version: the process flow's "Running".
export const ENGINE_ACTIVITY_STATISTICS_DATA = "engine_activity_statistics_data"
export const ENGINE_INCIDENT_DETAIL_DATA = "engine_incident_detail_data"
export const ENGINE_HISTORY_TIMELINE_DATA = "engine_history_timeline_data"
// A definition's XML never changes, so the widget keeps it for good and the server caches it.
export const ENGINE_BPMN_XML_DATA = "engine_bpmn_xml_data"
export const ENGINE_HEALTH_DATA = "engine_health_data"
// One engine's job backlog: the cross-engine overview's landscape reads it per engine.
export const ENGINE_JOB_BACKLOG_DATA = "engine_job_backlog_data"
export const ENGINE_CLUSTER_DETAIL_DATA = "engine_cluster_detail_data"
// One board of ENGINE_BOARDS_DIR, by its id: it names its own engines, so it takes no `engine`.
export const ENGINE_BOARD_DATA = "engine_board_data"
// The web app's screens (SCREEN_FEEDS): an engine's processes, a process in one version, its
// instance list and the names of its variables, an instance and the text of one of its incidents,
// what the search finds on one engine, in the JSON form of @miragon/pulse-screens, which the page renders with the blocks,
// and an engine's live verdict, a cluster's too (#767), which its bar and the start page show;
// beside them an engine's open root incidents (#767), its open jobs and its open user tasks
// (#841) and its open root incidents by process and cause (#671), which `engine_get_screen` reads
// and no page yet. No view of the cockpit reads them.
export const ENGINE_SCREEN_PROCESSES_DATA = "engine_screen_processes_data"
export const ENGINE_SCREEN_PROCESS_DATA = "engine_screen_process_data"
export const ENGINE_SCREEN_INSTANCES_DATA = "engine_screen_instances_data"
export const ENGINE_SCREEN_VARIABLE_NAMES_DATA = "engine_screen_variable_names_data"
export const ENGINE_SCREEN_INSTANCE_DATA = "engine_screen_instance_data"
export const ENGINE_SCREEN_INCIDENT_TEXT_DATA = "engine_screen_incident_text_data"
export const ENGINE_SCREEN_FIND_DATA = "engine_screen_find_data"
export const ENGINE_SCREEN_INCIDENTS_DATA = "engine_screen_incidents_data"
export const ENGINE_SCREEN_JOBS_DATA = "engine_screen_jobs_data"
export const ENGINE_SCREEN_TASKS_DATA = "engine_screen_tasks_data"
export const ENGINE_SCREEN_CAUSES_DATA = "engine_screen_causes_data"
export const ENGINE_SCREEN_VERDICT_DATA = "engine_screen_verdict_data"
export const ENGINE_LIST_ENGINES = "engine_list_engines"
// The screens and boards as JSON for the model (#666), a version's diagram, the triage, a
// process's counts per activity and its numbers (#767), an instance's inspection (#841 M1), its
// own variables (#841 M3) and an incident's ticket draft (#841 M4, the tool the prompt
// `draft_incident_ticket` drafts through), which the Camunda 8 scope names.
export const ENGINE_GET_SCREEN = "engine_get_screen"
export const ENGINE_GET_BOARD = "engine_get_board"
export const ENGINE_GET_PROCESS_DEFINITION_XML = "engine_get_process_definition_xml"
export const ENGINE_STATUS = "engine_status"
export const ENGINE_ACTIVITY_COUNTS = "engine_activity_counts"
export const ENGINE_PROCESS_STATS = "engine_process_stats"
export const ENGINE_INSPECT_PROCESS_INSTANCE = "engine_inspect_process_instance"
export const ENGINE_GET_PROCESS_INSTANCE_VARIABLES = "engine_get_process_instance_variables"
export const ENGINE_FORMAT_INCIDENT_ISSUE = "engine_format_incident_issue"
// The contract write of engine-core's `IncidentRetries` on either dialect (#842 S5), which the
// Camunda 8 scope names, as it names the variable change below.
export const ENGINE_RETRY_INCIDENT = "engine_retry_incident"
// The contract write of engine-core's `VariableChanges` on either dialect (#842 S9).
export const ENGINE_CHANGE_VARIABLE = "engine_change_variable"
// The contract write of engine-core's `InstanceCancellations` on either dialect (#842 S8).
export const ENGINE_CANCEL_PROCESS_INSTANCE = "engine_cancel_process_instance"
// The toolset may not register these, so widgets ask `*_widget_actions_data` which exist.
// `src/widget-actions.test.ts` fails on an in-widget write missing here.
export const ENGINE_WIDGET_ACTIONS = [
  "engine_set_job_retries",
  // The failedExternalTask incident's remedy (resolve refuses that type).
  "engine_set_external_task_retries",
  "engine_resolve_incident",
  "engine_complete_task",
  "engine_set_process_instance_variable",
  "engine_set_process_instance_suspension",
  "engine_delete_process_instance",
  // A cluster incident's remedy (#842 S6): the contract's retry, which a cluster takes too.
  ENGINE_RETRY_INCIDENT,
  // A cluster instance's variable edit (#842 S9): the contract's variable change.
  ENGINE_CHANGE_VARIABLE,
  // A cluster instance's cancel (#842 S8): the contract's cancel of a root instance.
  ENGINE_CANCEL_PROCESS_INSTANCE,
] as const
export type EngineWidgetAction = (typeof ENGINE_WIDGET_ACTIONS)[number]
export const ENGINE_WIDGET_ACTIONS_DATA = "engine_widget_actions_data"
