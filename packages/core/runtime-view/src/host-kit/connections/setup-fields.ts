import { PROFILE_NAME } from "@miragon/pulse-profile"
import type { SetupChoice, SetupField, SetupValues } from "./engine-setup.js"
import { ProjectFile } from "./project-file.js"

type Classified = "test" | "production"

const NAME = "name"
const ENVIRONMENT = "environment"
const ENVIRONMENTS: readonly SetupChoice[] = [
  {
    value: "test",
    label: "Test",
    detail: "Shown as TEST. Open views read it again on their own.",
  },
  {
    value: "production",
    label: "Production",
    detail: "Shown in red as PROD. Open views read it again when you refresh them.",
  },
  {
    value: "",
    label: "No setting",
    detail: "Pulse writes no setting: an engine on this machine is local, any other unclassified.",
  },
]

export class SetupFields {
  static valueOf(values: SetupValues, key: string): string {
    return Object.hasOwn(values, key) ? (values[key] ?? "") : ""
  }

  static nameOf(values: SetupValues): string {
    return SetupFields.valueOf(values, NAME)
  }

  static environmentOf(values: SetupValues): Classified | undefined {
    const environment = SetupFields.valueOf(values, ENVIRONMENT)
    return environment === "test" || environment === "production" ? environment : undefined
  }

  static notBlank(what: string): (value: string) => string | undefined {
    return (value) => (value.trim() === "" ? `Enter ${what}.` : undefined)
  }

  static name(suggestion: (values: SetupValues) => string, taken: ReadonlySet<string>): SetupField {
    return {
      key: NAME,
      title: "Name",
      prompt: `The engine's name in the Engines view, in ${ProjectFile.NAME} and for the CLI.`,
      initial: suggestion,
      problem: (value) => SetupFields.nameProblem(value, taken),
    }
  }

  static environment(): SetupField {
    return {
      key: ENVIRONMENT,
      title: "Environment",
      prompt: "How should Pulse treat this engine? Pulse keeps your answer in your user settings.",
      choices: ENVIRONMENTS,
    }
  }

  private static nameProblem(value: string, taken: ReadonlySet<string>): string | undefined {
    if (!PROFILE_NAME.test(value)) {
      return 'Use letters, digits, ".", "_" and "-", and start with a letter or digit.'
    }
    return taken.has(value)
      ? `Pulse already reads an engine named ${value}. Choose another name.`
      : undefined
  }
}
