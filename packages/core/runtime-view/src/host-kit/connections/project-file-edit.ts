import {
  describeProblem,
  parseProfileFile,
  type ProblemCode,
  profileFileText,
  type ProfileVerdict,
  repeatedKey,
} from "@miragon/pulse-profile"
import type { SetupProfile } from "./engine-setup.js"

export type ProjectFileEdition = { readonly text: string } | { readonly problem: string }

export interface NamedProfile {
  readonly name: string
  readonly profile: SetupProfile
}

type Root = Readonly<Record<string, unknown>>

const BYTE_ORDER_MARK = "﻿"
const TWICE: ReadonlySet<ProblemCode> = new Set(["duplicate-key", "duplicate-name"])

export class ProjectFileEdit {
  static withProfile(
    current: string | undefined,
    entry: NamedProfile,
    replacing?: string,
  ): ProjectFileEdition {
    const root = current === undefined ? {} : ProjectFileEdit.rootOf(current)
    if (typeof root === "string") {
      return { problem: root }
    }
    const profiles = ProjectFileEdit.isRecord(root.profiles) ? root.profiles : {}
    if (Object.hasOwn(profiles, entry.name) && entry.name !== replacing) {
      return { problem: `It already has a profile named ${entry.name}.` }
    }
    const kept = Object.entries(profiles).filter(
      ([name]) => name === entry.name || name !== replacing,
    )
    const next = { ...Object.fromEntries(kept), [entry.name]: entry.profile }
    const only = ProjectFileEdit.onlyProfileOf(root, profiles, replacing)
    const named = only === undefined ? {} : { defaultProfile: only }
    return { text: profileFileText({ ...root, ...named, profiles: next }) }
  }

  private static onlyProfileOf(
    root: Root,
    profiles: Root,
    replacing: string | undefined,
  ): string | undefined {
    const [only, ...more] = Object.keys(profiles)
    const untouched = root.defaultProfile !== undefined || more.length > 0 || only === replacing
    return untouched ? undefined : only
  }

  private static rootOf(text: string): Root | string {
    const file = parseProfileFile(text, { credentials: "none" })
    if (file.problem !== undefined) {
      return describeProblem(file.problem)
    }
    const twice = file.profiles.flatMap((verdict) => ProjectFileEdit.twiceIn(verdict))
    if (twice.length > 0) {
      return twice.join(" ")
    }
    const repeated = repeatedKey(text)
    if (repeated !== undefined) {
      return describeProblem(repeated)
    }
    const source = text.startsWith(BYTE_ORDER_MARK) ? text.slice(BYTE_ORDER_MARK.length) : text
    return JSON.parse(source) as Root
  }

  private static twiceIn(verdict: ProfileVerdict): string[] {
    const subject = verdict.name ?? String(verdict.index + 1)
    return verdict.problems
      .filter(({ code }) => TWICE.has(code))
      .map((problem) => `Its profile ${subject}: ${describeProblem(problem)}`)
  }

  private static isRecord(value: unknown): value is Root {
    return typeof value === "object" && value !== null && !Array.isArray(value)
  }
}
