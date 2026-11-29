import { describe, expect, it } from "vitest"
import { parseProfileFile } from "./parse.js"
import { profileFileText } from "./write.js"

const SCHEMA = "https://unpkg.com/@miragon/pulse-profile/schema/pulse.schema.json"
const LOCAL = { url: "http://localhost:8080/engine-rest" }

describe("profileFileText", () => {
  it("puts $schema, defaultProfile and profiles first, in that order, the unknown keys after", () => {
    const text = profileFileText({
      note: "kept",
      profiles: { local: LOCAL },
      defaultProfile: "local",
      $schema: SCHEMA,
      other: 1,
    })

    expect(Object.keys(JSON.parse(text) as object)).toEqual([
      "$schema",
      "defaultProfile",
      "profiles",
      "note",
      "other",
    ])
  })

  it("indents by two spaces and ends with one newline", () => {
    expect(profileFileText({ profiles: {} })).toBe('{\n  "profiles": {}\n}\n')
    expect(profileFileText({ profiles: { local: LOCAL } })).toBe(
      '{\n  "profiles": {\n    "local": {\n      "url": "http://localhost:8080/engine-rest"\n    }\n  }\n}\n',
    )
  })

  it("leaves out a root key that is not set, and writes an empty object for none", () => {
    expect(profileFileText({ $schema: undefined, defaultProfile: undefined, profiles: {} })).toBe(
      '{\n  "profiles": {}\n}\n',
    )
    expect(profileFileText({})).toBe("{}\n")
  })

  it("keeps the profiles in their order, and the parser reads back what it wrote", () => {
    const text = profileFileText({
      defaultProfile: "b",
      profiles: { b: LOCAL, a: { url: "https://a.example.com/engine-rest" } },
    })

    const file = parseProfileFile(text, { credentials: "none" })
    expect(file.profiles.map((verdict) => verdict.name)).toEqual(["b", "a"])
    expect(file.defaultProfile).toBe("b")
    expect(file.notes).toEqual([])
  })
})
