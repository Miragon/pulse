export const WORLD_JOB = {
  process: "pulse-invoice",
  elementId: "Activity_SendInvoice",
  retriesLeft: 2,
} as const

export type JobInstanceAlias = "JOB-RETRIES-LEFT" | "JOB-COMPLETED" | "JOB-CANCELED"

export type JobOutcome = "retriesLeft" | "completed" | "canceled"

export interface WorldJobInstance {
  readonly businessKey: JobInstanceAlias
  readonly outcome: JobOutcome
}

export const WORLD_JOB_INSTANCES: readonly WorldJobInstance[] = [
  { businessKey: "JOB-RETRIES-LEFT", outcome: "retriesLeft" },
  { businessKey: "JOB-COMPLETED", outcome: "completed" },
  { businessKey: "JOB-CANCELED", outcome: "canceled" },
]
