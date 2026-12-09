import type { IncidentInstance } from "../../view-models.js"
import type { T } from "../../messages/use-t.js"
import type { ActionConfirmation, EngineAction, TargetLine } from "../lib/engine-action.js"
import { engineTargetLines } from "../lib/engine-context.js"
import { instanceName, instanceTargetLines, writeFeedback } from "../lib/write-feedback.js"
import { incidentTypeWords } from "../lib/incident-type.js"

export type RowAction = "resolve" | "retry"

export type RecoverableIncident = Pick<
  IncidentInstance,
  "id" | "incidentType" | "processInstanceId" | "recovery"
> &
  Partial<Pick<IncidentInstance, "businessKey">>

/** A write by the incident's id: resolve it (Camunda 7), or retry it (the contract, a cluster). */
export interface IncidentArgs extends Record<string, unknown> {
  incidentId: string
  engine?: string
}

export interface JobRetryArgs extends Record<string, unknown> {
  jobId: string
  retries: number
  engine?: string
}

export interface ExternalTaskRetryArgs extends Record<string, unknown> {
  externalTaskId: string
  retries: number
  engine?: string
}

/** The writes an incident's remedy runs, one per kind of `recovery`. */
export interface RemedyActions {
  resolve: EngineAction<IncidentArgs, unknown>
  jobRetry: EngineAction<JobRetryArgs, unknown>
  taskRetry: EngineAction<ExternalTaskRetryArgs, unknown>
  incidentRetry: EngineAction<IncidentArgs, unknown>
}

/** Where a remedy writes and how it is worded: the engine, its environment, the view's words. */
export interface RemedyPlace {
  t: T
  engineId: string | undefined
  environment: string | null
}

/** What a row reads of its remedy's write, whatever its arguments. */
type RemedyAction = Pick<
  EngineAction<Record<string, unknown>, unknown>,
  "allowed" | "done" | "pending" | "error" | "errorSaid"
>

export interface Remedy {
  kind: RowAction
  action: RemedyAction
  /** The key its write runs on: the incident, or the job or external task it retries. */
  target: string
  start: () => void
}

/**
 * #322 U13, U4: what a confirmation of a write on an incident names, prod said before it runs: the
 * incident, its type, its instance by its business key, the engine and its environment.
 */
function incidentLines(
  incident: RecoverableIncident,
  { t, engineId, environment }: RemedyPlace,
): [TargetLine, ...TargetLine[]] {
  return [
    [t("confirmDialog.incident"), incident.id],
    [t("confirmDialog.incidentType"), incidentTypeWords(incident.incidentType, t)],
    ...instanceTargetLines(t, incident.processInstanceId, incident.businessKey),
    ...engineTargetLines(t, engineId, environment),
  ]
}

function resolveConfirmation(incident: RecoverableIncident, place: RemedyPlace) {
  const { t } = place
  return {
    title: t("confirmDialog.resolveTitle"),
    description: t("confirmDialog.resolveDescription"),
    target: incidentLines(incident, place),
    confirmLabel: t("confirmDialog.resolveConfirm"),
    keepLabel: t("confirmDialog.resolveKeep"),
  } satisfies ActionConfirmation
}

/**
 * W7 of #842: a cluster's retry asks first, since it sends two writes and a worker runs the job
 * again; it names what a resolve names.
 */
function retryConfirmation(incident: RecoverableIncident, place: RemedyPlace) {
  const { t } = place
  return {
    title: t("confirmDialog.retryTitle"),
    description: t("confirmDialog.retryDescription"),
    target: incidentLines(incident, place),
    confirmLabel: t("confirmDialog.retryConfirm"),
    keepLabel: t("confirmDialog.retryKeep"),
  } satisfies ActionConfirmation
}

/** A remedy by the incident's id, confirmed first: resolve on Camunda 7, the cluster's retry. */
function byIncident(
  incident: RecoverableIncident,
  place: RemedyPlace,
  write: { kind: RowAction; action: EngineAction<IncidentArgs, unknown> },
): Remedy {
  const { t, engineId } = place
  const instance = instanceName(incident.processInstanceId, incident.businessKey)
  const resolves = write.kind === "resolve"
  return {
    kind: write.kind,
    action: write.action,
    target: incident.id,
    start: () =>
      write.action.run(
        { incidentId: incident.id, engine: engineId },
        resolves
          ? {
              confirm: resolveConfirmation(incident, place),
              feedback: writeFeedback.resolve(t, instance),
            }
          : {
              confirm: retryConfirmation(incident, place),
              feedback: writeFeedback.incidentRetry(t, instance),
            },
      ),
  }
}

/** A Camunda 7 retry of the job or external task an incident names: it runs at once. */
function byRetries(
  incident: RecoverableIncident,
  { t, engineId }: RemedyPlace,
  { actions, target }: { actions: RemedyActions; target: { jobId: string } | { taskId: string } },
): Remedy {
  const instance = instanceName(incident.processInstanceId, incident.businessKey)
  if ("jobId" in target) {
    const { jobId } = target
    const run = () =>
      actions.jobRetry.run(
        { jobId, retries: 1, engine: engineId },
        { feedback: writeFeedback.jobRetry(t, instance) },
      )
    return { kind: "retry", action: actions.jobRetry, target: jobId, start: run }
  }
  const { taskId } = target
  const run = () =>
    actions.taskRetry.run(
      { externalTaskId: taskId, retries: 1, engine: engineId },
      { feedback: writeFeedback.externalTaskRetry(t, instance) },
    )
  return { kind: "retry", action: actions.taskRetry, target: taskId, start: run }
}

/**
 * The engine decides the remedy (`recovery`): Camunda 7's built-in types refuse resolve with a 400,
 * so they offer Retry of their job or external task; a cluster's incident its contract retry where
 * the retry takes it; none where the engine offers none to read.
 */
export function remedyOf(
  incident: RecoverableIncident,
  actions: RemedyActions,
  place: RemedyPlace,
): Remedy | null {
  const { recovery } = incident
  switch (recovery?.action) {
    case "resolve":
      return byIncident(incident, place, { kind: "resolve", action: actions.resolve })
    case "retry-incident":
      return byIncident(incident, place, { kind: "retry", action: actions.incidentRetry })
    case "retry-job":
      return byRetries(incident, place, { actions, target: { jobId: recovery.jobId } })
    case "retry-external-task":
      return byRetries(incident, place, { actions, target: { taskId: recovery.externalTaskId } })
    default:
      return null
  }
}
