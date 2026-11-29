import {
  type EngineSetup,
  type SetupField,
  SetupForm,
  type SetupValues,
} from "@miragon/pulse-runtime-view/host-kit"
import { TargetsFile } from "../connections/targets-file.js"
import type { PromptItem, Prompts } from "./prompts.js"

const SAVE = "save"

type ReviewChoice = typeof SAVE | SetupField

export class SetupSteps {
  static readonly SAVE_LABEL = "$(check) Save and connect"

  constructor(private readonly prompts: Prompts) {}

  async ask(setup: EngineSetup): Promise<SetupValues | undefined> {
    const values = await this.fill(new SetupForm(setup), {})
    return values === undefined ? undefined : this.review(setup, values)
  }

  async review(setup: EngineSetup, values: SetupValues): Promise<SetupValues | undefined> {
    const form = new SetupForm(setup)
    const choice = await this.prompts.pick(
      form.reviewTitle(),
      SetupSteps.reviewItems(form, values),
      "Pick a value to change it, or save.",
    )
    if (choice === undefined || choice === SAVE) {
      return choice === SAVE ? values : undefined
    }
    const answer = await this.answer(form, choice, values)
    const changed =
      answer === undefined ? values : await this.fill(form, { ...values, [choice.key]: answer })
    return this.review(setup, changed ?? values)
  }

  private async fill(form: SetupForm, start: SetupValues): Promise<SetupValues | undefined> {
    let values = start
    for (let field = form.next(values); field !== undefined; field = form.next(values)) {
      const answer = await this.answer(form, field, values)
      if (answer === undefined) {
        return undefined
      }
      values = { ...values, [field.key]: answer }
    }
    return values
  }

  private async answer(
    form: SetupForm,
    field: SetupField,
    values: SetupValues,
  ): Promise<string | undefined> {
    const title = form.stepTitle(field, values)
    if (field.choices !== undefined) {
      const items = field.choices.map((choice) => ({
        label: choice.label,
        detail: choice.detail,
        item: choice.value,
      }))
      return this.prompts.pick(title, items, field.prompt)
    }
    const answer = await this.prompts.input({
      title,
      prompt: field.prompt,
      value: form.initialOf(field, values),
      password: field.secret === true,
      validate: (value) => form.problemOf(field, value, values),
    })
    return answer === undefined ? undefined : SetupForm.answerOf(field, answer)
  }

  private static reviewItems(form: SetupForm, values: SetupValues): PromptItem<ReviewChoice>[] {
    const detail = form.keepsASecret(values)
      ? `Writes ${TargetsFile.NAME} and keeps the secret in VS Code's secret storage.`
      : `Writes ${TargetsFile.NAME} and reads the engine once.`
    return [
      { label: SetupSteps.SAVE_LABEL, detail, item: SAVE },
      ...form.review(values).map((row) => ({
        label: row.field.title,
        description: row.shown,
        item: row.field,
      })),
    ]
  }
}
