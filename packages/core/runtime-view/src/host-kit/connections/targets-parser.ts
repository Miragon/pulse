import {
  defaultProfileOf,
  describeProblem,
  dialectOf,
  isReadOnly,
  parseProfileFile,
  type Problem,
  type Profile,
  type ProblemCode,
  type ProfileVerdict,
  refusalsOn,
  type Surface,
} from "@miragon/pulse-profile"
import { EditorAuth, type Unserved } from "./editor-auth.js"
import type { EngineTarget } from "./engine-target.js"
import { ProfileSource } from "./profile-source.js"
import { TargetsProblem } from "./targets-problem.js"

export interface ParsedTargets {
  readonly names: readonly string[]
  readonly targets: readonly EngineTarget[]
  readonly problems: readonly TargetsProblem[]
}

const SURFACE: Surface = {
  dialects: EditorAuth.DIALECTS,
  authTypes: EditorAuth.AUTH_TYPES,
  urlRequired: true,
  defaultEngineOnly: true,
  refusedKeys: ["headers"],
}

const AUTH_KEY_CODES: ReadonlySet<ProblemCode> = new Set([
  "auth-type-unknown",
  "auth-keys-mixed",
  "auth-type-mismatch",
  "auth-type-not-in-dialect",
])

export class TargetsParser {
  constructor(
    private readonly path: string,
    private readonly source: ProfileSource = ProfileSource.PROJECT,
  ) {}

  parse(content: string): ParsedTargets {
    const file = parseProfileFile(content, { credentials: this.source.credentials })
    if (file.problem !== undefined) {
      return { names: [], targets: [], problems: [this.problem(describeProblem(file.problem))] }
    }
    const targets: EngineTarget[] = []
    const problems = file.notes.map((note) => this.problem(describeProblem(note), "warning"))
    const onlyOfItsFile =
      !this.source.isUserConfig() &&
      file.defaultProfile === undefined &&
      defaultProfileOf(file) !== undefined
    for (const verdict of file.profiles) {
      const target = this.targetOf(verdict, onlyOfItsFile)
      if (target instanceof TargetsProblem) {
        problems.push(target)
      } else {
        targets.push(target)
      }
    }
    const names = file.profiles.flatMap(({ name }) => (name === undefined ? [] : [name]))
    return { names, targets, problems }
  }

  private targetOf(verdict: ProfileVerdict, onlyOfItsFile: boolean): EngineTarget | TargetsProblem {
    const { name, profile } = verdict
    if (profile === undefined || name === undefined) {
      return this.refusal(verdict, verdict.problems, onlyOfItsFile)
    }
    const refusals = refusalsOn(profile, SURFACE)
    if (refusals.length > 0 || profile.url === undefined) {
      return this.refusal(verdict, refusals, onlyOfItsFile)
    }
    const auth = EditorAuth.of(profile)
    if ("refused" in auth) {
      return this.problem(`${TargetsParser.subjectOf(verdict)}: ${auth.refused}`)
    }
    return {
      name,
      engine: dialectOf(profile),
      endpoint: profile.url,
      auth,
      source: { kind: this.source.kind, path: this.path },
      ...this.optionalsOf(profile),
      ...(onlyOfItsFile ? { onlyOfItsFile } : {}),
    }
  }

  private optionalsOf(
    profile: Profile,
  ): Pick<EngineTarget, "webUiUrl" | "readOnly" | "timeoutMs" | "environment"> {
    return {
      ...(profile.cockpitUrl === undefined ? {} : { webUiUrl: profile.cockpitUrl }),
      ...(isReadOnly(profile) ? { readOnly: true } : {}),
      ...(profile.timeout === undefined ? {} : { timeoutMs: profile.timeout }),
      ...(profile.environment === undefined ? {} : { environment: profile.environment }),
    }
  }

  private refusal(
    verdict: ProfileVerdict,
    problems: readonly Problem[],
    onlyOfItsFile: boolean,
  ): TargetsProblem {
    const sentences = problems.map((problem) => describeProblem(problem))
    const waysOut = this.waysOut(problems, verdict.profile, onlyOfItsFile)
    return this.problem(
      `${TargetsParser.subjectOf(verdict)}: ${[...sentences, ...waysOut].join(" ")}`,
    )
  }

  private waysOut(
    problems: readonly Problem[],
    profile: Profile | undefined,
    onlyOfItsFile: boolean,
  ): string[] {
    if (problems.some((problem) => TargetsParser.isAuthKeyProblem(problem))) {
      return [EditorAuth.authKeysWayOut()]
    }
    if (profile === undefined) {
      return []
    }
    const refused = (wanted: ProblemCode) => problems.some(({ code }) => code === wanted)
    const headers = problems.some(({ code, key }) => code === "key-not-served" && key === "headers")
    if (!refused("auth-type-not-served") && !headers) {
      return []
    }
    const unserved: Unserved = {
      authType: refused("auth-type-not-served") || EditorAuth.sendsLoginInClearText(profile),
      headers,
      withUrlAndDefaultEngine: !refused("url-missing") && !refused("process-engine-not-served"),
      onlyOfItsFile,
    }
    return [EditorAuth.unservedWayOut(profile, this.source, unserved)]
  }

  private problem(message: string, severity?: "warning"): TargetsProblem {
    return new TargetsProblem(this.path, message, severity, this.source)
  }

  private static isAuthKeyProblem({ code, key }: Problem): boolean {
    return AUTH_KEY_CODES.has(code) || (code === "invalid" && key === "auth.type")
  }

  private static subjectOf(verdict: ProfileVerdict): string {
    return verdict.name === undefined
      ? `profile ${String(verdict.index + 1)}`
      : `profile "${verdict.name}"`
  }
}
