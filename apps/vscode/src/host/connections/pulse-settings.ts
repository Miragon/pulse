import * as vscode from "vscode"
import type { Environment } from "@miragon/pulse-runtime-view/protocol"
import {
  LivePolicy,
  WritePolicy,
  type EnvironmentSettings,
  type WritesSetting,
} from "@miragon/pulse-runtime-view/host-kit"

type Scoped = Readonly<Record<string, unknown>>

export class PulseSettings {
  static environments(): EnvironmentSettings {
    const inspected = vscode.workspace.getConfiguration("pulse").inspect<Scoped>("environments")
    return {
      user: inspected?.globalValue,
      workspace: [inspected?.workspaceValue, inspected?.workspaceFolderValue],
    }
  }

  static writes(): WritesSetting {
    return WritePolicy.settingOf(
      vscode.workspace.getConfiguration("pulse").inspect("writes")?.globalValue,
    )
  }

  static liveUpdates(): unknown {
    return vscode.workspace.getConfiguration("pulse").inspect("liveUpdates")?.globalValue
  }

  static async classify(
    name: string,
    environment: Environment | undefined,
    replacing?: string,
  ): Promise<void> {
    const user = PulseSettings.environments().user ?? {}
    const kept = Object.entries(user).filter(([key]) => key !== replacing)
    if (environment === undefined && kept.length === Object.keys(user).length) {
      return
    }
    const entries = environment === undefined ? kept : [...kept, [name, environment]]
    await vscode.workspace
      .getConfiguration("pulse")
      .update("environments", Object.fromEntries(entries), vscode.ConfigurationTarget.Global)
  }

  static async turnOnLiveUpdates(environment: Environment): Promise<void> {
    const user = PulseSettings.liveUpdates()
    await vscode.workspace
      .getConfiguration("pulse")
      .update(
        "liveUpdates",
        LivePolicy.turnedOn(user, environment),
        vscode.ConfigurationTarget.Global,
      )
  }
}
