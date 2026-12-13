import { randomBytes } from "node:crypto"

type RandomBytes = (size: number) => Buffer

const REFERENCE_BYTES = 8
const BITS_DROPPED = 11n

export class OperationReferences {
  constructor(private readonly random: RandomBytes = randomBytes) {}

  mint(): number {
    const bits = this.random(REFERENCE_BYTES).readBigUInt64BE() >> BITS_DROPPED
    return Math.max(1, Number(bits))
  }
}
