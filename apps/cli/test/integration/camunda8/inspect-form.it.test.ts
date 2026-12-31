/**
 * The rule that holds `pulse inspect` of the live cluster to c8-core's recording (inspect-form.ts)
 * sets aside what a run gives anew and nothing else: other keys, times and durations hold; a wait
 * in another instance, a count of retries, a missing variable or an unread key fails. Without Docker.
 */

import { describe, expect, it } from "vitest"
import { instanceFormOf, recordedInspection } from "./inspect-form.js"

const RECORDED = JSON.stringify(recordedInspection())

/** The recording as another cluster gives it an hour later: every key and time its own. */
const live = RECORDED.replace(/\b(\d{15})(\d)\b/g, "7$1$2").replace(/T22:/g, "T23:")

const formOf = (text: string) => instanceFormOf(JSON.parse(text))

describe("the form of an inspection", () => {
  it("holds a run whose keys, times and durations alone differ from the recording", () => {
    expect(live).not.toBe(RECORDED)
    expect(formOf(live.replace('"durationMs":0', '"durationMs":3'))).toEqual(formOf(RECORDED))
  })

  it.each([
    [
      "the instance a wait lies in",
      '"processInstanceId":"72251799813685373","activityId"',
      '"processInstanceId":"72251799813685367","activityId"',
    ],
    ["the retries left", '"retries":0', '"retries":1'],
    ["a variable", '"orderId"', '"order"'],
    ["the state", '"state":"ACTIVE","startTime"', '"state":"SUSPENDED","startTime"'],
    ["an unread key", '"unread":["waitingAt.activityType",', '"unread":['],
  ])("fails a run that differs in %s", (_name, printed, other) => {
    expect(live).toContain(printed)
    expect(formOf(live.replace(printed, other))).not.toEqual(formOf(RECORDED))
  })
})
