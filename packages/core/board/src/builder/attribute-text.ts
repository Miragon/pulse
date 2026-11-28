const ENTITIES = new Map([
  ["amp", "&"],
  ["lt", "<"],
  ["gt", ">"],
  ["quot", '"'],
  ["apos", "'"],
])

export class AttributeText {
  static of(raw: string): string {
    return raw
      .replace(
        /&(?:#(x[0-9a-f]+|\d+)|(\w+));/gi,
        (match: string, code: string | undefined, named: string) => {
          if (code === undefined) return ENTITIES.get(named.toLowerCase()) ?? match
          const point = Number(`0${code}`)
          return point <= 0x10ffff ? String.fromCodePoint(point) : match
        },
      )
      .replace(/\s+/g, " ")
      .trim()
  }
}
