/**
 * Checked-in snapshots of the tool surface per toolset, sorted by name.
 * `tools-list.golden.test.ts` compares `tools/list` against them, so adding,
 * renaming, removing or re-tiering a tool fails CI until these lists (and the
 * README surface they document) are updated deliberately. Miragon/miragon-ai-docs
 * reads this file from main too (its required check "miragon-ai references",
 * `scripts/check-miragon-ai-refs.mjs` there), so it stays until that check reads
 * the admin golden instead.
 *
 * Layered on purpose: each tier is the one below plus an explicit list, so a
 * review sees exactly what a toolset adds.
 *
 * - READ_ONLY: the unauthenticated default (no suffix, no OAuth provider) =
 *   `engine:read-only`. Only `readOnlyHint` tools.
 * - OPERATIONS: the default under OAuth = `engine:operations`, which adds the
 *   engine writes.
 * - ADMIN: `engine:admin` + `ENGINE_ALLOW_DEPLOYMENTS=true`:
 *   the full surface. Never implied by a default.
 *
 * A new, renamed or re-tiered tool goes into its list here by hand (the golden
 * test's name diff shows which). These lists pin WHICH tools a toolset
 * exposes; the full wire payload of each (descriptions, annotations,
 * visibility, schemas) is pinned per toolset by tools-list.golden.test.ts →
 * `__golden__/tools-*.json`; a tool change updates both (the goldens through
 * `pnpm --fail-if-no-match --filter @miragon/pulse-mcp-server golden:update`,
 * see golden.ts).
 */
export const EXPECTED_TOOLS_READ_ONLY: readonly string[] = [
  "engine_activity_counts",
  "engine_activity_incidents_data",
  "engine_activity_statistics_data",
  "engine_board_data",
  "engine_bpmn_xml_data",
  "engine_cluster_detail_data",
  "engine_cockpit_overview_data",
  "engine_health_data",
  "engine_status",
  "engine_format_incident_issue",
  "engine_get_board",
  "engine_get_deployment",
  "engine_get_job_stacktrace",
  "engine_get_process_definition_xml",
  "engine_get_process_instance_variables",
  "engine_get_screen",
  "engine_get_task",
  "engine_get_task_form",
  "engine_get_task_variables",
  "engine_history_timeline_data",
  "engine_incident_detail_data",
  "engine_incidents_data",
  "engine_inspect_process_instance",
  "engine_instance_detail_data",
  "engine_job_backlog_data",
  "engine_jobs_data",
  "engine_list_deployments",
  "engine_list_engines",
  "engine_list_external_tasks",
  "engine_list_incidents",
  "engine_list_jobs",
  "engine_list_process_definitions",
  "engine_list_process_instances",
  "engine_list_tasks",
  "engine_open_cockpit",
  "engine_process_incidents_data",
  "engine_process_instances_data",
  "engine_process_stats",
  "engine_query_historic_activity_instances",
  "engine_query_historic_incidents",
  "engine_query_historic_process_instances",
  "engine_query_historic_task_instances",
  "engine_query_historic_variable_instances",
  "engine_screen_causes_data",
  "engine_screen_find_data",
  "engine_screen_incident_text_data",
  "engine_screen_incidents_data",
  "engine_screen_instance_data",
  "engine_screen_instances_data",
  "engine_screen_jobs_data",
  "engine_screen_process_data",
  "engine_screen_processes_data",
  "engine_screen_tasks_data",
  "engine_screen_variable_names_data",
  "engine_screen_verdict_data",
  "engine_widget_actions_data",
]

/** What `engine:operations` adds: the engine writes. */
const OPERATIONS_ADDS: readonly string[] = [
  "engine_change_variable",
  "engine_claim_task",
  "engine_complete_task",
  "engine_correlate_message",
  "engine_resolve_incident",
  "engine_retry_incident",
  "engine_set_external_task_retries",
  "engine_set_job_retries",
  "engine_set_process_instance_variable",
  "engine_set_task_assignee",
  "engine_start_process_instance",
  "engine_unclaim_task",
]

