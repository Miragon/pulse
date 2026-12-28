/**
 * The status world's screens as the server's feeds give them, read through the module's own feeds
 * as a page calls them: the process screen of pulse-status-approval (`engine_screen_process_data`),
 * the instance list of its version at the multi-instance user task (`engine_screen_instances_data`
 * with `element`), where APR-139-1's items wait and APR-139-2's token only at the body (#838), the
 * instance screen of APR-139-2, whose multi-instance body holds the root incident
 * (`engine_screen_instance_data`), and a board with a diagram of that process and a counter of the
 * instances at that task (`engine_board_data`, its file in ENGINE_BOARDS_DIR). Each in the JSON
 * form the editors' C7 adapter builds too: the screens without the feeds' own parts (the engine's
 * web app, the instance's causes), the board without the time it was read. The recording script
 * writes what they give into c7-core's `C7_STATUS_SCREENS` (status-world.record.test.ts), the
 * numbers test holds the feeds to it over its answers (status-screens.numbers.test.ts) and the
 * engine suite holds a world seeded on CIB seven or Operaton to its figures
 * (status-world.engine.test.ts). Last it reads the cockpit's jobs view beside the model's jobs
 * screen of the same jobs (`STATUS_JOB_LISTS`, job-lists.test-support.ts), whose answers the
 * recording keeps without an expected form, for the job list's numbers test
 * (data/screens/job-list-data.numbers.test.ts, #841 M6), and the model's jobs of the approval and
 * of the label in pulse-north at each element and of each instance beside their counts per element
 * (`STATUS_JOB_SCOPES`, job-scopes.test-support.ts), alike for the narrowed lists' numbers test
 * (data/screens/job-list-data.scopes.numbers.test.ts, #941), then the model's incident list of the
 * whole engine narrowed by each of its filters (incident-filters.test-support.ts), whose answers it
 * keeps alike for the filters' numbers test (data/screens/incident-list-data.filters.numbers.test.ts,
 * #841 M5), and the model's open user tasks of the engine, of pulse-status-approval, at its
 * multi-instance user task and of its version there, and of each listed instance beside its
 * instance screen (`STATUS_TASK_LISTS`, task-lists.test-support.ts), alike for the task list's
 * (task-list-data.numbers.test.ts, U6), and last `engine_activity_counts` and the process flow's
 * "Running" of pulse-status-approval beside its task list (element-tasks.test-support.ts), alike
 * for the open user tasks per element (data/running-open-tasks.numbers.test.ts, #941).
 */

import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import type { z } from "zod"
import { C7_STATUS_WORLD, type C7ExpectedStatusScreens } from "@miragon/pulse-c7-core/testing"
import { recordingModuleServer } from "@miragon/pulse-widget-shell/testing"
import { engineModule } from "../../module.js"
import {
  ENGINE_BOARD_DATA,
  ENGINE_SCREEN_INSTANCE_DATA,
  ENGINE_SCREEN_INSTANCES_DATA,
  ENGINE_SCREEN_PROCESS_DATA,
} from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"
import { readElementTasks } from "./element-tasks.test-support.js"
import { readIncidentFilters, screenCallOf } from "./incident-filters.test-support.js"
import { type JobsAsked, readEachJobList } from "./job-lists.test-support.js"
import { type JobScopesAsked, readJobScopes } from "./job-scopes.test-support.js"
import { readTaskLists, type TasksAsked } from "./task-lists.test-support.js"

/**
 * The jobs of the status world both read: the whole engine's, which hold the batch's jobs outside
 * any process, those without retries alone, the label's in pulse-north, whose job the chain's root
 * incident stopped, and the approval's without retries, whose multi-instance body failed.
 */
export const STATUS_JOB_LISTS: readonly JobsAsked[] = [
  {},
  { failedOnly: true },
  {
    processDefinitionKey: C7_STATUS_WORLD.processes.label,
    tenantId: C7_STATUS_WORLD.tenants.north,
  },
  { processDefinitionKey: C7_STATUS_WORLD.processes.approval, failedOnly: true },
]

/**
 * The processes of the status world whose jobs the model's lists narrow to an element and to an
 * instance (#941): the approval, whose one job without retries fails at its multi-instance body,
 * and the label in pulse-north, which holds the chain's root incident.
 */
