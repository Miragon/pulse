import { describe, expect, test } from "vitest"
import { ProjectFileEdit } from "../../src/host-kit/connections/project-file-edit.js"

const SAAS = {
  name: "saas-bru-2",
  profile: { url: "https://bru-2.api.camunda.io/cluster/v2", flavor: "camunda8" },
}
const SCHEMA = "https://unpkg.com/@miragon/pulse-profile/schema/pulse.schema.json"

function written(file: unknown): { readonly text: string } {
  return { text: `${JSON.stringify(file, undefined, 2)}\n` }
}

describe("adding a profile to the project file", () => {
  test("starts a file when the folder has none", () => {
    expect(ProjectFileEdit.withProfile(undefined, SAAS)).toEqual(
      written({ profiles: { "saas-bru-2": SAAS.profile } }),
    )
  })

  test("appends it, keeps the other profiles as they are and the default the file names", () => {
    const current = JSON.stringify({
      profiles: { local: { url: "http://localhost:8080/engine-rest", auth: { type: "basic" } } },
      defaultProfile: "local",
      $schema: SCHEMA,
    })

    expect(ProjectFileEdit.withProfile(current, SAAS)).toEqual(
      written({
        $schema: SCHEMA,
        defaultProfile: "local",
        profiles: {
          local: { url: "http://localhost:8080/engine-rest", auth: { type: "basic" } },
          "saas-bru-2": SAAS.profile,
        },
      }),
    )
  })

  test("keeps a root key the format doesn't know after the ones it does, and a file without profiles", () => {
    expect(ProjectFileEdit.withProfile('{"note":"x","profiles":{}}', SAAS)).toEqual(
      written({ profiles: { "saas-bru-2": SAAS.profile }, note: "x" }),
    )
    expect(ProjectFileEdit.withProfile('{"$schema":"s"}', SAAS)).toEqual(
      written({ $schema: "s", profiles: { "saas-bru-2": SAAS.profile } }),
    )
  })

  test("reads a file that starts with a byte order mark and writes it without one", () => {
    expect(ProjectFileEdit.withProfile('﻿{"profiles":{}}', SAAS)).toEqual(
      written({ profiles: { "saas-bru-2": SAAS.profile } }),
    )
  })

  test.each([
    ["{", "The text is not valid JSON (line 1, column 2)."],
    ["[]", "The file must hold one JSON object."],
    ['{"profiles":[]}', "profiles must be a JSON object that maps each profile name to a profile."],
    [
      '{"profiles":{},"profiles":{}}',
      "profiles is set twice, and JSON keeps only the last one without a word: set it once.",
    ],
    ['{"profiles":{"saas-bru-2":{}}}', "It already has a profile named saas-bru-2."],
  ])("leaves %s as it is", (current, problem) => {
    expect(ProjectFileEdit.withProfile(current, SAAS)).toEqual({ problem })
  })

  test("leaves a file alone in which JSON would drop a profile or a key it holds twice", () => {
    const names = '{"profiles":{"a":{"url":"http://a/x"},"a":{"url":"http://b/x"}}}'
    const keys = '{"profiles":{"a":{"url":"http://a/x","url":"http://b/x"}}}'

    expect(ProjectFileEdit.withProfile(names, SAAS)).toEqual({
      problem:
        "Its profile a: The file lists this profile name twice: JSON keeps only the last one, so neither counts.",
    })
    expect(ProjectFileEdit.withProfile(keys, SAAS)).toEqual({
      problem:
        "Its profile a: url is set twice, and JSON keeps only the last one without a word: set it once.",
    })
  })

  test("leaves a file alone that holds a key twice at any depth, which the rewrite would drop", () => {
    const unknown = '{"profiles":{},"x":{"a":1,"a":2}}'
    const inProfile = '{"profiles":{"local":{"url":"http://a/x","meta":[{"a":1,"a":2}]}}}'

    expect(ProjectFileEdit.withProfile(unknown, SAAS)).toEqual({
      problem: "x.a is set twice, and JSON keeps only the last one without a word: set it once.",
    })
    expect(ProjectFileEdit.withProfile(inProfile, SAAS)).toEqual({
      problem:
        "profiles.local.meta[0].a is set twice, and JSON keeps only the last one without a word: set it once.",
    })
  })

  test("replaces the profile it wrote before in place, and drops it when the name changed", () => {
    const current = JSON.stringify({ profiles: { "saas-bru-2": {}, local: {} } })

    expect(ProjectFileEdit.withProfile(current, SAAS, "saas-bru-2")).toEqual(
      written({ profiles: { "saas-bru-2": SAAS.profile, local: {} } }),
    )
    expect(ProjectFileEdit.withProfile(current, { ...SAAS, name: "saas" }, "saas-bru-2")).toEqual(
      written({ profiles: { local: {}, saas: SAAS.profile } }),
    )
  })

  test("never takes the name of another profile for the one it wrote", () => {
    const current = JSON.stringify({ profiles: { "saas-bru-2": {}, local: {} } })

    expect(ProjectFileEdit.withProfile(current, { ...SAAS, name: "local" }, "saas-bru-2")).toEqual({
      problem: "It already has a profile named local.",
    })
  })
})

