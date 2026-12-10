import { describe, expect, test } from "vitest"
import { IncidentTypes } from "../../src/mapping/incident-types.js"

const OF_8_9_28 = [
  "AD_HOC_SUB_PROCESS_NO_RETRIES",
  "CALLED_DECISION_ERROR",
  "CALLED_ELEMENT_ERROR",
  "CONDITION_ERROR",
  "DECISION_EVALUATION_ERROR",
  "EXECUTION_LISTENER_NO_RETRIES",
  "EXTRACT_VALUE_ERROR",
  "FORM_NOT_FOUND",
  "IO_MAPPING_ERROR",
  "JOB_NO_RETRIES",
  "MESSAGE_SIZE_EXCEEDED",
  "RESOURCE_NOT_FOUND",
  "TASK_LISTENER_NO_RETRIES",
  "UNHANDLED_ERROR_EVENT",
  "UNKNOWN",
  "UNSPECIFIED",
]

const OF_8_10_9 = [...OF_8_9_28, "SECRET_RESOLUTION_ERROR"]

describe("the incident types a supported cluster names", () => {
  test("are 8.10.9's error types of an incident in order, 8.9.28's and the one 8.10 adds", () => {
    expect(IncidentTypes.WORDS).toStrictEqual([...OF_8_10_9].sort())
    expect(IncidentTypes.FROM_8_10).toStrictEqual(["SECRET_RESOLUTION_ERROR"])
  })

  test.each(OF_8_10_9)("hold %s", (type) => {
    expect(IncidentTypes.holds(type)).toBe(true)
  })

  test.each([
    "failedJob",
    "failedExternalTask",
    "FAILED_JOB",
    "job_no_retries",
    " JOB_NO_RETRIES",
    "JOB_NO_RETRIES ",
    "JOB",
    "",
  ])("refuse %j, which a cluster answers with 400", (type) => {
    expect(IncidentTypes.holds(type)).toBe(false)
  })
})

describe("the incident types a cluster of a version names", () => {
  test.each(["8.9.28", "8.9.0", "8.09.4", "08.9.1", "8.8.12", "7.24.0"])(
    "are 8.9.28's on %s, without the one 8.10 adds",
    (version) => {
      expect(IncidentTypes.of(version)).toStrictEqual([...OF_8_9_28].sort())
    },
  )

  test.each(["8.10.9", "8.10.0", "08.10.1", "8.11.2", "9.0.1"])(
    "are every word on %s",
    (version) => {
      expect(IncidentTypes.of(version)).toStrictEqual(IncidentTypes.WORDS)
    },
  )

  test.each(["main-SNAPSHOT", "v8.9.0", ""])(
    "leave a version it cannot read from its start, %j, to the cluster: every word",
    (version) => {
      expect(IncidentTypes.of(version)).toStrictEqual(IncidentTypes.WORDS)
    },
  )
})

const RETRIED = [
  "AD_HOC_SUB_PROCESS_NO_RETRIES",
  "EXECUTION_LISTENER_NO_RETRIES",
  "JOB_NO_RETRIES",
  "TASK_LISTENER_NO_RETRIES",
]

describe("the incident types a retry takes", () => {
  test.each(RETRIED)("take %s, whose job ran out of retries", (type) => {
    expect(IncidentTypes.retried(type)).toBe(true)
  })

  test.each(OF_8_10_9.filter((type) => !RETRIED.includes(type)))(
    "leave %s to its cause and Operate",
    (type) => {
      expect(IncidentTypes.retried(type)).toBe(false)
    },
  )

  test.each(["failedJob", "job_no_retries", " JOB_NO_RETRIES", ""])("refuse %j", (type) => {
    expect(IncidentTypes.retried(type)).toBe(false)
  })
})
