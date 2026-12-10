/**
 * `engine_cancel_process_instance` on a Camunda 7 engine (#842 S8): the instance's caller read in
 * the runtime (c7-core's `callingRoot`), then the delete `engine_delete_process_instance` sends
 * without its flags, so the instances it called end too. Its refusals and its cluster branch are
 * `cancel-instance.test.ts`'s; its plan, `write-plans.wire.test.ts`'s.
 */
import type { WriteCase } from "./write-cases.js"

export const CANCEL_WRITE_CASES: WriteCase[] = [
  {
    toolName: "engine_cancel_process_instance",
    title: "reads that nothing called the instance, then deletes it with the engine's defaults",
    args: { processInstanceId: "pi-1", reason: "The order was withdrawn." },
    routes: { "GET /process-instance": { body: [] } },
    wire: [
      {
        method: "GET",
        path: "/process-instance",
        query: { subProcessInstance: "pi-1", firstResult: "0", maxResults: "2" },
      },
      { method: "DELETE", path: "/process-instance/pi-1" },
    ],
    result: { success: true, processInstanceId: "pi-1" },
  },
]
