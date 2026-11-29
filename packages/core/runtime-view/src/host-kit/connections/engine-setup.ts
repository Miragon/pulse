import type { Login } from "./credential-store.js"

export type SetupValues = Readonly<Record<string, string>>

export type SetupProfile = Readonly<Record<string, unknown>>

export interface SetupChoice {
  readonly value: string
  readonly label: string
  readonly detail: string
}

export interface SetupField {
  readonly key: string
  readonly title: string
  readonly prompt: string
  readonly choices?: readonly SetupChoice[]
  readonly secret?: true
  readonly optional?: true
  readonly initial?: (values: SetupValues) => string
  readonly when?: (values: SetupValues) => boolean
  readonly problem?: (value: string, values: SetupValues) => string | undefined
}

export interface EngineSetup {
  readonly title: string
  readonly fields: readonly SetupField[]
  profileOf(values: SetupValues): SetupProfile
  loginOf(values: SetupValues): Login | undefined
}
