import type { CamundaFailure } from "./camunda-failure.js"

export type CamundaWriteMethod = "POST" | "PUT" | "PATCH" | "DELETE"

export interface CamundaTransport {
  get(path: string): Promise<unknown>
  post(path: string, body: unknown): Promise<unknown>
  write?(method: CamundaWriteMethod, path: string, bodyText?: string): Promise<unknown>
  text(path: string): Promise<string>
  failure(error: unknown): CamundaFailure | undefined
}
