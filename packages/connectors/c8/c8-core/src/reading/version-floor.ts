import type { CamundaClient } from "../rest/index.js"
import { BelowTheFloorError } from "./below-the-floor-error.js"
import { SharedReads } from "./shared-reads.js"

const VERSION = /^(\d+)\.(\d+)/
const FLOOR_MAJOR = 8
const FLOOR_MINOR = 9

export class VersionFloor {
  constructor(
    private readonly client: CamundaClient,
    private readonly shared = new SharedReads<CamundaClient>(),
    private readonly part: object = {},
  ) {}

  checked(): Promise<string> {
    return this.shared.read(this.client, () => this.read(), this.part)
  }

  private async read(): Promise<string> {
    const { gatewayVersion } = await this.client.topology()
    if (VersionFloor.below(gatewayVersion)) {
      throw new BelowTheFloorError(
        `Pulse reads Camunda ${String(FLOOR_MAJOR)}.${String(FLOOR_MINOR)} or newer. This cluster runs ${gatewayVersion}.`,
      )
    }
    return gatewayVersion
  }

  private static below(version: string): boolean {
    const match = VERSION.exec(version)
    if (match === null) {
      return false
    }
    const [major, minor] = [Number(match[1]), Number(match[2])]
    return major < FLOOR_MAJOR || (major === FLOOR_MAJOR && minor < FLOOR_MINOR)
  }
}
