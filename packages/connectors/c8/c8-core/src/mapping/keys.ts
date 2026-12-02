const DECIMAL = /^-?[0-9]{1,19}$/
const SMALLEST_LONG = -(2n ** 63n)
const LARGEST_LONG = 2n ** 63n - 1n

export class Keys {
  static isKey(value: string): boolean {
    return DECIMAL.test(value) && Keys.isLong(BigInt(value))
  }

  static only(values: readonly string[]): string[] {
    return values.filter((value) => Keys.isKey(value))
  }

  static below(key: string, bound: string): boolean {
    return Keys.isKey(key) && Keys.isKey(bound) && BigInt(key) < BigInt(bound)
  }

  static atMost(key: string, bound: string): boolean {
    return Keys.isKey(key) && Keys.isKey(bound) && BigInt(key) <= BigInt(bound)
  }

  static least(values: readonly string[]): string | undefined {
    return Keys.only(values).reduce<string | undefined>(
      (least, key) => (least === undefined || Keys.below(key, least) ? key : least),
      undefined,
    )
  }

  static greatest(values: readonly string[]): string | undefined {
    return Keys.only(values).reduce<string | undefined>(
      (most, key) => (most === undefined || Keys.below(most, key) ? key : most),
      undefined,
    )
  }

  static above(values: readonly string[], bound: string | undefined): string[] {
    return Keys.only(values).filter((key) => bound === undefined || Keys.below(bound, key))
  }

  private static isLong(value: bigint): boolean {
    return value >= SMALLEST_LONG && value <= LARGEST_LONG
  }
}