export const STATUS_JOB_SCOPES: readonly JobScopesAsked[] = [
  { processDefinitionKey: C7_STATUS_WORLD.processes.approval },
  {
    processDefinitionKey: C7_STATUS_WORLD.processes.label,
    tenantId: C7_STATUS_WORLD.tenants.north,
  },
]

/**
 * The tasks of the status world both read: APR-139-1's items wait at the approval's multi-instance
 * user task, the world's only open tasks.
 */
export const STATUS_TASK_LISTS: TasksAsked = {
  process: C7_STATUS_WORLD.processes.approval,
  element: C7_STATUS_WORLD.multiInstanceElement,
}

/** The board's name: its file is `approvals.board.json`. */
const BOARD = "approvals"

/**
 * The status world's board over its engine `engine`: a diagram of the approval process and a
 * counter of its instances waiting at the multi-instance user task.
 */
export function statusBoardFile(engine: string) {
  const process = C7_STATUS_WORLD.processes.approval
  const activeElement = C7_STATUS_WORLD.multiInstanceElement
  return {
    schemaVersion: 1,
    title: "Approvals",
    engines: [engine],
    rows: [
      { row: [{ widget: "processDiagram", props: { process } }] },
      {
        row: [
          { widget: "counter", props: { title: "Approving", filter: { process, activeElement } } },
        ],
      },
    ],
  }
}

/** The engine the screens are read of: its name, its REST root and its vendor (`flavor`). */
interface ScreensProfile {
  readonly engine: string
  readonly url: string
  readonly flavor: string
}

/** A payload without the parts named. */
function without(payload: Record<string, unknown>, ...parts: readonly string[]) {
  return Object.fromEntries(Object.entries(payload).filter(([key]) => !parts.includes(key)))
}

/**
 * The screens and the board the server's feeds give of `profile`'s engine, the board's file
 * `boardText`, the instance screen of `instanceId` (APR-139-2 there): a server of its own, so no
 * answer kept on another's floor stands in.
 */
export async function readStatusScreens(
  profile: ScreensProfile,
  boardText: string,
  instanceId: string,
): Promise<C7ExpectedStatusScreens> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pulse-status-screens-"))
  try {
    fs.writeFileSync(path.join(dir, `${BOARD}.board.json`), boardText)
    const config = engineModule.configFromEnv({
      ENGINES_JSON: JSON.stringify({
        profiles: { [profile.engine]: { url: profile.url, flavor: profile.flavor } },
      }),
      ENGINE_BOARDS_DIR: dir,
    })
    const recording = recordingModuleServer()
    engineModule.createPlugin(config).register(recording.server)
    const call = async (name: string, args: Record<string, unknown>) => {
      const tool = recording.tool(name)
      const result = await tool.call((tool.config.inputSchema as z.ZodObject).parse(args))
      if ((result as { isError?: boolean }).isError === true) {
        throw new Error(`${name} on ${profile.engine}: ${JSON.stringify(result)}`)
      }
      return feedPayload<Record<string, unknown>>(result)
    }
    const { engine } = profile
    const process = await call(ENGINE_SCREEN_PROCESS_DATA, {
      engine,
      process: C7_STATUS_WORLD.processes.approval,
    })
    const instances = await call(ENGINE_SCREEN_INSTANCES_DATA, {
      engine,
      definitionId: (process.selected as { readonly id: string }).id,
      scope: "running",
      element: C7_STATUS_WORLD.multiInstanceElement,
    })
    const instance = await call(ENGINE_SCREEN_INSTANCE_DATA, { engine, instance: instanceId })
    const board = await call(ENGINE_BOARD_DATA, { board: BOARD })
    const read = async <Data>(name: string, args: Record<string, unknown>) =>
      (await call(name, { engine, ...args })) as Data
    await readEachJobList(read, STATUS_JOB_LISTS)
    await readJobScopes(read, STATUS_JOB_SCOPES)
    await readIncidentFilters(screenCallOf(read))
    await readTaskLists(read, STATUS_TASK_LISTS)
    await readElementTasks(read, STATUS_TASK_LISTS)
    return {
      process: without(process, "webApp", "versionsAnsweredAt"),
      instances,
      instance: without(instance, "webApp", "causes"),
      board: without(board, "asOf"),
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}
