import type { EngineSetup, SetupChoice } from "../engine-setup.js"
import { ProjectFile } from "../project-file.js"
import { SaasSetup } from "./saas-setup.js"
import { SelfManagedSetup } from "./self-managed-setup.js"

const SETUPS: Readonly<Record<string, (taken: ReadonlySet<string>) => EngineSetup>> = {
  saas: (taken) => new SaasSetup(taken),
  selfManaged: (taken) => new SelfManagedSetup(taken),
}

const KINDS: readonly SetupChoice[] = [
  {
    value: "saas",
    label: "Camunda 8 SaaS",
    detail: "A cluster in Camunda Hub, read with an API client's ID and secret.",
  },
  {
    value: "selfManaged",
    label: "Camunda 8 Self-Managed",
    detail:
      "Your own cluster's REST API: without a login, with basic auth or with OIDC client credentials.",
  },
  {
    value: "profile",
    label: "Camunda 7, Operaton or CIB seven",
    detail: `Opens ${ProjectFile.NAME} or your CLI config, where you add the engine's profile.`,
  },
]

export class EngineSetups {
  static kinds(): readonly SetupChoice[] {
    return KINDS
  }

  static of(kind: string, taken: ReadonlySet<string>): EngineSetup | undefined {
    return Object.hasOwn(SETUPS, kind) ? SETUPS[kind]?.(taken) : undefined
  }
}
