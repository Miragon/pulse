const OF_EVERY_VERSION = [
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

const FROM_8_10 = ["SECRET_RESOLUTION_ERROR"]

const OUT_OF_RETRIES: ReadonlySet<string> = new Set([
  "JOB_NO_RETRIES",
  "EXECUTION_LISTENER_NO_RETRIES",
  "TASK_LISTENER_NO_RETRIES",
  "AD_HOC_SUB_PROCESS_NO_RETRIES",
])

const VERSION = /^(\d+)\.(\d+)/

export class IncidentTypes {
  static readonly WORDS: readonly string[] = [...OF_EVERY_VERSION, ...FROM_8_10].sort()

  static readonly FROM_8_10: readonly string[] = FROM_8_10

  private static readonly BEFORE_8_10: readonly string[] = IncidentTypes.WORDS.filter(
    (word) => !FROM_8_10.includes(word),
  )

  static retried(type: string): boolean {
    return OUT_OF_RETRIES.has(type)
  }

  static holds(type: string): boolean {
    return IncidentTypes.WORDS.includes(type)
  }

  static of(version: string): readonly string[] {
    return IncidentTypes.before810(version) ? IncidentTypes.BEFORE_8_10 : IncidentTypes.WORDS
  }

  private static before810(version: string): boolean {
    const match = VERSION.exec(version)
    if (match === null) {
      return false
    }
    const [major, minor] = [Number(match[1]), Number(match[2])]
    return major < 8 || (major === 8 && minor < 10)
  }
}
