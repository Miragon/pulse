import { DIALECT_READ_ONLY } from "@miragon/pulse-profile"
import type { WriteOffers } from "../../core/index.js"
import type { EngineAccess } from "../../core/protocol/index.js"
import type { Credentials } from "./connection.js"
import type { EngineTarget } from "./engine-target.js"
import { ProfileSource } from "./profile-source.js"
import { TargetHosts } from "./target-hosts.js"
import type { WritesWording } from "./writes-wording.js"

export type WritesSetting = "localOnly" | "enabled" | "disabled"

const SETTINGS: ReadonlySet<unknown> = new Set<WritesSetting>(["localOnly", "enabled", "disabled"])

export const READS_ONLY = "Pulse reads this engine and changes no data on it."

const EVERY_WRITE: WriteOffers = {
  retries: true,
  variables: true,
  moves: true,
  cancels: true,
  migrates: true,
}

export class WritePolicy {
  static settingOf(userValue: unknown): WritesSetting {
    return SETTINGS.has(userValue) ? (userValue as WritesSetting) : "localOnly"
  }

  static access(
    target: EngineTarget,
    setting: WritesSetting,
    credentials: Credentials,
    wording: WritesWording,
  ): EngineAccess {
    if (setting === "disabled") {
      return WritePolicy.denied(`Writes are turned off with ${wording.setting}.`)
    }
    if (target.readOnly === true) {
      return WritePolicy.denied(WritePolicy.readOnlyNote(target))
    }
    const loopback = TargetHosts.isLoopback(target)
    if (!loopback && setting === "localOnly") {
      return WritePolicy.denied(
        `Writes are on for engines on this machine (localhost) only. ${wording.enableOnRemote} to allow them on ${target.name}.`,
      )
    }
    if (!loopback && !WritePolicy.namesAPerson(target, credentials)) {
      return WritePolicy.denied(
        `${target.name} needs a login before Pulse writes, so that the engine records who changed what.`,
      )
    }
    return WritePolicy.offering(target, wording, EVERY_WRITE)
  }

  static offering(target: EngineTarget, wording: WritesWording, offers: WriteOffers): EngineAccess {
    const writes = WritePolicy.writesOf(offers)
    return writes.length === 0
      ? WritePolicy.denied(READS_ONLY)
      : {
          writable: true,
          note: `Pulse may ${WritePolicy.listed(writes)} on ${target.name}. Turn this off with ${wording.setting}.`,
        }
  }

  private static readOnlyNote(target: EngineTarget): string {
    const file = WritePolicy.fileOf(target)
    return DIALECT_READ_ONLY[target.engine]
      ? `${target.name} in ${file} does not say "readOnly": false, and a profile of its flavor is read-only without it.`
      : `${target.name} is a read-only profile in ${file}.`
  }

  private static namesAPerson(target: EngineTarget, credentials: Credentials): boolean {
    const { kind } = target.auth
    return (
      (kind === "basic" && credentials.kind === "basic") ||
      (kind === "oauth2" && credentials.kind === "signedIn")
    )
  }

  private static writesOf(offers: WriteOffers): string[] {
    const onInstances = [offers.cancels ? "cancel" : "", offers.migrates ? "migrate" : ""]
      .filter(Boolean)
      .join(" and ")
    return [
      offers.retries ? "retry incidents" : "",
      offers.variables ? "change variables" : "",
      offers.moves ? "move tokens" : "",
      onInstances === "" ? "" : `${onInstances} instances`,
    ].filter(Boolean)
  }

  private static listed(writes: readonly string[]): string {
    const last = writes.slice(-1).join("")
    const before = writes.slice(0, -1).join(", ")
    if (before === "") {
      return last
    }
    return `${before}${last.includes(" and ") ? ", " : " and "}${last}`
  }

  private static denied(note: string): EngineAccess {
    return { writable: false, note: `Read-only. ${note}` }
  }

  private static fileOf(target: EngineTarget): string {
    const { source } = target
    return source.kind === "default"
      ? "its project file"
      : ProfileSource.of(source.kind).inSentence(source.path)
  }
}
