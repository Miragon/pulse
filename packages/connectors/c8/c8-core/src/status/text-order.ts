export class TextOrder {
  static compare(left: string, right: string): number {
    if (left < right) {
      return -1
    }
    return left > right ? 1 : 0
  }

  static tenants(left: string | undefined, right: string | undefined): number {
    if (left === undefined || right === undefined) {
      return Number(right === undefined) - Number(left === undefined)
    }
    return TextOrder.compare(left, right)
  }
}
