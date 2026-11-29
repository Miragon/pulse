const MISSING = "FileNotFound"
const UNKNOWN = "Unknown"

export class FileErrors {
  static isMissing(error: unknown): boolean {
    return FileErrors.codeOf(error) === MISSING
  }

  static codeOf(error: unknown): string {
    return error instanceof Error && "code" in error && typeof error.code === "string"
      ? error.code
      : UNKNOWN
  }
}