/** What `engine:admin` (+ ENGINE_ALLOW_DEPLOYMENTS=true) adds, never implied. */
const ADMIN_ADDS: readonly string[] = [
  "engine_cancel_process_instance",
  "engine_complete_external_task",
  "engine_create_deployment",
  "engine_create_migration_plan",
  "engine_delete_process_instance",
  "engine_fetch_and_lock",
  "engine_get_activity_instance_tree",
  "engine_get_batch",
  "engine_handle_external_task_failure",
  "engine_migrate_process_instances_async",
  "engine_modify_process_instance",
  "engine_set_job_retries_batch",
  "engine_set_process_instance_suspension",
  "engine_throw_signal",
]

export const EXPECTED_TOOLS_OPERATIONS: readonly string[] = [
  ...EXPECTED_TOOLS_READ_ONLY,
  ...OPERATIONS_ADDS,
].sort()

export const EXPECTED_TOOLS_ADMIN: readonly string[] = [
  ...EXPECTED_TOOLS_OPERATIONS,
  ...ADMIN_ADDS,
].sort()

/**
 * A server of Camunda 8 engines alone, in every toolset: the boot registers only what serves a
 * configured engine's dialect (each tool's, feed's and route's mark), so the engine list, the
 * cockpit (its overview, incidents, a cause, process, instance list, an instance, its history, its
 * jobs, board and landing) with the overview's and the incidents' feeds (#767 C2), the process's
 * (C4), the instance list's (C3), the instance's and its history's (C5), the cause's and a
 * process's activity incidents (C7) and the jobs' (#841 J4), the board and XML feeds, the screen
 * feeds (an engine's processes, a process in one version, its instance list and its variable
 * names, an instance, an incident's text, what the search finds, an engine's open root incidents
 * and its open jobs, #841 M6, its open user tasks, U6, its verdict), the screens and
 * boards as JSON for the model (#666), a version's diagram XML, the triage, a process's counts per
 * element and its numbers (#767), an instance's inspection (#841 M1), its own variables (M3) and
 * an incident's ticket draft (#841 M4); no write, since its profile leaves `readOnly` out.
 */
export const EXPECTED_TOOLS_CAMUNDA_8: readonly string[] = [
  "engine_activity_counts",
  "engine_activity_incidents_data",
  "engine_board_data",
  "engine_bpmn_xml_data",
  "engine_cluster_detail_data",
  "engine_cockpit_overview_data",
  "engine_format_incident_issue",
  "engine_get_board",
  "engine_get_process_definition_xml",
  "engine_get_process_instance_variables",
  "engine_get_screen",
  "engine_health_data",
  "engine_history_timeline_data",
  "engine_incidents_data",
  "engine_inspect_process_instance",
  "engine_instance_detail_data",
  "engine_jobs_data",
  "engine_list_engines",
  "engine_open_cockpit",
  "engine_process_incidents_data",
  "engine_process_instances_data",
  "engine_process_stats",
  "engine_screen_causes_data",
  "engine_screen_find_data",
  "engine_screen_incident_text_data",
  "engine_screen_incidents_data",
  "engine_screen_instance_data",
  "engine_screen_instances_data",
  "engine_screen_jobs_data",
  "engine_screen_process_data",
  "engine_screen_processes_data",
  "engine_screen_tasks_data",
  "engine_screen_variable_names_data",
  "engine_screen_verdict_data",
  "engine_status",
]

/**
 * A Camunda 8 engine alone whose profile says `"readOnly": false`, on a server with OAuth, in the
 * toolsets that register writes: the reads above and the contract's writes that serve it, the
 * retry of an incident (#842 S5) and the change of a variable (S9), and the cockpit's app-only gate
 * of those writes (S6).
 */
export const EXPECTED_TOOLS_CAMUNDA_8_WRITABLE: readonly string[] = [
  ...EXPECTED_TOOLS_CAMUNDA_8,
  "engine_retry_incident",
  "engine_change_variable",
  "engine_widget_actions_data",
].sort()

/**
 * The contract's writes a cluster takes where its profile says `"readOnly": false` on a server with
 * OAuth (#842 S5, S9 and S8), the cancel under `engine:admin` alone.
 */
export const CAMUNDA_8_CONTRACT_WRITES: readonly string[] = [
  "engine_retry_incident",
  "engine_change_variable",
  "engine_cancel_process_instance",
]

/** The same under `engine:admin`: the cancel of a root instance too, admin only (#842 S8). */
export const EXPECTED_TOOLS_CAMUNDA_8_WRITABLE_ADMIN: readonly string[] = [
  ...EXPECTED_TOOLS_CAMUNDA_8_WRITABLE,
  "engine_cancel_process_instance",
].sort()
