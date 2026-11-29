import type { EngineSetup, SetupField, SetupValues } from "./engine-setup.js"

export interface ReviewRow {
  readonly field: SetupField
  readonly shown: string
}

const HIDDEN = "hidden"
const EMPTY = "none"

export class SetupForm {
  constructor(private readonly setup: EngineSetup) {}

  visible(values: SetupValues): SetupField[] {
    return this.setup.fields.filter((field) => field.when?.(values) ?? true)
  }

  next(values: SetupValues): SetupField | undefined {
    return this.visible(values).find((field) => !Object.hasOwn(values, field.key))
  }

  stepTitle(field: SetupField, values: SetupValues): string {
    const fields = this.visible(values)
    const step = `${String(fields.indexOf(field) + 1)}/${String(fields.length)}`
    return `${this.setup.title}: ${field.title} (${step})`
  }

  reviewTitle(): string {
    return `${this.setup.title}: check the details`
  }

  initialOf(field: SetupField, values: SetupValues): string {
    return Object.hasOwn(values, field.key)
      ? (values[field.key] ?? "")
      : (field.initial?.(values) ?? "")
  }

  problemOf(field: SetupField, value: string, values: SetupValues): string | undefined {
    const typed = SetupForm.answerOf(field, value)
    if (typed === "" && field.optional === true) {
      return undefined
    }
    return field.problem?.(typed, values) ?? (typed === "" ? "Enter a value." : undefined)
  }

  review(values: SetupValues): ReviewRow[] {
    return this.visible(values).map((field) => ({
      field,
      shown: SetupForm.shownOf(field, values[field.key] ?? ""),
    }))
  }

  keepsASecret(values: SetupValues): boolean {
    return this.visible(values).some((field) => field.secret === true)
  }

  static answerOf(field: SetupField, value: string): string {
    return field.secret === true ? value : value.trim()
  }

  private static shownOf(field: SetupField, value: string): string {
    const choice = field.choices?.find((each) => each.value === value)
    if (choice !== undefined) {
      return choice.label
    }
    if (value === "") {
      return EMPTY
    }
    return field.secret === true ? HIDDEN : value
  }
}
