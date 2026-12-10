import type { EngineCommands } from "../../ports/index.js"
import type { InstanceWrites } from "../views/instance-snapshot.js"

export interface WriteOffers extends InstanceWrites {
  readonly cancels: boolean
  readonly migrates: boolean
}

export class WritePorts {
  static ofInstance(commands: EngineCommands | undefined): InstanceWrites {
    const retries = commands?.retryIncident !== undefined
    const rule = retries ? commands.retriesIncidentType : undefined
    return {
      retries,
      ...(rule === undefined ? {} : { retriesIncidentType: rule }),
      variables: commands?.setVariable !== undefined,
      moves: commands?.moveToken !== undefined,
    }
  }

  static cancels(commands: EngineCommands | undefined): boolean {
    return commands?.cancelInstances !== undefined
  }

  static migrates(commands: EngineCommands | undefined): boolean {
    return commands?.migrateInstances !== undefined && commands.stopBulkOperation !== undefined
  }

  static offersOf(commands: EngineCommands | undefined): WriteOffers {
    const { retries, variables, moves } = WritePorts.ofInstance(commands)
    return {
      retries,
      variables,
      moves,
      cancels: WritePorts.cancels(commands),
      migrates: WritePorts.migrates(commands),
    }
  }

  static offered(commands: EngineCommands | undefined): EngineCommands | undefined {
    return Object.values(WritePorts.offersOf(commands)).some(Boolean) ? commands : undefined
  }
}
