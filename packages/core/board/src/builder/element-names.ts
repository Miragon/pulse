import { AttributeText } from "./attribute-text.js"

const ELEMENT_TAG = /<[\w:-]+\s[^<>]*>/g
const ID_ATTRIBUTE = /\bid="([^"]+)"/
const NAME_ATTRIBUTE = /\bname="([^"]*)"/

export class ElementNames {
  static of(xml: string): ReadonlyMap<string, string> {
    const names = new Map<string, string>()
    for (const [tag] of xml.matchAll(ELEMENT_TAG)) {
      const id = ID_ATTRIBUTE.exec(tag)?.[1]
      const name = AttributeText.of(NAME_ATTRIBUTE.exec(tag)?.[1] ?? "")
      if (id !== undefined && name !== "" && !names.has(id)) names.set(id, name)
    }
    return names
  }
}
