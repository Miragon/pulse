import type { Variable } from "@miragon/pulse-engine-core"

export interface ClusterValue {
  readonly value: unknown
  readonly valueJson?: string
  readonly truncated?: true
  readonly valueLength?: number
}

export interface ExactJson {
  readonly value: unknown
  readonly changed: boolean
}

export interface ClusterValueOptions {
  readonly readJson: (text: string) => ExactJson
  readonly mostCharacters?: number
}

const ESCAPE = 2
const UNICODE_ESCAPE = 6

export class ClusterValues {
  static of(variable: Variable, { readJson, mostCharacters }: ClusterValueOptions): ClusterValue {
    const { valueJson } = variable
    if (variable.truncated) {
      const preview = ClusterValues.previewOf(valueJson, readJson)
      return { value: preview.slice(0, mostCharacters), truncated: true }
    }
    const { value, changed } = ClusterValues.parsed(valueJson, readJson)
    const text = typeof value === "string" && !changed ? value : valueJson
    if (mostCharacters !== undefined && text.length > mostCharacters) {
      return { value: text.slice(0, mostCharacters), truncated: true, valueLength: text.length }
    }
    return changed ? { value, valueJson } : { value }
  }

  private static parsed(text: string, readJson: ClusterValueOptions["readJson"]): ExactJson {
    try {
      return readJson(text)
    } catch (error: unknown) {
      if (error instanceof SyntaxError || error instanceof RangeError) {
        return { value: text, changed: false }
      }
      throw error
    }
  }

  private static previewOf(preview: string, readJson: ClusterValueOptions["readJson"]): string {
    if (!preview.startsWith('"')) {
      return preview
    }
    let end = 1
    while (end < preview.length && preview[end] !== '"') {
      const next = ClusterValues.after(preview, end)
      if (next > preview.length) {
        break
      }
      end = next
    }
    const { value } = ClusterValues.parsed(`${preview.slice(0, end)}"`, readJson)
    return typeof value === "string" ? value : preview
  }

  private static after(text: string, at: number): number {
    if (text[at] !== "\\") {
      return at + 1
    }
    return at + (text[at + 1] === "u" ? UNICODE_ESCAPE : ESCAPE)
  }
}
