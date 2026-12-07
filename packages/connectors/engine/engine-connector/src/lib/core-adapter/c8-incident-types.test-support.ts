/**
 * The incident types the model's incident list takes on a real Camunda 8 cluster (#841, slice M5),
 * the check c8-runtime.engine.test.ts runs: each word of c8-core's `IncidentTypes` reads through
 * `engine_get_screen` on the cluster, its incident search taking the word, but on 8.9 the one 8.10
 * adds (`IncidentTypes.FROM_8_10`), which an 8.9 cluster answers with 400, so the server refuses
 * it there once it read the cluster's version, naming 8.9's types; a word no version names is
 * refused before anything is read, naming the cluster's types. So the list the refusals hold a
 * call to is the list each supported version takes. The world's two incidents are both
 * `JOB_NO_RETRIES`, so that word lists them and every other none.
 */

import { expect } from "vitest"
import { IncidentTypes } from "@miragon/pulse-c8-core"
import type { IncidentListData } from "@miragon/pulse-screens"
import type { ScreenFormData } from "../../data/json-forms.js"
import { ENGINE_GET_SCREEN } from "../../tool-names.js"
import { feedPayload } from "../../tools/test-support/feed-payload.js"

/** A tool's call on the suite's server, its result as the client gets it. */
type ToolCall = (name: string, args: Record<string, unknown>) => Promise<unknown>

const textOf = (result: unknown) =>
  ((result as { content?: Array<{ text?: string }> }).content ?? [])
    .map((part) => part.text ?? "")
    .join("")

const failed = (result: unknown) => (result as { isError?: boolean }).isError === true

/** Each type of the cluster's read or refused as its version takes it, on `engine` of `image`. */
export async function incidentTypesOfCluster(
  call: ToolCall,
  engine: string,
  image: string,
): Promise<void> {
  const before810 = /:8\.9\./.test(image)
  const listed: Record<string, number> = {}
  for (const type of IncidentTypes.WORDS) {
    const result = await call(ENGINE_GET_SCREEN, {
      engine,
      screen: "incidents",
      incidentType: type,
    })
    if (before810 && IncidentTypes.FROM_8_10.includes(type)) {
      const text = textOf(result)
      expect(failed(result), `${type} on ${image}: ${text}`).toBe(true)
      expect(text).toMatch(
        new RegExp(
          `^\\[INVALID_SELECTION\\] incidentType "${type}" is no incident type on engine ` +
            '"[^"]+", a cluster of 8\\.9\\.\\d+: it takes a word of that version: ',
        ),
      )
      expect(text.split("that version: ")[1]).toBe(`${IncidentTypes.of("8.9").join(", ")}.`)
      continue
    }
    expect(failed(result), `${type} on ${image}: ${textOf(result)}`).toBe(false)
    const { data } = feedPayload<ScreenFormData>(result)
    listed[type] = (data as IncidentListData).rows.length
  }
  const found = Object.keys(listed).filter((type) => (listed[type] ?? 0) > 0)
  expect(found).toEqual(["JOB_NO_RETRIES"])
  expect(listed.JOB_NO_RETRIES ?? 0).toBeGreaterThanOrEqual(2)
  const refused = await call(ENGINE_GET_SCREEN, {
    engine,
    screen: "incidents",
    incidentType: "FAILED_JOB",
  })
  expect(failed(refused)).toBe(true)
  expect(textOf(refused)).toMatch(
    /^\[INVALID_SELECTION\] incidentType "FAILED_JOB" is no incident type on engine "[^"]+": it takes a cluster's word: AD_HOC_SUB_PROCESS_NO_RETRIES, /,
  )
}
