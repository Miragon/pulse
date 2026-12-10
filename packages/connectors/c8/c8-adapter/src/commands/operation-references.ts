export type RandomWords = (words: Uint32Array<ArrayBuffer>) => Uint32Array<ArrayBuffer>

const LOW_WORD = 2 ** 32
const HIGH_BITS_DROPPED = 11

export class OperationReferences {
  constructor(private readonly random: RandomWords = (words) => crypto.getRandomValues(words)) {}

  mint(): number {
    const [high = 0, low = 0] = this.random(new Uint32Array(2))
    return Math.max(1, (high >>> HIGH_BITS_DROPPED) * LOW_WORD + low)
  }
}
