/**
 * A workflow command on a Camunda 8 cluster: its session, option values and the cluster's port
 * (src/engine-port/cluster-port.ts) in place of the Camunda 7 engine's, and how its result prints:
 * the view as every workflow view prints (emit-view.ts), a failure (exit 9) after it, and a
 * `--dry-run` as the requests it would send, with the auth headers known without network access,
 * secrets masked, the auth provider's note (the token request of client credentials) and the
 * command's own notes on stderr.
 */

import type { Command } from "commander"
import type { ClusterPort } from "../../engine-port/cluster-port.js"
import type { Client } from "../../http/client.js"
import type { CommandValues } from "../../operation/command-values.js"
import { checkEffect } from "../../operation/guards.js"
import { dryRunPreview } from "../../operation/preview.js"
import type { ClusterResult } from "../../workflow/cluster-status.js"
import { dryRunText, previewOutput } from "../../workflow/dry-run.js"
import type { CliContext } from "../context.js"
import { servedBy } from "../dialects.js"
import { readGlobals } from "../globals.js"
import { commandValues, type RegisteredOption } from "../options.js"
import { clientOf, guardsOf, openSession, type Session, targetOf } from "../session.js"
import { emitView } from "./emit-view.js"

/** What a workflow command's action on a cluster gets. */
export interface ClusterRun {
  /** The command name, e.g. `status`. */
  readonly name: string
  readonly context: CliContext
  readonly session: Session
  readonly values: CommandValues
  /** The client the cluster's port sends with: its auth previews a `--dry-run`. */
  readonly client: Client
  readonly cluster: ClusterPort
}

/** The session, the option values and the cluster's port of a run on a cluster. */
export async function startCluster(
  command: Command,
  registered: readonly RegisteredOption[],
  context: CliContext,
  name: string,
): Promise<ClusterRun> {
  const values = commandValues(command, registered)
  const session = await openSession(context, readGlobals(command))
  const client = clientOf(session, context.runtime)
  const cluster = servedBy(context.engine, "c8").cluster(targetOf(session), client)
  return { name, context, session, values, client, cluster }
}

/** The read-only guard of a read, before the first request. */
export function guardRead(run: ClusterRun): void {
  checkEffect("read", `pulse ${run.name}`, guardsOf(run.session))
}

/** The view, or the `--dry-run` with its notes on stderr; a failure (exit 9) after its view. */
export async function emitClusterResult<V>(
  run: ClusterRun,
  result: ClusterResult<V>,
  text: (view: V, maxWidth: number) => string,
): Promise<void> {
  const { session, context } = run
  const { runtime } = context
  if (result.kind === "dry-run") {
    const previews = await Promise.all(
      result.requests.map((request) => dryRunPreview(request, run.client.auth)),
    )
    const { view, notes } = previewOutput(previews, session.globals.showSecrets)
    await emitView(view, () => dryRunText(view), session, runtime)
    for (const note of [...notes, ...result.notes]) runtime.stderr.write(`Note: ${note}\n`)
    return
  }
  await emitView(result.view, (maxWidth) => text(result.view, maxWidth), session, runtime)
  if (result.failure !== undefined) throw result.failure
}
