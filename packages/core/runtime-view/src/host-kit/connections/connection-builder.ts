import {
  DiagramCache,
  LiveSwitch,
  SharedDefinitions,
  WritePorts,
  type EngineLane,
} from "../../core/index.js"
import type { EngineAccess, Environment } from "../../core/protocol/index.js"
import type { CliTarget, EngineCommands } from "../../ports/index.js"
import { LivePolicy } from "./live-policy.js"
import { AnsweredCommands } from "./answered-commands.js"
import { AuditedCommands } from "./audited-commands.js"
import type { Connection, Credentials, EngineFactories } from "./connection.js"
import { EngineBadges } from "./engine-badges.js"
import type { EngineTarget } from "./engine-target.js"
import { TargetPolicy } from "./target-policy.js"
import type { WriteAudit } from "./write-audit.js"
import { READS_ONLY, WritePolicy, type WritesSetting } from "./write-policy.js"
import type { WritesWording } from "./writes-wording.js"

export interface ConnectionSettings {
  readonly writes: WritesSetting
  readonly live: unknown
  readonly lane: EngineLane
}

interface Writes {
  readonly access: EngineAccess
  readonly commands?: EngineCommands
}

export class ConnectionBuilder {
  constructor(
    private readonly engines: EngineFactories,
    private readonly audit: WriteAudit,
    private readonly wording: WritesWording,
  ) {}

  build(
    target: EngineTarget,
    credentials: Credentials,
    environment: Environment,
    settings: ConnectionSettings,
  ): Connection {
    const runtime = this.engines.runtime(target, credentials)
    const { access, commands } = this.writesOf(target, credentials, environment, settings.writes)
    const webUi = this.engines.webUi(target)
    const cli = this.engines.cli(target, ConnectionBuilder.cliTargetOf(target))
    const identity = ConnectionBuilder.identityOf(target, credentials)
    return {
      target,
      badge: {
        ...EngineBadges.of(target, environment),
        access,
        ...(webUi === undefined ? {} : { webUi: webUi.name }),
      },
      runtime,
      diagrams: new DiagramCache(runtime),
      definitions: new SharedDefinitions(runtime, settings.lane),
      lane: settings.lane,
      live: new LiveSwitch(LivePolicy.settingFor(environment, settings.live)),
      ...(commands === undefined ? {} : { commands }),
      ...(webUi === undefined ? {} : { webUi }),
      ...(cli === undefined ? {} : { cli }),
      ...(identity === undefined ? {} : { identity }),
    }
  }

  private writesOf(
    target: EngineTarget,
    credentials: Credentials,
    environment: Environment,
    writes: WritesSetting,
  ): Writes {
    if (!this.engines.canWrite(target)) {
      return { access: this.withoutCommands(target, credentials, writes) }
    }
    const policy = WritePolicy.access(target, writes, credentials, this.wording)
    const commands = policy.writable
      ? WritePorts.offered(this.engines.commands(target, credentials))
      : undefined
    if (commands === undefined) {
      return {
        access: policy.writable ? this.withoutCommands(target, credentials, writes) : policy,
      }
    }
    const signedIn = ConnectionBuilder.identityOf(target, credentials) !== undefined
    const audited = new AuditedCommands(
      new AnsweredCommands(commands),
      { target, environment },
      this.audit,
      signedIn,
    )
    return {
      access: WritePolicy.offering(target, this.wording, WritePorts.offersOf(commands)),
      commands: AnsweredCommands.alike(commands, audited),
    }
  }

  private withoutCommands(
    target: EngineTarget,
    credentials: Credentials,
    writes: WritesSetting,
  ): EngineAccess {
    const refusal = TargetPolicy.refusal(target, credentials)
    if (refusal !== undefined) {
      return { writable: false, note: `Read-only. ${refusal}` }
    }
    return this.writesOnceItsProfileDoes(target)
      ? WritePolicy.access(target, writes, credentials, this.wording)
      : { writable: false, note: `Read-only. ${READS_ONLY}` }
  }

  private writesOnceItsProfileDoes(target: EngineTarget): boolean {
    const { readOnly, ...writable } = target
    return readOnly === true && this.engines.canWrite(writable)
  }

  private static cliTargetOf(target: EngineTarget): CliTarget {
    return target.source.kind === "default"
      ? { kind: "endpoint", endpoint: target.endpoint }
      : { kind: "profile", name: target.name, endpoint: target.endpoint }
  }

  private static identityOf(target: EngineTarget, credentials: Credentials): string | undefined {
    if (target.auth.kind === "oauth2" && credentials.kind === "signedIn") {
      return credentials.identity
    }
    return target.auth.kind === "basic" && credentials.kind === "basic"
      ? credentials.username
      : undefined
  }
}