describe("the default the file gives the CLI and the MCP server", () => {
  const LOCAL = { url: "http://localhost:8080/engine-rest" }

  test("names the file's only profile in defaultProfile, so it stays their default beside the new one", () => {
    const current = JSON.stringify({ $schema: SCHEMA, profiles: { local: LOCAL } })

    expect(ProjectFileEdit.withProfile(current, SAAS)).toEqual(
      written({
        $schema: SCHEMA,
        defaultProfile: "local",
        profiles: { local: LOCAL, "saas-bru-2": SAAS.profile },
      }),
    )
  })

  test("names an only profile the format refuses too, since the CLI takes it as its default all the same", () => {
    const current = JSON.stringify({ profiles: { local: { auth: { type: "basic" } } } })

    expect(ProjectFileEdit.withProfile(current, SAAS)).toEqual(
      written({
        defaultProfile: "local",
        profiles: { local: { auth: { type: "basic" } }, "saas-bru-2": SAAS.profile },
      }),
    )
  })

  test("names an only profile without a valid name too, so the CLI keeps refusing a default there", () => {
    const current = JSON.stringify({ profiles: { "local engine": LOCAL } })

    expect(ProjectFileEdit.withProfile(current, SAAS)).toEqual(
      written({
        defaultProfile: "local engine",
        profiles: { "local engine": LOCAL, "saas-bru-2": SAAS.profile },
      }),
    )
  })

  test.each([
    ["no profile", { profiles: {} }],
    ["several profiles and no default", { profiles: { a: LOCAL, b: LOCAL } }],
    ["a default of its own", { defaultProfile: "b", profiles: { a: LOCAL, b: LOCAL } }],
    ["a default that names no profile", { defaultProfile: "gone", profiles: { a: LOCAL } }],
    ["a default that is no name", { defaultProfile: 7, profiles: { a: LOCAL } }],
    ["a default that is null", { defaultProfile: null, profiles: { a: LOCAL } }],
  ])("leaves the default of a file with %s as it stands", (_, file) => {
    const { profiles, ...rest } = file

    expect(ProjectFileEdit.withProfile(JSON.stringify(file), SAAS)).toEqual(
      written({ ...rest, profiles: { ...profiles, "saas-bru-2": SAAS.profile } }),
    )
  })

  test("never names the profile it wrote itself on an earlier try", () => {
    const own = JSON.stringify({ profiles: { "saas-bru-2": {} } })
    const beside = JSON.stringify({
      defaultProfile: "local",
      profiles: { local: LOCAL, "saas-bru-2": {} },
    })

    expect(ProjectFileEdit.withProfile(own, { ...SAAS, name: "saas" }, "saas-bru-2")).toEqual(
      written({ profiles: { saas: SAAS.profile } }),
    )
    expect(ProjectFileEdit.withProfile(beside, SAAS, "saas-bru-2")).toEqual(
      written({ defaultProfile: "local", profiles: { local: LOCAL, "saas-bru-2": SAAS.profile } }),
    )
  })
})
