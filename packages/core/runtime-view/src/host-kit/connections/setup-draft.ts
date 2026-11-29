import type { Credentials } from "./connection.js"
import type { Login } from "./credential-store.js"
import type { Refused } from "./editor-auth.js"
import type { EngineSetup, SetupValues } from "./engine-setup.js"
import type { EngineTarget } from "./engine-target.js"
import { ProjectFile } from "./project-file.js"
import { ProjectFileEdit } from "./project-file-edit.js"
import { SetupFields } from "./setup-fields.js"
import { TargetPolicy } from "./target-policy.js"
import { TargetsParser } from "./targets-parser.js"

export interface DraftFile {
  readonly path: string
  readonly text?: string
  readonly formerOnly?: true
  readonly unreadable?: string
}

export interface Draft {
  readonly setup: EngineSetup
  readonly values: SetupValues
  readonly written?: string
}

export interface PreparedEngine {
  readonly text: string
  readonly target: EngineTarget
  readonly login?: Login
  readonly environment?: "test" | "production"
}

const NO_CREDENTIALS: Credentials = { kind: "none" }
const NOTHING_ADDED = `Pulse adds nothing to ${ProjectFile.NAME}.`

export class SetupDraft {
  static prepare(file: DraftFile, draft: Draft): PreparedEngine | Refused {
    if (file.unreadable !== undefined) {
      return {
        refused: `${NOTHING_ADDED} Reading it failed (${file.unreadable}): check that you may read the file and that its folder is reachable, then try again.`,
      }
    }
    if (file.text === undefined && file.formerOnly === true) {
      return {
        refused: `${NOTHING_ADDED} This folder holds ${ProjectFile.FORMER_NAME}: rename it to ${ProjectFile.NAME} first, its content stays.`,
      }
    }
    const name = SetupFields.nameOf(draft.values)
    const profile = draft.setup.profileOf(draft.values)
    const edition = ProjectFileEdit.withProfile(file.text, { name, profile }, draft.written)
    if ("problem" in edition) {
      return { refused: `${NOTHING_ADDED} ${edition.problem}` }
    }
    const parsed = new TargetsParser(file.path).parse(edition.text)
    const target = parsed.targets.find((each) => each.name === name)
    if (target === undefined) {
      const problem = parsed.problems.find((each) => each.message.startsWith(`profile "${name}"`))
      return { refused: `Pulse can't read the new profile. ${problem?.message ?? name}` }
    }
    const refused = TargetPolicy.refusal(target, NO_CREDENTIALS)
    return refused === undefined
      ? SetupDraft.prepared(edition.text, target, draft)
      : { refused: `${NOTHING_ADDED} ${refused}` }
  }

  private static prepared(text: string, target: EngineTarget, draft: Draft): PreparedEngine {
    const login = draft.setup.loginOf(draft.values)
    const environment = SetupFields.environmentOf(draft.values)
    return {
      text,
      target,
      ...(login === undefined ? {} : { login }),
      ...(environment === undefined ? {} : { environment }),
    }
  }
}
