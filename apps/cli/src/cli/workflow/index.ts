/**
 * The workflow commands: top-level commands that combine catalog operations,
 * registered eagerly in the order of the root help heading "Workflow commands:".
 */

import type { Command } from "commander"
import { WORKFLOW_DOCS } from "../../docs/workflow.js"
import type { CliContext } from "../context.js"
import { runAdvance, runDeploy, runInspect, runRetry, runStatus, runWait } from "./actions.js"
import { runClusterInspect } from "./cluster-inspect-action.js"
import { runClusterStatus } from "./cluster-status-action.js"
import { runClusterWait } from "./cluster-wait-action.js"
import { runPlanMigration } from "./plan-migration-action.js"
import { registerWorkflow, type WorkflowCommand } from "./register.js"

/**
 * Each workflow command's action and the dialects it serves: every one builds on c7-core, and
 * `inspect`, `wait` and `status` read a Camunda 8 cluster through c8-core too.
 */
const COMMANDS: Readonly<Record<string, WorkflowCommand>> = {
  inspect: { action: runInspect, dialects: ["c7", "c8"], onCluster: runClusterInspect },
  wait: { action: runWait, dialects: ["c7", "c8"], onCluster: runClusterWait },
  advance: { action: runAdvance, dialects: ["c7"] },
  retry: { action: runRetry, dialects: ["c7"] },
  deploy: { action: runDeploy, dialects: ["c7"] },
  status: { action: runStatus, dialects: ["c7", "c8"], onCluster: runClusterStatus },
  "plan-migration": { action: runPlanMigration, dialects: ["c7"] },
}

export function registerWorkflowCommands(program: Command, context: CliContext): void {
  for (const doc of WORKFLOW_DOCS) {
    const command = COMMANDS[doc.name]
    if (command !== undefined) registerWorkflow(program, doc, context, command)
  }
}
