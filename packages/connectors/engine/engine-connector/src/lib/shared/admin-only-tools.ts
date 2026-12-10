/**
 * Admin regardless of annotations: irreversible, deploying (code in the engine JVM),
 * engine-wide broadcasts, and the external-task worker protocol (fetch-and-lock withholds
 * tasks from production workers). `engine_create_migration_plan`, `engine_get_batch` and
 * `engine_get_activity_instance_tree` (the activity and transition instance ids
 * `engine_modify_process_instance` takes) are reads but useless without their admin
 * partners, so they stay together; below admin, `engine_inspect_process_instance` shows
 * where an instance waits. The contract's cancel of an instance on either dialect
 * (`engine_cancel_process_instance`, #842 S8) is admin as every cancel is (W4). Browser code, so
 * the Camunda 8 scope (camunda8-scope.ts) says which writes of a cluster a toolset holds by it.
 */
export const ADMIN_ONLY_TOOLS: ReadonlySet<string> = new Set([
  "engine_delete_process_instance",
  "engine_cancel_process_instance",
  "engine_modify_process_instance",
  "engine_get_activity_instance_tree",
  "engine_set_process_instance_suspension",
  "engine_create_deployment",
  "engine_create_migration_plan",
  "engine_migrate_process_instances_async",
  "engine_set_job_retries_batch",
  "engine_get_batch",
  "engine_throw_signal",
  "engine_fetch_and_lock",
  "engine_complete_external_task",
  "engine_handle_external_task_failure",
])
